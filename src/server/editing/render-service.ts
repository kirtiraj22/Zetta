/**
 * Shared render boundary used by the Studio upload API and the MCP/host
 * project service. Both paths converge on the same composition planner and
 * local FFmpeg engine in src/server/local-processing/render.
 */

import path from "node:path";
import type { MediaAsset } from "@/features/editing/contracts";
import type { RenderStreamEvent } from "@/features/rendering/contracts";
import {
  getEffectiveTimeline,
  validateProject,
} from "@/features/editing/validation";
import type { RenderRecord } from "@/features/studio/types";
import { resolveFfmpeg } from "@/server/local-processing/ffmpeg";
import {
  RenderEngineError,
  runLocalCompositionRender,
  type RenderMediaInput,
} from "@/server/local-processing/render/engine";
import { coerceRenderProject } from "@/server/local-processing/render/plan";
import { EditingServiceError } from "./errors";
import { resolveMediaPath } from "./media";
import { getProject, recordProjectRender } from "./projects";

export function defaultFontsDir(): string {
  return path.join(process.cwd(), "public", "fonts");
}

export function requireFfmpegPath(): string {
  const ffmpeg = resolveFfmpeg();
  if (!ffmpeg.available || !ffmpeg.path) {
    throw new EditingServiceError(
      "ffmpeg-unavailable",
      ffmpeg.error ?? "The bundled local FFmpeg runtime is unavailable.",
    );
  }
  return ffmpeg.path;
}

function validationSummary(issues: { path: string; message: string; severity: string }[]): string {
  return issues
    .filter((issue) => issue.severity === "error")
    .slice(0, 8)
    .map((issue) => `${issue.path}: ${issue.message}`)
    .join(" ");
}

export async function runWorkspaceProjectRender({
  projectId,
  roots,
  ffmpegPath,
  fontsDir,
  signal,
  emit,
}: {
  projectId: string;
  roots: readonly string[];
  ffmpegPath?: string;
  fontsDir?: string;
  signal: AbortSignal;
  emit: (event: RenderStreamEvent) => void;
}): Promise<RenderRecord> {
  const project = await getProject(projectId);
  const validation = validateProject(project, {
    requireMediaPaths: true,
    requireRenderable: true,
  });
  if (!validation.valid) {
    throw new EditingServiceError(
      "invalid-project",
      `Project ${projectId} is not ready to render. ${validationSummary(validation.issues)}`,
    );
  }
  const timeline = getEffectiveTimeline(project);
  if (!timeline) {
    throw new EditingServiceError("invalid-project", "The project has no visual timeline to render.");
  }
  const mediaById = new Map((project.media ?? []).map((asset) => [asset.id, asset]));
  const usedIds = new Set<string>([
    ...timeline.segments.map((segment) => segment.mediaId),
    ...(timeline.audio ?? []).map((layer) => layer.mediaId),
  ]);
  const mediaInputs: RenderMediaInput[] = [];
  for (const asset of project.media ?? []) {
    if (!usedIds.has(asset.id)) continue;
    if (!asset.path) {
      throw new EditingServiceError(
        "invalid-project",
        `Media "${asset.fileName}" is missing a workspace-relative path.`,
      );
    }
    let resolved;
    try {
      resolved = await resolveMediaPath(asset.path, roots);
    } catch (error) {
      if (error instanceof EditingServiceError) throw error;
      throw new EditingServiceError(
        "invalid-project",
        `Could not resolve media "${asset.fileName}" in the configured workspace.`,
      );
    }
    if (resolved.kind !== asset.kind) {
      throw new EditingServiceError(
        "invalid-project",
        `Media "${asset.fileName}" is registered as ${asset.kind} but the workspace file is ${resolved.kind}.`,
      );
    }
    const infoAsset = mediaById.get(asset.id) ?? asset;
    mediaInputs.push({
      id: asset.id,
      filePath: resolved.absolutePath,
      fileName: infoAsset.fileName,
      mimeType: infoAsset.mimeType ?? "application/octet-stream",
      sizeBytes: infoAsset.sizeBytes ?? 0,
      kind: asset.kind,
    });
  }
  if (mediaInputs.length === 0) {
    throw new EditingServiceError("invalid-project", "No renderable media is attached to the timeline.");
  }
  emit({
    type: "stage",
    stage: "preparing",
    message: "Resolving workspace media for the local render engine…",
  });
  const result = await runLocalCompositionRender({
    project,
    media: mediaInputs,
    ffmpegPath: ffmpegPath ?? requireFfmpegPath(),
    fontsDir: fontsDir ?? defaultFontsDir(),
    signal,
    emit: (event) => {
      if (event.type !== "stage" || event.stage !== "preparing") emit(event);
    },
  });
  try {
    await recordProjectRender(projectId, result);
  } catch {
    // The render itself is complete and saved; a deleted project shouldn't hide it.
  }
  return result;
}

export interface UploadedMediaFile {
  filePath: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  kind?: MediaAsset["kind"];
}

export async function runUploadedProjectRender({
  project: rawProject,
  uploads,
  ffmpegPath,
  fontsDir,
  signal,
  emit,
}: {
  project: unknown;
  uploads: ReadonlyMap<string, UploadedMediaFile>;
  ffmpegPath?: string;
  fontsDir?: string;
  signal: AbortSignal;
  emit: (event: RenderStreamEvent) => void;
}): Promise<RenderRecord> {
  const project = coerceRenderProject(rawProject);
  const validation = validateProject(project, {
    requireMediaPaths: false,
    requireRenderable: true,
  });
  if (!validation.valid) {
    throw new EditingServiceError(
      "invalid-project",
      `The project is not ready to render. ${validationSummary(validation.issues)}`,
    );
  }
  const mediaInputs: RenderMediaInput[] = [];
  for (const [assetId, upload] of uploads) {
    const asset = project.media?.find((entry) => entry.id === assetId);
    mediaInputs.push({
      id: assetId,
      filePath: upload.filePath,
      fileName: asset?.fileName ?? upload.fileName,
      mimeType: asset?.mimeType ?? upload.mimeType,
      sizeBytes: asset?.sizeBytes ?? upload.sizeBytes,
      kind: asset?.kind ?? upload.kind,
    });
  }
  if (mediaInputs.length === 0) {
    throw new EditingServiceError("invalid-project", "No uploaded media was mapped to this project.");
  }
  return runLocalCompositionRender({
    project,
    media: mediaInputs,
    ffmpegPath: ffmpegPath ?? requireFfmpegPath(),
    fontsDir: fontsDir ?? defaultFontsDir(),
    signal,
    emit,
  });
}

export function renderErrorEvent(error: unknown): RenderStreamEvent {
  if (error instanceof RenderEngineError) {
    return { type: "error", code: error.code, message: error.message };
  }
  if (error instanceof EditingServiceError) {
    if (error.code === "ffmpeg-unavailable") {
      return { type: "error", code: "ffmpeg-unavailable", message: error.message };
    }
    return { type: "error", code: "invalid-request", message: error.message };
  }
  return {
    type: "error",
    code: "render-failed",
    message: error instanceof Error ? error.message : "The local render failed.",
  };
}

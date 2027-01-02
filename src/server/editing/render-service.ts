/**
 * Shared render boundary used by the Studio upload API and the MCP/host
 * project service. Both paths converge on the same composition planner and
 * local FFmpeg engine in src/server/local-processing/render.
 */

import path from "node:path";
import type { MediaAsset } from "@/features/editing/contracts";
import type { StudioProject } from "@/features/studio/types";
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
import {
  AutoReelRenderError,
  runAutoReelRender,
  type AutoReelSupportingInput,
} from "@/server/local-processing/render/auto-reel/engine";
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

function autoReelMainAsset(project: StudioProject): MediaAsset {
  const assets = project.media ?? [];
  const requested = project.autoReel?.mainMediaId;
  const asset = requested
    ? assets.find((item) => item.id === requested)
    : assets.find((item) => item.kind === "video");
  if (!asset) {
    throw new EditingServiceError(
      "invalid-project",
      requested
        ? `Auto Reel main media "${requested}" was not found in the project.`
        : "Auto Reel needs a video asset as its main source.",
    );
  }
  if (asset.kind !== "video") {
    throw new EditingServiceError("invalid-project", "Auto Reel main media must be a video asset.");
  }
  return asset;
}

function autoReelMusicAsset(project: StudioProject): MediaAsset | undefined {
  const id = project.autoReel?.musicMediaId;
  if (!id) return undefined;
  const asset = (project.media ?? []).find((item) => item.id === id);
  if (!asset) {
    throw new EditingServiceError("invalid-project", `Auto Reel music media "${id}" was not found in the project.`);
  }
  if (asset.kind !== "audio") {
    throw new EditingServiceError("invalid-project", "Auto Reel music media must be an audio asset.");
  }
  return asset;
}

function autoReelSupportingAssets(project: StudioProject, main: MediaAsset): MediaAsset[] {
  const all = project.media ?? [];
  const configured = project.autoReel?.supportingMediaIds;
  const ids = configured ?? all.filter((item) => item.kind !== "audio" && item.id !== main.id).map((item) => item.id);
  const seen = new Set<string>();
  const result: MediaAsset[] = [];
  for (const id of ids) {
    if (id === main.id || seen.has(id)) continue;
    const asset = all.find((item) => item.id === id);
    if (!asset) {
      throw new EditingServiceError("invalid-project", `Auto Reel supporting media "${id}" was not found in the project.`);
    }
    if (asset.kind === "audio") {
      throw new EditingServiceError("invalid-project", "Auto Reel supporting media must be video or image assets.");
    }
    seen.add(id);
    result.push(asset);
  }
  return result;
}

async function resolveWorkspaceAsset(asset: MediaAsset, roots: readonly string[]) {
  if (!asset.path) {
    throw new EditingServiceError(
      "invalid-project",
      `Media "${asset.fileName}" is missing a workspace-relative path.`,
    );
  }
  try {
    return await resolveMediaPath(asset.path, roots);
  } catch (error) {
    if (error instanceof EditingServiceError) throw error;
    throw new EditingServiceError(
      "invalid-project",
      `Could not resolve media "${asset.fileName}" in the configured workspace.`,
    );
  }
}

async function runWorkspaceAutoReelRender({
  project,
  projectId,
  roots,
  ffmpegPath,
  fontsDir,
  signal,
  emit,
}: {
  project: StudioProject;
  projectId: string;
  roots: readonly string[];
  ffmpegPath?: string;
  fontsDir?: string;
  signal: AbortSignal;
  emit: (event: RenderStreamEvent) => void;
}): Promise<RenderRecord> {
  const main = autoReelMainAsset(project);
  const music = autoReelMusicAsset(project);
  const supportingAssets = autoReelSupportingAssets(project, main);
  const resolvedMain = await resolveWorkspaceAsset(main, roots);
  if (resolvedMain.kind !== "video") {
    throw new EditingServiceError("invalid-project", "Auto Reel main workspace media must be a video file.");
  }
  const resolvedMusic = music ? await resolveWorkspaceAsset(music, roots) : null;
  if (resolvedMusic && resolvedMusic.kind !== "audio") {
    throw new EditingServiceError("invalid-project", "Auto Reel music workspace media must be an audio file.");
  }
  const supporting: AutoReelSupportingInput[] = [];
  for (const asset of supportingAssets) {
    const resolved = await resolveWorkspaceAsset(asset, roots);
    if (resolved.kind !== "image" && resolved.kind !== "video") {
      throw new EditingServiceError("invalid-project", "Auto Reel supporting workspace media must be video or image files.");
    }
    supporting.push({
      assetId: asset.id,
      filePath: resolved.absolutePath,
      fileName: asset.fileName,
      kind: resolved.kind,
    });
  }
  const result = await runAutoReelRender({
    inputPath: resolvedMain.absolutePath,
    source: {
      fileName: main.fileName,
      sizeBytes: main.sizeBytes ?? 0,
      mimeType: main.mimeType ?? "video/mp4",
    },
    ...(main.durationMs ? { sourceDurationMs: main.durationMs } : {}),
    transcript: project.transcript ?? undefined,
    brief: project.autoReel?.brief ?? "",
    musicPath: resolvedMusic?.absolutePath ?? null,
    musicFileName: music?.fileName ?? null,
    supporting,
    ffmpegPath: ffmpegPath ?? requireFfmpegPath(),
    fontsDir: fontsDir ?? defaultFontsDir(),
    signal,
    emit,
    projectName: project.name,
  });
  try {
    await recordProjectRender(projectId, result.record);
  } catch {
    // The render itself is saved; a deleted project shouldn't hide it.
  }
  return result.record;
}

async function runUploadedAutoReelRender({
  project,
  uploads,
  ffmpegPath,
  fontsDir,
  signal,
  emit,
}: {
  project: StudioProject;
  uploads: ReadonlyMap<string, UploadedMediaFile>;
  ffmpegPath?: string;
  fontsDir?: string;
  signal: AbortSignal;
  emit: (event: RenderStreamEvent) => void;
}): Promise<RenderRecord> {
  const main = autoReelMainAsset(project);
  const music = autoReelMusicAsset(project);
  const supportingAssets = autoReelSupportingAssets(project, main);
  const requireUpload = (asset: MediaAsset): UploadedMediaFile => {
    const upload = uploads.get(asset.id);
    if (!upload) {
      throw new EditingServiceError(
        "invalid-project",
        `Auto Reel references media "${asset.fileName}" but no file was uploaded for it.`,
      );
    }
    return upload;
  };
  const mainUpload = requireUpload(main);
  const musicUpload = music ? requireUpload(music) : null;
  const supporting: AutoReelSupportingInput[] = supportingAssets.map((asset) => {
    const upload = requireUpload(asset);
    return {
      assetId: asset.id,
      filePath: upload.filePath,
      fileName: asset.fileName || upload.fileName,
      kind: asset.kind as "image" | "video",
    };
  });
  return (
    await runAutoReelRender({
      inputPath: mainUpload.filePath,
      source: {
        fileName: main.fileName || mainUpload.fileName,
        sizeBytes: main.sizeBytes ?? mainUpload.sizeBytes,
        mimeType: main.mimeType ?? mainUpload.mimeType,
      },
      ...(main.durationMs ? { sourceDurationMs: main.durationMs } : {}),
      transcript: project.transcript ?? undefined,
      brief: project.autoReel?.brief ?? "",
      musicPath: musicUpload?.filePath ?? null,
      musicFileName: music?.fileName ?? musicUpload?.fileName ?? null,
      supporting,
      ffmpegPath: ffmpegPath ?? requireFfmpegPath(),
      fontsDir: fontsDir ?? defaultFontsDir(),
      signal,
      emit,
      projectName: project.name,
    })
  ).record;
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
  if (project.autoReel?.enabled) {
    return runWorkspaceAutoReelRender({
      project,
      projectId,
      roots,
      ffmpegPath,
      fontsDir,
      signal,
      emit,
    });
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
  if (project.autoReel?.enabled) {
    return runUploadedAutoReelRender({
      project,
      uploads,
      ffmpegPath,
      fontsDir,
      signal,
      emit,
    });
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
  if (error instanceof RenderEngineError || error instanceof AutoReelRenderError) {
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

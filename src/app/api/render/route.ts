import { randomUUID } from "node:crypto";
import { createWriteStream } from "node:fs";
import { mkdir, rm } from "node:fs/promises";
import path from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import type { RenderStreamEvent } from "@/features/rendering/contracts";
import {
  getEffectiveTimeline,
  isRecord,
  isValidMediaId,
  MAX_MEDIA_ASSETS,
} from "@/features/editing/validation";
import { resolveFfmpeg } from "@/server/local-processing/ffmpeg";
import { getTempDir } from "@/server/local-processing/paths";
import { createNdjsonResponse } from "@/server/local-processing/stream-response";
import { MAX_SOURCE_BYTES } from "@/server/local-processing/transcribe";
import {
  RenderEngineError,
  runLocalRender,
} from "@/server/local-processing/render/engine";
import { AutoReelRenderError } from "@/server/local-processing/render/auto-reel/engine";
import { coerceRenderProject } from "@/server/local-processing/render/plan";
import { EditingServiceError } from "@/server/editing/errors";
import {
  renderErrorEvent,
  runUploadedProjectRender,
  type UploadedMediaFile,
} from "@/server/editing/render-service";

const MAX_TOTAL_UPLOAD_BYTES = MAX_SOURCE_BYTES * 2;

function jsonError(code: string, message: string, status: number): Response {
  return Response.json(
    { error: { code, message } },
    { status, headers: { "Cache-Control": "no-store" } },
  );
}

function safeExtension(fileName: string, mimeType: string): string {
  const ext = path.extname(fileName || "").toLowerCase();
  if (/^\.[a-z0-9]{1,5}$/.test(ext)) return ext;
  const mime = mimeType.toLowerCase();
  if (mime === "image/jpeg") return ".jpg";
  if (mime === "image/png") return ".png";
  if (mime === "image/webp") return ".webp";
  if (mime.startsWith("audio/")) {
    if (mime.includes("wav")) return ".wav";
    if (mime.includes("mpeg")) return ".mp3";
    if (mime.includes("mp4") || mime.includes("m4a")) return ".m4a";
    if (mime.includes("ogg")) return ".ogg";
    return ".mp3";
  }
  return ".mp4";
}

function safeBaseName(value: string): string {
  return value.replace(/[^a-zA-Z0-9_-]+/g, "_").slice(0, 64) || "media";
}

async function persistUpload(
  file: File,
  uploadDir: string,
  baseName: string,
): Promise<UploadedMediaFile> {
  const fileName = file.name && typeof file.name === "string" ? file.name.slice(0, 180) : "source.mp4";
  const targetPath = path.join(
    /*turbopackIgnore: true*/ uploadDir,
    `${safeBaseName(baseName)}${safeExtension(fileName, file.type)}`,
  );
  const webStream = file.stream() as unknown as Parameters<typeof Readable.fromWeb>[0];
  await pipeline(Readable.fromWeb(webStream), createWriteStream(targetPath));
  return {
    filePath: targetPath,
    fileName,
    mimeType: file.type || "application/octet-stream",
    sizeBytes: file.size,
  };
}

export async function POST(request: Request) {
  const ffmpeg = resolveFfmpeg();
  if (!ffmpeg.available || !ffmpeg.path) {
    return jsonError(
      "ffmpeg-unavailable",
      ffmpeg.error ?? "The bundled local FFmpeg runtime is unavailable.",
      503,
    );
  }

  const rawLength = request.headers.get("content-length");
  const contentLength = rawLength ? Number.parseInt(rawLength, 10) : Number.NaN;
  if (Number.isFinite(contentLength) && contentLength > MAX_TOTAL_UPLOAD_BYTES + 8 * 1024 * 1024) {
    return jsonError(
      "source-too-large",
      `This upload is larger than the ${Math.round(MAX_TOTAL_UPLOAD_BYTES / (1024 * 1024))} MB local upload limit.`,
      413,
    );
  }

  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return jsonError("invalid-request", "Expected a multipart form with media files and project.", 400);
  }

  const projectRaw = form.get("project");
  if (typeof projectRaw !== "string") {
    return jsonError("invalid-request", "The render request is missing its project draft.", 400);
  }

  let parsedProject: unknown;
  try {
    parsedProject = JSON.parse(projectRaw);
  } catch {
    return jsonError("invalid-request", "The render project JSON could not be read.", 400);
  }
  if (!isRecord(parsedProject)) {
    return jsonError("invalid-request", "The render project must be a JSON object.", 400);
  }
  const project = coerceRenderProject(parsedProject);

  // Collect uploaded files. `file:<assetId>` is the explicit multi-source
  // contract; the legacy `file` field remains supported for single-clip drafts.
  let legacyFile: File | null = null;
  const keyedFiles = new Map<string, File>();
  const looseFiles: File[] = [];
  let totalBytes = 0;

  for (const [key, value] of form.entries()) {
    if (typeof value === "string") continue;
    const file = value as File;
    if (key.startsWith("file:")) {
      const assetId = key.slice("file:".length).trim();
      if (!isValidMediaId(assetId)) {
        return jsonError("invalid-request", `Invalid media field name: ${key}`, 400);
      }
      if (keyedFiles.has(assetId)) {
        return jsonError("invalid-request", `Two uploaded files use the same media id: ${assetId}`, 400);
      }
      keyedFiles.set(assetId, file);
    } else if (key === "file") {
      if (legacyFile) {
        looseFiles.push(file);
      } else {
        legacyFile = file;
      }
    } else if (key === "files" || key === "files[]" || key.startsWith("file[")) {
      looseFiles.push(file);
    }
  }

  const allRawFiles = [
    ...(legacyFile ? [legacyFile] : []),
    ...keyedFiles.values(),
    ...looseFiles,
  ];
  if (allRawFiles.length === 0) {
    return jsonError("empty-source", "Choose at least one source file to render.", 400);
  }
  if (allRawFiles.length > MAX_MEDIA_ASSETS) {
    return jsonError("invalid-request", `A project supports up to ${MAX_MEDIA_ASSETS} media files.`, 400);
  }
  for (const file of allRawFiles) {
    if (typeof file.size === "number" && file.size <= 0) {
      return jsonError("empty-source", `The selected file "${file.name || "upload"}" is empty.`, 400);
    }
    if (file.size > MAX_SOURCE_BYTES) {
      return jsonError(
        "source-too-large",
        `"${file.name || "file"}" is larger than the ${Math.round(MAX_SOURCE_BYTES / (1024 * 1024))} MB per-file local render limit.`,
        413,
      );
    }
    totalBytes += file.size;
  }
  if (totalBytes > MAX_TOTAL_UPLOAD_BYTES) {
    return jsonError(
      "source-too-large",
      `The combined upload is larger than the ${Math.round(MAX_TOTAL_UPLOAD_BYTES / (1024 * 1024))} MB local upload limit.`,
      413,
    );
  }

  const media = project.media ?? [];
  const hasExplicitTimeline = Boolean(project.timeline);
  const hasNonLegacyMedia = media.length > 1 || media.some((asset) => asset.kind !== "video");
  const compositionRequested =
    Boolean(project.autoReel?.enabled) ||
    keyedFiles.size > 0 ||
    looseFiles.length > 0 ||
    hasExplicitTimeline ||
    hasNonLegacyMedia;

  const fontsDir = path.join(process.cwd(), "public", "fonts");
  const ffmpegPath = ffmpeg.path;
  const uploadDir = path.join(getTempDir(), `upload-${randomUUID()}`);

  // Legacy single-clip path: one video, no timeline, legacy `file` field.
  if (!compositionRequested && legacyFile) {
    const fileName =
      legacyFile.name && legacyFile.name.length > 0 ? legacyFile.name.slice(0, 180) : "source.mp4";
    const inputPath = path.join(uploadDir, `source${safeExtension(fileName, legacyFile.type)}`);
    try {
      await mkdir(uploadDir, { recursive: true });
      const webStream = legacyFile.stream() as unknown as Parameters<typeof Readable.fromWeb>[0];
      await pipeline(Readable.fromWeb(webStream), createWriteStream(inputPath));
    } catch {
      await rm(uploadDir, { recursive: true, force: true }).catch(() => undefined);
      return jsonError("render-failed", "Could not save the uploaded clip to local work storage.", 500);
    }
    return createNdjsonResponse<RenderStreamEvent>({
      requestSignal: request.signal,
      run: async (emit, signal) => {
        try {
          await runLocalRender({
            project,
            inputPath,
            source: {
              fileName,
              sizeBytes: legacyFile.size,
              mimeType: legacyFile.type || "video/mp4",
            },
            ffmpegPath,
            fontsDir,
            signal,
            emit,
          });
        } catch (error) {
          emit(renderErrorEvent(error));
        } finally {
          await rm(uploadDir, { recursive: true, force: true }).catch(() => undefined);
        }
      },
    });
  }

  // Composition path: map uploaded files to media asset ids, then let the
  // shared upload render service drive the same multi-source engine.
  const assetIds = new Set(media.map((asset) => asset.id));
  const uploadFiles = new Map<string, File>();
  for (const [assetId, file] of keyedFiles) {
    if (!assetIds.has(assetId)) {
      return jsonError(
        "invalid-request",
        `Uploaded file field references unknown media asset "${assetId}".`,
        400,
      );
    }
    uploadFiles.set(assetId, file);
  }

  const unassignedLoose: File[] = [];
  if (legacyFile) unassignedLoose.push(legacyFile);
  unassignedLoose.push(...looseFiles);
  for (const file of unassignedLoose) {
    if (uploadFiles.size >= media.length && media.length > 0) {
      return jsonError("invalid-request", `No media asset matches uploaded file "${file.name}".`, 400);
    }
    const unused = media.filter((asset) => !uploadFiles.has(asset.id));
    const byName = unused.filter((asset) => asset.fileName === file.name);
    const target =
      byName.length === 1
        ? byName[0]
        : unused.length === 1
          ? unused[0]
          : null;
    if (!target) {
      return jsonError(
        "invalid-request",
        `Could not match "${file.name}" to a media asset. Use "file:<assetId>" multipart fields for multi-source uploads.`,
        400,
      );
    }
    uploadFiles.set(target.id, file);
  }

  if (uploadFiles.size === 0) {
    return jsonError(
      "empty-source",
      "No uploaded files matched the project's media assets. Use \"file:<assetId>\" multipart fields.",
      400,
    );
  }

  const effectiveTimeline = getEffectiveTimeline(project);
  const referencedIds = new Set<string>([
    ...(effectiveTimeline?.segments.map((segment) => segment.mediaId) ?? []),
    ...(effectiveTimeline?.audio ?? []).map((layer) => layer.mediaId),
  ]);
  for (const assetId of referencedIds) {
    if (!uploadFiles.has(assetId)) {
      const asset = media.find((entry) => entry.id === assetId);
      return jsonError(
        "invalid-request",
        `The timeline references media "${asset?.fileName ?? assetId}" but no file was uploaded for it.`,
        400,
      );
    }
  }

  try {
    await mkdir(uploadDir, { recursive: true });
  } catch {
    return jsonError("render-failed", "Could not create local work storage for this render.", 500);
  }

  const uploads = new Map<string, UploadedMediaFile>();
  try {
    for (const [assetId, file] of uploadFiles) {
      uploads.set(assetId, await persistUpload(file, uploadDir, assetId));
    }
  } catch {
    await rm(uploadDir, { recursive: true, force: true }).catch(() => undefined);
    return jsonError("render-failed", "Could not save the uploaded media to local work storage.", 500);
  }

  return createNdjsonResponse<RenderStreamEvent>({
    requestSignal: request.signal,
    run: async (emit, signal) => {
      try {
        await runUploadedProjectRender({
          project,
          uploads,
          ffmpegPath,
          fontsDir,
          signal,
          emit,
        });
      } catch (error) {
        if (
          error instanceof RenderEngineError ||
          error instanceof AutoReelRenderError ||
          error instanceof EditingServiceError
        ) {
          emit(renderErrorEvent(error));
        } else {
          emit({
            type: "error",
            code: "render-failed",
            message: error instanceof Error ? error.message : "The local composition render failed.",
          });
        }
      } finally {
        await rm(uploadDir, { recursive: true, force: true }).catch(() => undefined);
      }
    },
  });
}

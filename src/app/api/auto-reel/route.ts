import { randomUUID } from "node:crypto";
import { createWriteStream } from "node:fs";
import { mkdir, rm } from "node:fs/promises";
import path from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import type { RenderStreamEvent } from "@/features/rendering/contracts";
import type { Transcript } from "@/features/rendering/contracts";
import { inferMediaKind } from "@/features/editing/validation";
import { resolveFfmpeg } from "@/server/local-processing/ffmpeg";
import { getTempDir } from "@/server/local-processing/paths";
import { createNdjsonResponse } from "@/server/local-processing/stream-response";
import { MAX_SOURCE_BYTES } from "@/server/local-processing/transcribe";
import {
  AutoReelRenderError,
  runAutoReelRender,
  type AutoReelSupportingInput,
} from "@/server/local-processing/render/auto-reel/engine";
import { renderErrorEvent } from "@/server/editing/render-service";

const MAX_AUTO_REEL_UPLOAD_BYTES = MAX_SOURCE_BYTES * 3;
const MAX_SUPPORTING_FILES = 12;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isTranscriptShape(value: unknown): value is Transcript {
  if (!isRecord(value) || !Array.isArray(value.segments)) return false;
  return value.segments.every(
    (segment) =>
      isRecord(segment) &&
      typeof segment.text === "string" &&
      typeof segment.startMs === "number" &&
      Number.isFinite(segment.startMs) &&
      typeof segment.endMs === "number" &&
      Number.isFinite(segment.endMs) &&
      Array.isArray(segment.words) &&
      segment.words.every(
        (word) =>
          isRecord(word) &&
          typeof word.text === "string" &&
          typeof word.startMs === "number" &&
          Number.isFinite(word.startMs) &&
          typeof word.endMs === "number" &&
          Number.isFinite(word.endMs),
      ),
  );
}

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

function fileFromForm(value: FormDataEntryValue | null): File | null {
  if (!value || typeof value === "string") return null;
  return value.size > 0 ? value : null;
}

async function persistUpload(file: File, uploadDir: string, baseName: string): Promise<string> {
  const fileName = file.name && typeof file.name === "string" ? file.name.slice(0, 180) : `${baseName}.bin`;
  const targetPath = path.join(
    /*turbopackIgnore: true*/ uploadDir,
    `${safeBaseName(baseName)}${safeExtension(fileName, file.type || "")}`,
  );
  const webStream = file.stream() as unknown as Parameters<typeof Readable.fromWeb>[0];
  await pipeline(Readable.fromWeb(webStream), createWriteStream(targetPath));
  return targetPath;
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
  if (Number.isFinite(contentLength) && contentLength > MAX_AUTO_REEL_UPLOAD_BYTES + 8 * 1024 * 1024) {
    return jsonError(
      "source-too-large",
      `This Auto Reel upload is larger than the ${Math.round(MAX_AUTO_REEL_UPLOAD_BYTES / (1024 * 1024))} MB local upload limit.`,
      413,
    );
  }

  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return jsonError("invalid-request", "Expected a multipart form with a raw talking-head video and optional music/supporting media.", 400);
  }

  const sourceFile = fileFromForm(form.get("source")) ?? fileFromForm(form.get("file"));
  if (!sourceFile) {
    return jsonError("empty-source", "Choose one raw talking-head video to make a Reel.", 400);
  }
  const sourceKind = inferMediaKind({
    mimeType: sourceFile.type,
    fileName: sourceFile.name,
  });
  if (sourceKind !== "video") {
    return jsonError("invalid-request", "Auto Reel needs a video as its main talking-head source.", 400);
  }

  const musicFile = fileFromForm(form.get("music"));
  if (musicFile) {
    const musicKind = inferMediaKind({ mimeType: musicFile.type, fileName: musicFile.name });
    if (musicKind !== "audio") {
      return jsonError("invalid-request", "The optional Auto Reel music upload must be an audio file.", 400);
    }
  }

  const supportingFiles = form
    .getAll("supporting")
    .map((value) => fileFromForm(value))
    .filter((file): file is File => file !== null);
  if (supportingFiles.length > MAX_SUPPORTING_FILES) {
    return jsonError("invalid-request", `Auto Reel supports up to ${MAX_SUPPORTING_FILES} supporting media files.`, 400);
  }
  for (const file of supportingFiles) {
    const kind = inferMediaKind({ mimeType: file.type, fileName: file.name });
    if (kind === "audio") {
      return jsonError("invalid-request", `Supporting media "${file.name}" must be an image or video, not audio.`, 400);
    }
  }

  const allFiles = [sourceFile, ...(musicFile ? [musicFile] : []), ...supportingFiles];
  let totalBytes = 0;
  for (const file of allFiles) {
    if (file.size <= 0) {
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
  if (totalBytes > MAX_AUTO_REEL_UPLOAD_BYTES) {
    return jsonError(
      "source-too-large",
      `The combined upload is larger than the ${Math.round(MAX_AUTO_REEL_UPLOAD_BYTES / (1024 * 1024))} MB local upload limit.`,
      413,
    );
  }

  let transcript: Transcript | null = null;
  const transcriptRaw = form.get("transcript");
  if (typeof transcriptRaw === "string" && transcriptRaw.trim()) {
    try {
      const parsed: unknown = JSON.parse(transcriptRaw);
      if (!isTranscriptShape(parsed)) {
        return jsonError(
          "invalid-request",
          "The supplied transcript JSON must contain timed segments with word timings.",
          400,
        );
      }
      transcript = parsed;
    } catch {
      return jsonError("invalid-request", "The supplied transcript JSON could not be read.", 400);
    }
  }
  const briefRaw = form.get("brief");
  const brief = typeof briefRaw === "string" ? briefRaw.replace(/\s+/g, " ").trim().slice(0, 600) : "";
  const nameRaw = form.get("projectName");
  const projectName =
    (typeof nameRaw === "string" && nameRaw.replace(/\s+/g, " ").trim().slice(0, 64)) ||
    sourceFile.name.replace(/\.[^.]+$/, "").replace(/\s+/g, " ").trim().slice(0, 64) ||
    "Auto Reel";

  const uploadDir = path.join(getTempDir(), `auto-reel-upload-${randomUUID()}`);
  try {
    await mkdir(uploadDir, { recursive: true });
  } catch {
    return jsonError("render-failed", "Could not create local work storage for this Auto Reel render.", 500);
  }

  let sourcePath: string;
  let musicPath: string | null = null;
  const supporting: AutoReelSupportingInput[] = [];
  try {
    sourcePath = await persistUpload(sourceFile, uploadDir, "source");
    if (musicFile) musicPath = await persistUpload(musicFile, uploadDir, "music");
    for (let index = 0; index < supportingFiles.length; index += 1) {
      const file = supportingFiles[index];
      const kind = inferMediaKind({ mimeType: file.type, fileName: file.name }) as "image" | "video";
      const filePath = await persistUpload(file, uploadDir, `supporting-${index + 1}`);
      supporting.push({
        assetId: `supporting-${index + 1}`,
        filePath,
        fileName: file.name || `supporting-${index + 1}`,
        kind,
      });
    }
  } catch {
    await rm(uploadDir, { recursive: true, force: true }).catch(() => undefined);
    return jsonError("render-failed", "Could not save the uploaded media to local work storage.", 500);
  }

  const fontsDir = path.join(process.cwd(), "public", "fonts");
  const ffmpegPath = ffmpeg.path;

  return createNdjsonResponse<RenderStreamEvent>({
    requestSignal: request.signal,
    run: async (emit, signal) => {
      try {
        await runAutoReelRender({
          inputPath: sourcePath,
          source: {
            fileName: sourceFile.name || "source.mp4",
            sizeBytes: sourceFile.size,
            mimeType: sourceFile.type || "video/mp4",
          },
          transcript,
          brief,
          musicPath,
          musicFileName: musicFile?.name ?? null,
          supporting,
          ffmpegPath,
          fontsDir,
          signal,
          emit,
          projectName,
        });
      } catch (error) {
        if (error instanceof AutoReelRenderError) {
          emit(renderErrorEvent(error));
        } else {
          emit({
            type: "error",
            code: "render-failed",
            message: error instanceof Error ? error.message : "The Auto Reel render failed.",
          });
        }
      } finally {
        await rm(uploadDir, { recursive: true, force: true }).catch(() => undefined);
      }
    },
  });
}

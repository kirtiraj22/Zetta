import { randomUUID } from "node:crypto";
import { createWriteStream } from "node:fs";
import { mkdir, rm } from "node:fs/promises";
import path from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import type { RenderStreamEvent } from "@/features/rendering/contracts";
import { resolveFfmpeg } from "@/server/local-processing/ffmpeg";
import { getTempDir } from "@/server/local-processing/paths";
import { createNdjsonResponse } from "@/server/local-processing/stream-response";
import { MAX_SOURCE_BYTES } from "@/server/local-processing/transcribe";
import {
  RenderEngineError,
  runLocalRender,
} from "@/server/local-processing/render/engine";

function jsonError(code: string, message: string, status: number): Response {
  return Response.json(
    { error: { code, message } },
    { status, headers: { "Cache-Control": "no-store" } },
  );
}

function safeExtension(fileName: string): string {
  const ext = path.extname(fileName || "").toLowerCase();
  return /^\.[a-z0-9]{1,5}$/.test(ext) ? ext : ".mp4";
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
  if (Number.isFinite(contentLength) && contentLength > MAX_SOURCE_BYTES + 4 * 1024 * 1024) {
    return jsonError(
      "source-too-large",
      `This clip is larger than the ${Math.round(MAX_SOURCE_BYTES / (1024 * 1024))} MB local render limit.`,
      413,
    );
  }

  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return jsonError("invalid-request", "Expected a multipart form with a source clip and project.", 400);
  }

  const uploaded = form.get("file");
  const projectRaw = form.get("project");
  if (!uploaded || typeof uploaded === "string") {
    return jsonError("empty-source", "Choose a source clip to render.", 400);
  }
  if (typeof projectRaw !== "string") {
    return jsonError("invalid-request", "The render request is missing its project draft.", 400);
  }

  let project: unknown;
  try {
    project = JSON.parse(projectRaw);
  } catch {
    return jsonError("invalid-request", "The render project JSON could not be read.", 400);
  }

  const fileName =
    typeof (uploaded as File).name === "string" && (uploaded as File).name
      ? (uploaded as File).name.slice(0, 180)
      : "source.mp4";
  const size = typeof uploaded.size === "number" ? uploaded.size : 0;
  if (size <= 0) {
    return jsonError("empty-source", "The selected clip is empty.", 400);
  }
  if (size > MAX_SOURCE_BYTES) {
    return jsonError(
      "source-too-large",
      `This clip is larger than the ${Math.round(MAX_SOURCE_BYTES / (1024 * 1024))} MB local render limit.`,
      413,
    );
  }

  const uploadDir = path.join(getTempDir(), `upload-${randomUUID()}`);
  const inputPath = path.join(uploadDir, `source${safeExtension(fileName)}`);

  try {
    await mkdir(uploadDir, { recursive: true });
    const webStream = uploaded.stream() as unknown as Parameters<typeof Readable.fromWeb>[0];
    await pipeline(Readable.fromWeb(webStream), createWriteStream(inputPath));
  } catch {
    await rm(uploadDir, { recursive: true, force: true }).catch(() => undefined);
    return jsonError("render-failed", "Could not save the uploaded clip to local work storage.", 500);
  }

  const fontsDir = path.join(process.cwd(), "public", "fonts");
  const ffmpegPath = ffmpeg.path;

  return createNdjsonResponse<RenderStreamEvent>({
    requestSignal: request.signal,
    run: async (emit, signal) => {
      try {
        await runLocalRender({
          project,
          inputPath,
          source: {
            fileName,
            sizeBytes: size,
            mimeType: uploaded.type || "video/mp4",
          },
          ffmpegPath,
          fontsDir,
          signal,
          emit,
        });
      } catch (error) {
        if (error instanceof RenderEngineError) {
          emit({ type: "error", code: error.code, message: error.message });
        } else {
          emit({
            type: "error",
            code: "render-failed",
            message: error instanceof Error ? error.message : "The local render failed.",
          });
        }
      } finally {
        await rm(uploadDir, { recursive: true, force: true }).catch(() => undefined);
      }
    },
  });
}

import { mkdir, mkdtemp, readFile, rm, stat } from "node:fs/promises";
import path from "node:path";
import type { MediaAsset } from "@/features/editing/contracts";
import { mediaKindFromPath } from "@/features/editing/validation";
import { resolveFfmpeg } from "@/server/local-processing/ffmpeg";
import { getTempDir } from "@/server/local-processing/paths";
import { isAbortError, runProcess } from "@/server/local-processing/run-process";
import { probeMediaWithFfmpeg, type ProbedSource } from "@/server/local-processing/render/probe";
import { transcribeLocalFile } from "@/server/local-processing/transcribe";
import type { Transcript } from "@/features/rendering/contracts";
import { EditingServiceError } from "./errors";
import {
  resolveWorkspaceMediaPath,
  WorkspaceError,
  type ResolvedWorkspaceFile,
} from "./workspace";

function ffmpegPathOrThrow(): string {
  const ffmpeg = resolveFfmpeg();
  if (!ffmpeg.available || !ffmpeg.path) {
    throw new EditingServiceError(
      "ffmpeg-unavailable",
      ffmpeg.error ?? "The bundled local FFmpeg runtime is unavailable.",
    );
  }
  return ffmpeg.path;
}

function mapWorkspaceError(error: unknown): never {
  if (error instanceof WorkspaceError) {
    const code =
      error.code === "not-found"
        ? "not-found"
        : error.code === "not-media"
          ? "not-media"
          : error.code === "not-a-file"
            ? "not-a-file"
            : error.code === "workspace-not-configured"
              ? "workspace-not-configured"
              : error.code === "invalid-workspace"
                ? "invalid-workspace"
                : "unsafe-path";
    throw new EditingServiceError(code, error.message);
  }
  throw error;
}

export async function resolveMediaPath(
  relativePath: string,
  roots: readonly string[],
): Promise<ResolvedWorkspaceFile> {
  try {
    return await resolveWorkspaceMediaPath(relativePath, roots);
  } catch (error) {
    mapWorkspaceError(error);
  }
}

export async function probeMediaFile(
  inputPath: string,
  kind?: MediaAsset["kind"],
  signal?: AbortSignal,
): Promise<ProbedSource> {
  const ffmpegPath = ffmpegPathOrThrow();
  try {
    return await probeMediaWithFfmpeg({
      ffmpegPath,
      inputPath,
      kind,
      signal: signal ?? new AbortController().signal,
    });
  } catch (error) {
    if (isAbortError(error)) throw error;
    throw new EditingServiceError(
      "media-analysis-failed",
      error instanceof Error ? error.message : "FFmpeg could not inspect this media file.",
    );
  }
}

export interface InspectedWorkspaceMedia {
  path: string;
  fileName: string;
  kind: MediaAsset["kind"];
  sizeBytes: number;
  modifiedAt: string;
  probe: ProbedSource;
}

export async function inspectWorkspaceMedia({
  relativePath,
  roots,
  signal,
}: {
  relativePath: string;
  roots: readonly string[];
  signal?: AbortSignal;
}): Promise<InspectedWorkspaceMedia> {
  const resolved = await resolveMediaPath(relativePath, roots);
  const info = await stat(resolved.absolutePath);
  const probe = await probeMediaFile(resolved.absolutePath, resolved.kind, signal);
  return {
    path: resolved.relativePath,
    fileName: path.basename(resolved.absolutePath),
    kind: resolved.kind,
    sizeBytes: info.size,
    modifiedAt: info.mtime.toISOString(),
    probe,
  };
}

export async function importWorkspaceMediaAsset({
  assetId,
  relativePath,
  roots,
  signal,
}: {
  assetId: string;
  relativePath: string;
  roots: readonly string[];
  signal?: AbortSignal;
}): Promise<MediaAsset> {
  const resolved = await resolveMediaPath(relativePath, roots);
  const info = await stat(resolved.absolutePath);
  const probe = await probeMediaFile(resolved.absolutePath, resolved.kind, signal);
  const fileName = path.basename(resolved.absolutePath);
  const mimeType =
    resolved.kind === "video"
      ? "video/mp4"
      : resolved.kind === "image"
        ? `image/${path.extname(fileName).slice(1).toLowerCase() || "jpeg"}`
        : `audio/${path.extname(fileName).slice(1).toLowerCase() || "mpeg"}`;
  return {
    id: assetId,
    kind: resolved.kind,
    fileName,
    mimeType,
    sizeBytes: info.size,
    path: resolved.relativePath,
    ...(probe.durationMs > 0 ? { durationMs: probe.durationMs } : {}),
    ...(probe.width > 0 ? { width: probe.width } : {}),
    ...(probe.height > 0 ? { height: probe.height } : {}),
    hasAudio: probe.hasAudio,
  };
}

export interface ExtractedFrame {
  atMs: number;
  mimeType: "image/jpeg";
  dataBase64: string;
  width: number;
  height: number;
}

export async function extractWorkspaceFrames({
  relativePath,
  roots,
  count = 3,
  timesMs,
  signal,
}: {
  relativePath: string;
  roots: readonly string[];
  count?: number;
  timesMs?: number[];
  signal?: AbortSignal;
}): Promise<{ path: string; kind: MediaAsset["kind"]; durationMs: number; frames: ExtractedFrame[] }> {
  const resolved = await resolveMediaPath(relativePath, roots);
  if (resolved.kind === "audio") {
    throw new EditingServiceError(
      "invalid-request",
      "Frame extraction is available for video and image media, not audio.",
    );
  }
  const probe = await probeMediaFile(resolved.absolutePath, resolved.kind, signal);
  const ffmpegPath = ffmpegPathOrThrow();
  const wanted = Math.max(1, Math.min(8, count));
  const maxAt = Math.max(0, probe.durationMs - 80);
  let times: number[];
  if (timesMs && timesMs.length > 0) {
    times = timesMs.slice(0, 8).map((value) => Math.round(Math.max(0, Math.min(maxAt, value))));
  } else if (resolved.kind === "image") {
    times = [0];
  } else {
    times = Array.from({ length: wanted }, (_, index) => {
      const fraction = wanted === 1 ? 0.5 : index / (wanted - 1);
      const safeFraction = 0.08 + fraction * 0.84;
      return Math.round(maxAt * safeFraction);
    });
  }
  const tempRoot = path.join(getTempDir(), "frames");
  await mkdir(tempRoot, { recursive: true });
  const workDir = await mkdtemp(path.join(tempRoot, "frame-"));
  const frames: ExtractedFrame[] = [];
  try {
    let index = 0;
    for (const atMs of times) {
      const outputPath = path.join(workDir, `frame-${index}.jpg`);
      const args = [
        "-hide_banner",
        "-nostdin",
        "-y",
        "-loglevel",
        "error",
        ...(resolved.kind === "video" ? ["-ss", (atMs / 1000).toFixed(3)] : []),
        "-i",
        resolved.absolutePath,
        "-frames:v",
        "1",
        "-vf",
        "scale=640:-2:flags=lanczos",
        "-q:v",
        "4",
        outputPath,
      ];
      let result;
      try {
        result = await runProcess(ffmpegPath, args, {
          signal: signal ?? new AbortController().signal,
        });
      } catch (error) {
        if (isAbortError(error)) throw error;
        throw new EditingServiceError(
          "media-analysis-failed",
          error instanceof Error ? error.message : "FFmpeg could not extract a frame.",
        );
      }
      if (result.code !== 0) {
        const detail = result.stderr.trim().split(/\r?\n/).slice(-2).join(" · ");
        throw new EditingServiceError(
          "media-analysis-failed",
          `FFmpeg could not extract a frame at ${atMs} ms${detail ? `: ${detail}` : "."}`,
        );
      }
      const bytes = await readFile(outputPath);
      // Probe output dimensions; fall back to a sensible 16:9 estimate.
      const outProbe = await probeMediaWithFfmpeg({
        ffmpegPath,
        inputPath: outputPath,
        kind: "image",
        signal: signal ?? new AbortController().signal,
      }).catch(() => null);
      frames.push({
        atMs,
        mimeType: "image/jpeg",
        dataBase64: bytes.toString("base64"),
        width: outProbe?.width ?? 640,
        height: outProbe?.height ?? 360,
      });
      index += 1;
    }
  } finally {
    await rm(workDir, { recursive: true, force: true }).catch(() => undefined);
  }
  return {
    path: resolved.relativePath,
    kind: resolved.kind,
    durationMs: probe.durationMs,
    frames,
  };
}

export async function detectWorkspaceScenes({
  relativePath,
  roots,
  threshold = 0.35,
  signal,
}: {
  relativePath: string;
  roots: readonly string[];
  threshold?: number;
  signal?: AbortSignal;
}): Promise<{ path: string; durationMs: number; threshold: number; scenes: { atMs: number }[] }> {
  const resolved = await resolveMediaPath(relativePath, roots);
  if (resolved.kind !== "video") {
    if (resolved.kind === "image") {
      return { path: resolved.relativePath, durationMs: 0, threshold, scenes: [] };
    }
    throw new EditingServiceError("invalid-request", "Scene detection is available for video media.");
  }
  const probe = await probeMediaFile(resolved.absolutePath, resolved.kind, signal);
  const ffmpegPath = ffmpegPathOrThrow();
  const safeThreshold = Math.max(0.05, Math.min(0.95, threshold));
  const filter = `select='gt(scene,${safeThreshold.toFixed(2)})',showinfo`;
  let result;
  try {
    result = await runProcess(
      ffmpegPath,
      [
        "-hide_banner",
        "-nostdin",
        "-i",
        resolved.absolutePath,
        "-an",
        "-vf",
        filter,
        "-f",
        "null",
        "-",
      ],
      { signal: signal ?? new AbortController().signal },
    );
  } catch (error) {
    if (isAbortError(error)) throw error;
    throw new EditingServiceError(
      "media-analysis-failed",
      error instanceof Error ? error.message : "FFmpeg could not scan scene changes.",
    );
  }
  if (result.code !== 0) {
    const detail = result.stderr.trim().split(/\r?\n/).slice(-2).join(" · ");
    throw new EditingServiceError(
      "media-analysis-failed",
      `FFmpeg scene detection failed${detail ? `: ${detail}` : "."}`,
    );
  }
  const output = `${result.stderr}\n${result.stdout}`;
  const times = new Set<number>();
  for (const match of output.matchAll(/pts_time:([0-9]+(?:\.[0-9]+)?)/g)) {
    const secondsValue = Number.parseFloat(match[1]);
    if (!Number.isFinite(secondsValue)) continue;
    const atMs = Math.round(secondsValue * 1000);
    if (atMs > 100 && atMs < probe.durationMs - 100) times.add(atMs);
  }
  return {
    path: resolved.relativePath,
    durationMs: probe.durationMs,
    threshold: safeThreshold,
    scenes: [...times].sort((a, b) => a - b).map((atMs) => ({ atMs })),
  };
}

export async function transcribeWorkspaceMedia({
  relativePath,
  roots,
  signal,
}: {
  relativePath: string;
  roots: readonly string[];
  signal?: AbortSignal;
}): Promise<{ path: string; transcript: Transcript }> {
  const resolved = await resolveMediaPath(relativePath, roots);
  if (resolved.kind === "image") {
    throw new EditingServiceError("invalid-request", "Images cannot be transcribed.");
  }
  try {
    const transcript = await transcribeLocalFile({
      inputPath: resolved.absolutePath,
      signal: signal ?? new AbortController().signal,
    });
    return { path: resolved.relativePath, transcript };
  } catch (error) {
    if (isAbortError(error)) throw error;
    throw new EditingServiceError(
      "transcription-failed",
      error instanceof Error ? error.message : "Local transcription failed.",
    );
  }
}

// Re-exported for services that need to keep media kind validation consistent.
export { mediaKindFromPath };

import { accessSync, constants, statSync } from "node:fs";
import ffmpegStatic from "ffmpeg-static";
import { runProcess } from "./run-process";

export function isExecutableFile(filePath: string): boolean {
  try {
    const stats = statSync(filePath);
    if (!stats.isFile()) return false;
    const mode = process.platform === "win32" ? constants.F_OK : constants.X_OK;
    accessSync(filePath, mode);
    return true;
  } catch {
    return false;
  }
}

export interface FfmpegResolution {
  available: boolean;
  source: "env" | "bundled" | null;
  path: string | null;
  error: string | null;
}

export function resolveFfmpeg(): FfmpegResolution {
  const envPath = process.env.FFMPEG_PATH?.trim();
  if (envPath) {
    if (isExecutableFile(envPath)) {
      return { available: true, source: "env", path: envPath, error: null };
    }
    return {
      available: false,
      source: "env",
      path: envPath,
      error: `FFMPEG_PATH does not point to an executable file: ${envPath}`,
    };
  }

  const bundled = typeof ffmpegStatic === "string" && ffmpegStatic.length > 0 ? ffmpegStatic : null;
  if (bundled && isExecutableFile(bundled)) {
    return { available: true, source: "bundled", path: bundled, error: null };
  }

  return {
    available: false,
    source: "bundled",
    path: bundled,
    error:
      "FFmpeg is unavailable. Run npm install to restore the bundled ffmpeg-static binary, or set FFMPEG_PATH.",
  };
}

export type AudioExtractionErrorCode = "no-audio" | "audio-extraction-failed";

export class AudioExtractionError extends Error {
  readonly code: AudioExtractionErrorCode;

  constructor(code: AudioExtractionErrorCode, message: string) {
    super(message);
    this.name = "AudioExtractionError";
    this.code = code;
  }
}

/**
 * FFmpeg reports an audio-less input across several lines; the final line is
 * generic ("Invalid argument"), so classify using the full bounded output.
 */
export function isNoAudioErrorOutput(output: string): boolean {
  return /does not contain any stream|matches no streams/i.test(output);
}

function shortDetail(output: string): string {
  const lines = output
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
  const detail = lines[lines.length - 1] ?? "";
  return detail.length > 220 ? `${detail.slice(0, 217)}…` : detail;
}

export async function extractAudioToWav({
  ffmpegPath,
  inputPath,
  outputPath,
  signal,
}: {
  ffmpegPath: string;
  inputPath: string;
  outputPath: string;
  signal: AbortSignal;
}): Promise<void> {
  const result = await runProcess(
    ffmpegPath,
    [
      "-nostdin",
      "-hide_banner",
      "-loglevel",
      "error",
      "-y",
      "-i",
      inputPath,
      "-vn",
      "-ac",
      "1",
      "-ar",
      "16000",
      "-c:a",
      "pcm_s16le",
      outputPath,
    ],
    { signal },
  );

  if (result.code === 0) return;

  if (isNoAudioErrorOutput(`${result.stderr}\n${result.stdout}`)) {
    throw new AudioExtractionError(
      "no-audio",
      "No audio track was found in this clip. Import a clip with spoken audio.",
    );
  }

  const detail = shortDetail(result.stderr || result.stdout);

  throw new AudioExtractionError(
    "audio-extraction-failed",
    detail
      ? `FFmpeg could not extract audio from this clip: ${detail}`
      : "FFmpeg could not extract audio from this clip. The file may be corrupt or use an unsupported codec.",
  );
}

import type { MediaKind } from "@/features/editing/contracts";
import { runProcess } from "../run-process";

export interface ProbedSource {
  /** Absent on legacy callers/tests; always set by the prober. */
  kind?: MediaKind;
  durationMs: number;
  width: number;
  height: number;
  fps: number;
  hasAudio: boolean;
  videoCodec: string;
  audioCodec?: string;
}

function parseClock(value: string): number | null {
  const match = /^(\d+):(\d{2}):(\d{2}(?:\.\d+)?)$/.exec(value.trim());
  if (!match) return null;
  const seconds = Number(match[1]) * 3600 + Number(match[2]) * 60 + Number.parseFloat(match[3]);
  return Number.isFinite(seconds) ? seconds : null;
}

/**
 * Probe a local media file using only FFmpeg's banner output (the bundled
 * ffmpeg-static install does not ship ffprobe). Never trusts browser metadata.
 *
 * Images are valid inputs with zero intrinsic duration; video and audio need
 * a readable duration and the expected stream.
 */
export async function probeMediaWithFfmpeg({
  ffmpegPath,
  inputPath,
  signal,
  kind,
}: {
  ffmpegPath: string;
  inputPath: string;
  signal: AbortSignal;
  kind?: MediaKind;
}): Promise<ProbedSource> {
  const result = await runProcess(
    ffmpegPath,
    ["-nostdin", "-hide_banner", "-i", inputPath],
    { signal },
  );
  const output = `${result.stderr}\n${result.stdout}`;

  const durationMatch = /Duration:\s*(\d+:\d{2}:\d{2}(?:\.\d+)?)/.exec(output);
  const durationSeconds = durationMatch ? parseClock(durationMatch[1]) : null;
  const lines = output.split(/\r?\n/);
  const videoLine = lines.find((line) => /Stream #\d+:\d+.*Video:/.test(line));
  const audioLine = lines.find((line) => /Stream #\d+:\d+.*Audio:/.test(line));
  const hasAudio = Boolean(audioLine);
  const audioCodecMatch = audioLine ? /Audio:\s*([a-zA-Z0-9_]+)/.exec(audioLine) : null;
  const audioCodec = audioCodecMatch?.[1] ?? undefined;

  if (kind === "image") {
    if (!videoLine) {
      throw new Error("No image stream was found in this file.");
    }
    const sizeMatch = /,\s*(\d{2,5})x(\d{2,5})(?:[\s,[]|$)/.exec(videoLine);
    const width = sizeMatch ? Number.parseInt(sizeMatch[1], 10) : 0;
    const height = sizeMatch ? Number.parseInt(sizeMatch[2], 10) : 0;
    if (!width || !height) {
      throw new Error("Could not read the image dimensions from this file.");
    }
    const codecMatch = /Video:\s*([a-zA-Z0-9_]+)/.exec(videoLine);
    return {
      kind: "image",
      durationMs: 0,
      width,
      height,
      fps: 0,
      hasAudio: false,
      videoCodec: codecMatch?.[1] ?? "unknown",
    };
  }

  if (durationSeconds === null || durationSeconds <= 0) {
    throw new Error(
      kind === "audio"
        ? "Could not read the audio duration. The file may be corrupt or unsupported."
        : "Could not read the clip duration. The file may be corrupt or unsupported.",
    );
  }

  if (kind === "audio") {
    if (!audioLine) {
      throw new Error("No audio stream was found in this file.");
    }
    return {
      kind: "audio",
      durationMs: Math.max(1, Math.round(durationSeconds * 1000)),
      width: 0,
      height: 0,
      fps: 0,
      hasAudio: true,
      videoCodec: "none",
      ...(audioCodec ? { audioCodec } : {}),
    };
  }

  if (!videoLine) {
    throw new Error("No video stream was found in this clip.");
  }

  const sizeMatch = /,\s*(\d{2,5})x(\d{2,5})(?:[\s,[]|$)/.exec(videoLine);
  const width = sizeMatch ? Number.parseInt(sizeMatch[1], 10) : 0;
  const height = sizeMatch ? Number.parseInt(sizeMatch[2], 10) : 0;
  if (!width || !height) {
    throw new Error("Could not read the video dimensions from this clip.");
  }

  const fpsMatch = /(\d+(?:\.\d+)?)\s*fps/.exec(videoLine);
  const fps = fpsMatch ? Number.parseFloat(fpsMatch[1]) : 30;
  const codecMatch = /Video:\s*([a-zA-Z0-9_]+)/.exec(videoLine);

  return {
    kind: "video",
    durationMs: Math.max(1, Math.round(durationSeconds * 1000)),
    width,
    height,
    fps: Number.isFinite(fps) && fps > 0 ? Math.min(fps, 120) : 30,
    hasAudio,
    videoCodec: codecMatch?.[1] ?? "unknown",
    ...(audioCodec ? { audioCodec } : {}),
  };
}

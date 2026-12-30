import { runProcess } from "../run-process";

export interface ProbedSource {
  durationMs: number;
  width: number;
  height: number;
  fps: number;
  hasAudio: boolean;
  videoCodec: string;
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
 */
export async function probeMediaWithFfmpeg({
  ffmpegPath,
  inputPath,
  signal,
}: {
  ffmpegPath: string;
  inputPath: string;
  signal: AbortSignal;
}): Promise<ProbedSource> {
  const result = await runProcess(
    ffmpegPath,
    ["-nostdin", "-hide_banner", "-i", inputPath],
    { signal },
  );
  const output = `${result.stderr}\n${result.stdout}`;

  const durationMatch = /Duration:\s*(\d+:\d{2}:\d{2}(?:\.\d+)?)/.exec(output);
  const durationSeconds = durationMatch ? parseClock(durationMatch[1]) : null;
  if (durationSeconds === null || durationSeconds <= 0) {
    throw new Error("Could not read the clip duration. The file may be corrupt or unsupported.");
  }

  const videoLine = output
    .split(/\r?\n/)
    .find((line) => /Stream #\d+:\d+.*Video:/.test(line));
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
  const hasAudio = /Stream #\d+:\d+.*Audio:/.test(output);

  return {
    durationMs: Math.max(1, Math.round(durationSeconds * 1000)),
    width,
    height,
    fps: Number.isFinite(fps) && fps > 0 ? Math.min(fps, 120) : 30,
    hasAudio,
    videoCodec: codecMatch?.[1] ?? "unknown",
  };
}

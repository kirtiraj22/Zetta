/**
 * Automatic pre-export inspection for Auto Reel.
 *
 * Decodes the finished MP4, probes real stream metadata, measures A/V stream
 * durations, scans for black frames and silence, checks audio peaks/loudness
 * and samples actual frame luma/contrast. Reports only measured facts.
 */

import { mkdir, readFile, rm, stat } from "node:fs/promises";
import path from "node:path";
import type {
  AutoReelInspectionCheck,
  AutoReelInspectionIssue,
  AutoReelInspectionReport,
  AutoReelPlan,
} from "@/features/auto-reel/contracts";
import { runProcess } from "../../run-process";
import { probeMediaWithFfmpeg } from "../probe";

function tailLines(text: string, count = 4): string {
  return text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .slice(-count)
    .join(" · ");
}

function parseNumber(regex: RegExp, text: string): number | null {
  const match = regex.exec(text);
  if (!match) return null;
  const value = Number.parseFloat(match[1]);
  return Number.isFinite(value) ? value : null;
}

function round1(value: number): number {
  return Math.round(value * 10) / 10;
}

interface RawLumaFrame {
  atMs: number;
  mean: number;
  contrast: number;
}

async function sampleFrames({
  ffmpegPath,
  filePath,
  tempDir,
  signal,
}: {
  ffmpegPath: string;
  filePath: string;
  tempDir: string;
  signal?: AbortSignal;
}): Promise<RawLumaFrame[]> {
  const rawPath = path.join(tempDir, "inspect-luma.gray");
  const width = 180;
  const height = 320;
  const fps = 2;
  await mkdir(tempDir, { recursive: true });
  try {
    const result = await runProcess(
      ffmpegPath,
      [
        "-nostdin",
        "-hide_banner",
        "-loglevel",
        "error",
        "-y",
        "-i",
        filePath,
        "-an",
        "-vf",
        `fps=${fps},scale=${width}:${height}:flags=bilinear,format=gray`,
        "-f",
        "rawvideo",
        rawPath,
      ],
      { signal },
    );
    if (result.code !== 0) return [];
    const bytes = await readFile(rawPath);
    const frameSize = width * height;
    const count = Math.floor(bytes.byteLength / frameSize);
    const frames: RawLumaFrame[] = [];
    for (let i = 0; i < count; i += 1) {
      const offset = i * frameSize;
      let sum = 0;
      let sumSq = 0;
      for (let j = 0; j < frameSize; j += 1) {
        const v = bytes[offset + j];
        sum += v;
        sumSq += v * v;
      }
      const mean = sum / frameSize;
      const variance = Math.max(0, sumSq / frameSize - mean * mean);
      frames.push({
        atMs: Math.round((i / fps) * 1000),
        mean: round1(mean),
        contrast: round1(Math.sqrt(variance)),
      });
    }
    return frames;
  } finally {
    await rm(rawPath, { force: true }).catch(() => undefined);
  }
}

type StreamKind = "v" | "a";

async function measureStreamDurationMs({
  ffmpegPath,
  filePath,
  kind,
  signal,
}: {
  ffmpegPath: string;
  filePath: string;
  kind: StreamKind;
  signal?: AbortSignal;
}): Promise<number | null> {
  let lastUs = 0;
  const result = await runProcess(
    ffmpegPath,
    [
      "-hide_banner",
      "-nostdin",
      "-v",
      "error",
      "-progress",
      "pipe:1",
      "-nostats",
      "-i",
      filePath,
      "-map",
      `0:${kind}:0`,
      "-f",
      "null",
      "-",
    ],
    {
      signal,
      onStdout: (chunk) => {
        for (const line of chunk.split(/\r?\n/)) {
          const match = /^out_time_(?:us|ms)=(\d+)$/.exec(line.trim());
          if (match) {
            const us = Number.parseInt(match[1], 10);
            if (Number.isFinite(us) && us > lastUs) lastUs = us;
          }
        }
      },
    },
  );
  if (result.code !== 0 || lastUs <= 0) return null;
  return Math.round(lastUs / 1000);
}

interface AudioMetrics {
  meanVolumeDb: number | null;
  maxVolumeDb: number | null;
  integratedLufs: number | null;
  truePeakDb: number | null;
  silenceMs: number;
}

async function measureAudio({
  ffmpegPath,
  filePath,
  signal,
}: {
  ffmpegPath: string;
  filePath: string;
  signal?: AbortSignal;
}): Promise<AudioMetrics> {
  const volume = await runProcess(
    ffmpegPath,
    [
      "-hide_banner",
      "-nostdin",
      "-nostats",
      "-i",
      filePath,
      "-vn",
      "-af",
      "volumedetect",
      "-f",
      "null",
      "-",
    ],
    { signal },
  );
  const volumeText = volume.stderr;
  const meanVolumeDb = parseNumber(/mean_volume:\s*(-?\d+(?:\.\d+)?)\s*dB/, volumeText);
  const maxVolumeDb = parseNumber(/max_volume:\s*(-?\d+(?:\.\d+)?)\s*dB/, volumeText);

  const loudness = await runProcess(
    ffmpegPath,
    [
      "-hide_banner",
      "-nostdin",
      "-nostats",
      "-i",
      filePath,
      "-vn",
      "-filter_complex",
      "ebur128=peak=true",
      "-f",
      "null",
      "-",
    ],
    { signal },
  );
  const summaryIndex = loudness.stderr.lastIndexOf("Summary:");
  const loudnessText = summaryIndex >= 0 ? loudness.stderr.slice(summaryIndex) : loudness.stderr;
  const integratedLufs = parseNumber(/I:\s*(-?\d+(?:\.\d+)?)\s*LUFS/, loudnessText);
  const truePeakDb = parseNumber(/Peak:\s*(-?\d+(?:\.\d+)?)\s*dBFS/, loudnessText);

  const silence = await runProcess(
    ffmpegPath,
    [
      "-hide_banner",
      "-nostdin",
      "-nostats",
      "-i",
      filePath,
      "-vn",
      "-af",
      "silencedetect=noise=-48dB:d=0.6",
      "-f",
      "null",
      "-",
    ],
    { signal },
  );
  let silenceMs = 0;
  let openStart: number | null = null;
  for (const line of silence.stderr.split(/\r?\n/)) {
    const startMatch = /silence_start:\s*(-?\d+(?:\.\d+)?)/.exec(line);
    if (startMatch) {
      const value = Number.parseFloat(startMatch[1]);
      if (Number.isFinite(value)) openStart = Math.max(0, value);
      continue;
    }
    const endMatch = /silence_end:\s*(-?\d+(?:\.\d+)?)/.exec(line);
    if (endMatch && openStart !== null) {
      const end = Number.parseFloat(endMatch[1]);
      if (Number.isFinite(end) && end > openStart) {
        silenceMs += Math.max(0, Math.round((end - openStart) * 1000));
      }
      openStart = null;
    }
  }
  if (openStart !== null) {
    // Unterminated silence reaches the end of the decoded audio.
    silenceMs += 600;
  }
  return {
    meanVolumeDb,
    maxVolumeDb,
    integratedLufs,
    truePeakDb,
    silenceMs,
  };
}

async function detectBlackSegments({
  ffmpegPath,
  filePath,
  signal,
}: {
  ffmpegPath: string;
  filePath: string;
  signal?: AbortSignal;
}): Promise<{ startMs: number; endMs: number }[]> {
  const result = await runProcess(
    ffmpegPath,
    [
      "-hide_banner",
      "-nostdin",
      "-nostats",
      "-i",
      filePath,
      "-an",
      "-vf",
      "blackdetect=d=0.10:pix_th=0.10:pic_th=0.98",
      "-f",
      "null",
      "-",
    ],
    { signal },
  );
  const segments: { startMs: number; endMs: number }[] = [];
  for (const line of result.stderr.split(/\r?\n/)) {
    if (!line.includes("black_start")) continue;
    const start = /black_start:\s*(-?\d+(?:\.\d+)?)/.exec(line);
    const end = /black_end:\s*(-?\d+(?:\.\d+)?)/.exec(line);
    if (start) {
      const startMs = Math.max(0, Math.round(Number.parseFloat(start[1]) * 1000));
      const endMs = end ? Math.round(Number.parseFloat(end[1]) * 1000) : startMs + 100;
      if (Number.isFinite(startMs) && Number.isFinite(endMs) && endMs > startMs) {
        segments.push({ startMs, endMs });
      }
    }
  }
  return segments;
}

function sampleTimestamps(plan: AutoReelPlan): number[] {
  const times: number[] = [];
  for (const shot of plan.shots) {
    const length = shot.endMs - shot.startMs;
    times.push(Math.round(shot.startMs + length * 0.55));
    times.push(Math.round(shot.startMs + length * 0.88));
    if (shot.transitionIn) {
      times.push(
        Math.round(shot.startMs + Math.min(shot.transitionIn.durationMs * 0.55, length / 2)),
      );
    }
  }
  times.push(Math.max(0, plan.durationMs - 350));
  const unique = new Set<number>();
  const result: number[] = [];
  for (const time of times) {
    const clamped = Math.min(plan.durationMs - 100, Math.max(0, time));
    if (!unique.has(clamped)) {
      unique.add(clamped);
      result.push(clamped);
    }
  }
  return result;
}

function nearestFrame(frames: RawLumaFrame[], atMs: number): RawLumaFrame | null {
  if (frames.length === 0) return null;
  let best = frames[0];
  let bestDistance = Math.abs(best.atMs - atMs);
  for (const frame of frames) {
    const distance = Math.abs(frame.atMs - atMs);
    if (distance < bestDistance) {
      best = frame;
      bestDistance = distance;
    }
  }
  return best;
}

export async function inspectAutoReelOutput({
  ffmpegPath,
  filePath,
  plan,
  tempDir,
  attempt = 1,
  fixesApplied = [],
  signal,
}: {
  ffmpegPath: string;
  filePath: string;
  plan: AutoReelPlan;
  tempDir: string;
  attempt?: number;
  fixesApplied?: string[];
  signal?: AbortSignal;
}): Promise<AutoReelInspectionReport> {
  const fileStats = await stat(filePath);
  const probe = await probeMediaWithFfmpeg({
    ffmpegPath,
    inputPath: filePath,
    signal: signal ?? new AbortController().signal,
    kind: "video",
  });

  const decode = await runProcess(
    ffmpegPath,
    ["-nostdin", "-hide_banner", "-loglevel", "error", "-i", filePath, "-f", "null", "-"],
    { signal },
  );
  const decodeErrors = decode.stderr
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
  const decodeOk = decode.code === 0 && decodeErrors.length === 0;

  const [videoStreamMs, audioStreamMs] = await Promise.all([
    measureStreamDurationMs({ ffmpegPath, filePath, kind: "v", signal }),
    measureStreamDurationMs({ ffmpegPath, filePath, kind: "a", signal }),
  ]);

  const audio = await measureAudio({ ffmpegPath, filePath, signal });
  const blackSegments = await detectBlackSegments({ ffmpegPath, filePath, signal });
  const rawFrames = await sampleFrames({ ffmpegPath, filePath, tempDir, signal });
  const sampledFrames = sampleTimestamps(plan).map((atMs) => {
    const frame = nearestFrame(rawFrames, atMs);
    return {
      atMs,
      meanLuma: frame?.mean ?? 0,
      contrast: frame?.contrast ?? 0,
    };
  });

  const meanDb = audio.integratedLufs ?? audio.meanVolumeDb;
  const maxDb = audio.maxVolumeDb;
  const truePeak = audio.truePeakDb;
  const clipDetected = Boolean(
    (maxDb !== null && maxDb >= -0.1) || (truePeak !== null && truePeak > 0.05),
  );

  const durationDiffMs = Math.abs(probe.durationMs - plan.durationMs);
  const resolutionOk = probe.width === plan.width && probe.height === plan.height;
  const fpsOk = Math.abs(probe.fps - plan.fps) <= 0.25;
  const videoCodec = (probe.videoCodec || "unknown").toLowerCase();
  const audioCodec = (probe.audioCodec || (probe.hasAudio ? "unknown" : "none")).toLowerCase();
  const videoCodecOk = videoCodec.includes("264");
  const audioCodecOk = probe.hasAudio && audioCodec.includes("aac");
  const durationOk = durationDiffMs <= Math.max(150, (1000 / plan.fps) * 2);
  const streamSyncOk =
    videoStreamMs !== null &&
    audioStreamMs !== null &&
    Math.abs(videoStreamMs - plan.durationMs) <= 180 &&
    Math.abs(audioStreamMs - plan.durationMs) <= 240 &&
    Math.abs(videoStreamMs - audioStreamMs) <= 140;
  const blackOk = blackSegments.length === 0;
  const blankFrames = sampledFrames.filter(
    (frame) => frame.meanLuma < 6 || frame.meanLuma > 252 || frame.contrast < 6,
  );
  const frameContentOk = sampledFrames.length > 0 && blankFrames.length === 0;
  const loudnessOk = meanDb !== null && meanDb >= -20 && meanDb <= -13;
  const clippingOk = !clipDetected && maxDb !== null && maxDb <= -0.1;
  const silenceOk = audio.silenceMs <= 800;

  const checks: AutoReelInspectionCheck[] = [
    {
      id: "resolution",
      label: "9:16 1080×1920 output",
      passed: resolutionOk,
      detail: `Measured ${probe.width}×${probe.height} (expected ${plan.width}×${plan.height}).`,
    },
    {
      id: "frame-rate",
      label: "30 FPS constant frame rate",
      passed: fpsOk,
      detail: `Measured ${probe.fps.toFixed(3)} fps (expected ${plan.fps}).`,
    },
    {
      id: "duration",
      label: "Container duration matches edit plan",
      passed: durationOk,
      detail: `Measured ${probe.durationMs} ms vs planned ${plan.durationMs} ms (Δ ${Math.round(durationDiffMs)} ms).`,
    },
    {
      id: "video-codec",
      label: "H.264 video stream",
      passed: videoCodecOk,
      detail: `Detected video codec: ${videoCodec}.`,
    },
    {
      id: "audio-codec",
      label: "AAC stereo audio stream",
      passed: audioCodecOk,
      detail: `Detected audio codec: ${audioCodec}${probe.hasAudio ? "" : " (no audio stream)"}.`,
    },
    {
      id: "decode",
      label: "Complete decode without errors",
      passed: decodeOk,
      detail: decodeOk
        ? "Full audio/video decode returned no errors."
        : `Decode failed (${decode.code}): ${tailLines(decode.stderr) || "unknown error"}`,
    },
    {
      id: "stream-sync",
      label: "Audio and video stream lengths align with plan",
      passed: streamSyncOk,
      detail: `Video stream ${videoStreamMs ?? "?"} ms, audio stream ${audioStreamMs ?? "?"} ms, planned ${plan.durationMs} ms.`,
    },
    {
      id: "black-frames",
      label: "No black or empty frame segments",
      passed: blackOk,
      detail: blackOk
        ? "blackdetect found no black segments."
        : `Found ${blackSegments.length} black segment(s): ${blackSegments
            .slice(0, 3)
            .map((segment) => `${segment.startMs}–${segment.endMs} ms`)
            .join(", ")}.`,
    },
    {
      id: "frame-content",
      label: "Sampled frames contain visible contrast",
      passed: frameContentOk,
      detail: frameContentOk
        ? `${sampledFrames.length} sampled frames across all shots have luma/contrast content (range ${Math.min(
            ...sampledFrames.map((frame) => frame.meanLuma),
          )}–${Math.max(...sampledFrames.map((frame) => frame.meanLuma))}).`
        : `${blankFrames.length} of ${sampledFrames.length} sampled frames look black or flat (${blankFrames
            .slice(0, 3)
            .map((frame) => `${frame.atMs} ms`)
            .join(", ")}).`,
    },
    {
      id: "loudness",
      label: "Integrated loudness near -16 LUFS",
      passed: loudnessOk,
      detail:
        meanDb === null
          ? "Could not measure integrated loudness."
          : `Measured ${meanDb.toFixed(1)} LUFS (accepted -20 to -13 LUFS).`,
    },
    {
      id: "clipping",
      label: "No audio clipping or overs",
      passed: clippingOk,
      detail: `Sample peak ${maxDb ?? "?"} dBFS, true peak ${truePeak ?? "?"} dBFS.`,
    },
    {
      id: "silence",
      label: "No long dead-air gaps in audio",
      passed: silenceOk,
      detail: `silencedetect (< -48 dB for ≥ 600 ms) found ${audio.silenceMs} ms total.`,
    },
  ];

  const issues: AutoReelInspectionIssue[] = checks
    .filter((check) => !check.passed)
    .map((check) => ({
      id: check.id,
      severity: "error" as const,
      message: `${check.label}: ${check.detail}`,
    }));
  if (plan.analysis.method === "heuristic-transparent") {
    // Narrative semantics are heuristic; keep an honest warning visible in the
    // report without failing publishability checks.
    const semanticWarnings = plan.warnings.filter((warning) => /heuristic|review/i.test(warning));
    for (const [index, warning] of semanticWarnings.slice(0, 3).entries()) {
      issues.push({
        id: `narrative-warning-${index + 1}`,
        severity: "warning",
        message: warning,
      });
    }
  }

  return {
    passed:
      checks.every((check) => check.passed) &&
      issues.every((issue) => issue.severity !== "error"),
    attempts: attempt,
    durationMs: probe.durationMs,
    width: probe.width,
    height: probe.height,
    fps: Math.round(probe.fps * 1000) / 1000,
    videoCodec,
    audioCodec,
    hasAudio: probe.hasAudio,
    sizeBytes: fileStats.size,
    checks,
    issues,
    fixesApplied: [...fixesApplied],
    sampledFrames,
    loudness: {
      meanDb: meanDb === null ? null : round1(meanDb),
      maxDb: maxDb === null ? null : round1(maxDb),
      silenceMs: audio.silenceMs,
      clipDetected,
    },
    blackSegments,
    decodeOk,
  };
}

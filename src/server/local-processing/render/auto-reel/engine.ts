/**
 * Auto Reel render engine.
 *
 * One raw talking-head clip (plus optional supplied music, supporting media
 * and a brief) becomes a designed 1080×1920 / 30 FPS Reel:
 *
 *   1. Probe + local Whisper transcript (unless a transcript is supplied).
 *   2. Shared deterministic planner → scenes, shots, typography cues & beat map.
 *   3. Base video pass: speech-aligned speaker master + frozen tails, backdrop
 *      plates, speaker cards, supporting media, graded speaker treatments,
 *      xfade transitions and the fully burned ASS motion-graphics layer.
 *   4. Audio pass: trimmed speech master (source audio), deterministic sound
 *      design cues and optional beat-synced supplied music with sidechain
 *      ducking, limiter, AAC encode and copied H.264 video.
 *   5. Pre-export inspection (decode, streams, black frames, frame luma,
 *      loudness, clipping, silence) with one automatic audio-mix retry.
 *
 * No paid APIs, network models or external render services are involved.
 */

import { createHash } from "node:crypto";
import { copyFile, mkdir, rename, rm, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import type { RenderStreamEvent, RenderStreamErrorCode } from "@/features/rendering/contracts";
import type { Transcript } from "@/features/rendering/contracts";
import type { RenderRecord } from "@/features/studio/types";
import type {
  AutoReelBeatMap,
  AutoReelInspectionReport,
  AutoReelPlan,
  AutoReelShot,
  AutoReelSummary,
  AutoReelSupportingRef,
} from "@/features/auto-reel/contracts";
import { buildAutoReelAss } from "@/features/auto-reel/ass";
import { buildAutoReelPlan, AutoReelPlanError } from "@/features/auto-reel/planner";
import { getDataDir, getTempDir } from "../../paths";
import { isAbortError, runProcess } from "../../run-process";
import { probeMediaWithFfmpeg } from "../probe";
import { ensureRendersDir, getRenderFilePath, getRenderRecord, saveRenderRecord } from "../library";
import { renderBackdropPng, backdropCacheKey } from "./backdrop";
import { synthesizeAutoReelSfx } from "./sfx";
import { analyzeMusicFile, AutoReelMusicError } from "./music";
import { inspectAutoReelOutput } from "./inspect";

export class AutoReelRenderError extends Error {
  readonly code: RenderStreamErrorCode;

  constructor(code: RenderStreamErrorCode, message: string) {
    super(message);
    this.name = "AutoReelRenderError";
    this.code = code;
  }
}

export interface AutoReelSupportingInput {
  assetId: string;
  filePath: string;
  fileName: string;
  kind: "image" | "video";
  sourceStartMs?: number;
}

export interface AutoReelRenderInput {
  inputPath: string;
  source: { fileName: string; sizeBytes: number; mimeType: string };
  sourceDurationMs?: number;
  transcript?: Transcript | null;
  brief?: string;
  musicPath?: string | null;
  musicFileName?: string | null;
  supporting?: readonly AutoReelSupportingInput[];
  ffmpegPath: string;
  fontsDir: string;
  signal: AbortSignal;
  emit: (event: RenderStreamEvent) => void;
  projectName?: string;
  /** Optional proof/export copy location in addition to the render library. */
  destinationPath?: string;
  /** Bypass the content-addressed render cache (used while inspecting). */
  forceRerender?: boolean;
}

export interface AutoReelRenderResult {
  record: RenderRecord;
  plan: AutoReelPlan;
  inspection: AutoReelInspectionReport;
  summary: AutoReelSummary;
  /** Where the caller can read the final MP4 (proof copy when requested). */
  outputPath: string;
  /** Canonical local render library file. */
  libraryPath: string;
}

const ENGINE_VERSION = "auto-reel-engine-v1";

function emitStage(
  emit: (event: RenderStreamEvent) => void,
  stage: Extract<RenderStreamEvent, { type: "stage" }>["stage"],
  message: string,
  progress: number,
): void {
  emit({ type: "stage", stage, message });
  emit({ type: "progress", progress: Math.min(1, Math.max(0, progress)) });
}

function ffsec(ms: number): string {
  return (Math.max(0, ms) / 1000).toFixed(4);
}

function progSec(ms: number): string {
  return (Math.max(0, ms) / 1000).toFixed(3);
}

function slugify(value: string): string {
  const slug = value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40);
  return slug || "auto-reel";
}

function escapeFilterPath(filePath: string): string {
  return filePath
    .replace(/\\/g, "\\\\")
    .replace(/:/g, "\\:")
    .replace(/'/g, "\\'");
}

function ffmpegFailureMessage(stderr: string): string {
  const lines = stderr
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
  const tail = lines.slice(-5).join(" · ");
  return tail ? tail.slice(-1100) : "FFmpeg exited with an unknown error.";
}

function createProgressReader(onTime: (timeSec: number) => void): (chunk: string) => void {
  let buffer = "";
  return (chunk: string) => {
    buffer += chunk;
    let newline = buffer.indexOf("\n");
    while (newline >= 0) {
      const line = buffer.slice(0, newline).trim();
      buffer = buffer.slice(newline + 1);
      const match = /^out_time_(?:us|ms)=(\d+)$/.exec(line);
      if (match) {
        const micros = Number.parseInt(match[1], 10);
        if (Number.isFinite(micros)) onTime(micros / 1_000_000);
      }
      newline = buffer.indexOf("\n");
    }
  };
}

async function runFfmpeg({
  ffmpegPath,
  args,
  durationSec,
  progressRange,
  emit,
  signal,
}: {
  ffmpegPath: string;
  args: string[];
  durationSec: number;
  progressRange: [number, number];
  emit: (event: RenderStreamEvent) => void;
  signal: AbortSignal;
}): Promise<void> {
  let lastProgress = -1;
  const onTime = (timeSec: number) => {
    const fraction = Math.min(1, Math.max(0, timeSec / Math.max(0.1, durationSec)));
    const mapped = progressRange[0] + (progressRange[1] - progressRange[0]) * fraction;
    if (mapped - lastProgress >= 0.008 || mapped >= 0.995) {
      lastProgress = mapped;
      emit({ type: "progress", progress: Math.min(1, Math.max(0, mapped)) });
    }
  };
  let stderr = "";
  const result = await runProcess(
    ffmpegPath,
    ["-hide_banner", "-nostdin", "-y", "-progress", "pipe:1", "-nostats", ...args],
    {
      signal,
      onStdout: createProgressReader(onTime),
      onStderr: (chunk) => {
        stderr = (stderr + chunk).slice(-64 * 1024);
      },
    },
  ).catch((error: unknown) => {
    if (isAbortError(error)) throw new AutoReelRenderError("cancelled", "Render cancelled.");
    throw error;
  });
  if (result.code !== 0) {
    throw new AutoReelRenderError(
      "render-failed",
      `Auto Reel FFmpeg pass failed: ${ffmpegFailureMessage(stderr || result.stderr)}`,
    );
  }
}

const SPEAKER_GRADES: Record<NonNullable<AutoReelShot["speakerGrade"]>, string> = {
  natural:
    "eq=contrast=1.03:brightness=0.002:saturation=1.03:gamma_r=1.015:gamma_g=1.0:gamma_b=0.985," +
    "unsharp=5:5:0.25:5:5:0",
  warm:
    "eq=contrast=1.065:brightness=-0.008:saturation=1.08:gamma_r=1.055:gamma_g=1.012:gamma_b=0.95," +
    "unsharp=5:5:0.3:5:5:0,vignette=PI/5.2",
  duotone:
    "format=gray,eq=contrast=1.12:brightness=-0.02," +
    "lutrgb=r='11+233*val/255':g='12+224*val/255':b='17+195*val/255',vignette=PI/6",
};

function transitionDurationMs(shot: AutoReelShot | undefined): number {
  return Math.max(40, shot?.transitionIn?.durationMs ?? 180);
}

function baseXfadeName(shot: AutoReelShot): string {
  switch (shot.transitionIn?.kind) {
    case "slide-up":
      return "slideup";
    case "shutter":
      return "fade";
    case "flash-cut":
      return "fadewhite";
    case "ink-sweep":
      return "smoothleft";
    case "slab-wipe":
    default:
      return "wipeleft";
  }
}

async function ensureBackdrops(
  plan: AutoReelPlan,
  { emit, signal }: { emit: (event: RenderStreamEvent) => void; signal: AbortSignal },
): Promise<Map<string, string>> {
  const cacheDir = path.join(getDataDir(), "cache", "auto-reel", "backdrops");
  await mkdir(cacheDir, { recursive: true });
  const result = new Map<string, string>();
  const shotsNeeding = plan.shots.filter((shot) => shot.kind !== "speaker-full");
  let done = 0;
  for (const shot of shotsNeeding) {
    if (signal.aborted) throw new AutoReelRenderError("cancelled", "Render cancelled.");
    const key = backdropCacheKey(shot.backdrop, plan.theme, plan.width, plan.height);
    const filePath = path.join(cacheDir, `${key}.png`);
    let cached = false;
    try {
      const info = await stat(filePath);
      cached = info.isFile() && info.size > 1000;
    } catch {
      cached = false;
    }
    if (!cached) {
      const png = renderBackdropPng(shot.backdrop, plan.theme, plan.width, plan.height);
      const temp = `${filePath}.${process.pid}.${Date.now()}.tmp`;
      await writeFile(temp, png);
      await rename(temp, filePath).catch(async () => {
        await copyFile(temp, filePath).catch(() => undefined);
        await rm(temp, { force: true }).catch(() => undefined);
      });
    }
    result.set(shot.id, filePath);
    done += 1;
    emit({
      type: "progress",
      progress: 0.07 + (done / Math.max(1, shotsNeeding.length)) * 0.07,
    });
    if (done === 1 && shotsNeeding.length > 0) {
      // Keep the stage label in front of the slow deterministic plate build.
      emit({
        type: "stage",
        stage: "compositing",
        message: "Rendering deterministic editorial backdrops and speaker cards…",
      });
    }
  }
  return result;
}

async function buildBaseGraph({
  plan,
  assPath,
  backdropFiles,
  supporting,
  emit,
  signal,
}: {
  plan: AutoReelPlan;
  assPath: string;
  backdropFiles: Map<string, string>;
  supporting: readonly AutoReelSupportingInput[];
  emit: (event: RenderStreamEvent) => void;
  signal: AbortSignal;
}): Promise<{ inputArgs: string[]; filterComplex: string }> {
  const { width: W, height: H, fps } = plan;
  const chains: string[] = [];

  // Inputs: 0 = raw source video; then per-shot backdrop plates and optional
  // supporting media inputs.
  const inputArgs: string[] = ["-i", ""]; // path filled by caller via index bookkeeping
  inputArgs.length = 0;
  inputArgs.push("-i", "__RAW_SOURCE__");
  let nextInput = 1;
  const bgInput = new Map<string, number>();
  const supportInput = new Map<string, number>();
  const supportByAssetId = new Map(supporting.map((item) => [item.assetId, item]));
  for (const shot of plan.shots) {
    if (shot.kind !== "speaker-full") {
      const bgFile = backdropFiles.get(shot.id);
      if (!bgFile) {
        throw new AutoReelRenderError(
          "render-failed",
          `Missing backdrop plate for ${shot.id}.`,
        );
      }
      bgInput.set(shot.id, nextInput);
      inputArgs.push("-loop", "1", "-framerate", String(fps), "-i", bgFile);
      nextInput += 1;
    }
    if (shot.kind === "supporting") {
      const ref = shot.supporting;
      const asset = ref ? supportByAssetId.get(ref.assetId) : undefined;
      if (!ref || !asset) {
        throw new AutoReelRenderError(
          "invalid-request",
          `Supporting media "${ref?.fileName ?? shot.id}" was not provided to the renderer.`,
        );
      }
      supportInput.set(shot.id, nextInput);
      if (asset.kind === "image") {
        inputArgs.push("-loop", "1", "-framerate", String(fps), "-i", asset.filePath);
      } else {
        inputArgs.push("-i", asset.filePath);
      }
      nextInput += 1;
    }
  }

  // ---- 1. Continuous speaker master aligned to the speech edit clock ----
  const ranges = plan.speechRanges;
  const srcLabels: string[] = [];
  if (ranges.length === 1) {
    srcLabels.push("[0:v]");
  } else {
    const splitOut = ranges.map((_, index) => `[src${index}]`).join("");
    chains.push(`[0:v]split=${ranges.length}${splitOut}`);
    for (let index = 0; index < ranges.length; index += 1) srcLabels.push(`[src${index}]`);
  }
  let prevFrame = 0;
  const rangeLabels: string[] = [];
  ranges.forEach((range, index) => {
    const targetEndFrame = Math.max(
      prevFrame + 1,
      Math.round((range.outputEndMs * fps) / 1000),
    );
    const frameCount = Math.max(1, targetEndFrame - prevFrame);
    prevFrame = targetEndFrame;
    const label = `[sr${index}]`;
    rangeLabels.push(label);
    chains.push(
      `${srcLabels[index]}trim=start=${ffsec(range.sourceStartMs)}:end=${ffsec(range.sourceEndMs)},` +
        `setpts=PTS-STARTPTS,fps=${fps},` +
        `scale=${W}:${H}:force_original_aspect_ratio=increase:flags=lanczos,crop=${W}:${H},` +
        `setsar=1,format=yuv420p,tpad=stop_mode=clone:stop=8,` +
        `trim=end_frame=${frameCount}${label}`,
    );
  });
  if (ranges.length === 1) {
    // concat of a single input is unnecessary; alias directly.
    chains.push(`${rangeLabels[0]}null[speechV]`);
  } else {
    chains.push(
      `${rangeLabels.join("")}concat=n=${ranges.length}:v=1:a=0[speechV]`,
    );
  }
  const totalFrames = Math.round((plan.durationMs * fps) / 1000);
  const outroFrames = Math.max(0, totalFrames - prevFrame);
  if (outroFrames > 0) {
    chains.push(
      `[speechV]tpad=stop_mode=clone:stop=${outroFrames + 12},trim=end_frame=${totalFrames}[speakerMaster]`,
    );
  } else {
    chains.push(
      `[speechV]trim=end_frame=${totalFrames}[speakerMaster]`,
    );
  }

  // ---- 2. Per-shot visuals ----
  const speakerShots = plan.shots.filter(
    (shot) => shot.kind === "speaker-full" || shot.kind === "speaker-card",
  );
  const speakerInputLabel = new Map<string, string>();
  if (speakerShots.length === 1) {
    speakerInputLabel.set(speakerShots[0].id, "[speakerMaster]");
  } else if (speakerShots.length > 1) {
    const splitLabels = speakerShots.map((_, index) => `[spk${index}]`).join("");
    chains.push(`[speakerMaster]split=${speakerShots.length}${splitLabels}`);
    speakerShots.forEach((shot, index) => {
      speakerInputLabel.set(shot.id, `[spk${index}]`);
    });
  }

  const clipLabels: string[] = [];
  plan.shots.forEach((shot, index) => {
    const isLast = index === plan.shots.length - 1;
    const nextShot = plan.shots[index + 1];
    const nextTransitionMs = isLast ? 0 : transitionDurationMs(nextShot);
    const slackMs = isLast ? 0 : 250;
    const lengthMs = Math.max(120, shot.endMs - shot.startMs);
    const clipLengthMs = isLast ? lengthMs : lengthMs + nextTransitionMs + slackMs;
    const clipFrames = Math.max(1, Math.round((clipLengthMs * fps) / 1000));
    const bgFrames = clipFrames + 12;
    const outLabel = `[shot${index}]`;
    clipLabels.push(outLabel);
    const grade = SPEAKER_GRADES[shot.speakerGrade ?? "natural"];
    const tailFrames =
      Math.max(12, Math.ceil((Math.max(320, nextTransitionMs + slackMs + 260) * fps) / 1000) + 4);

    if (shot.kind === "speaker-full") {
      const src = speakerInputLabel.get(shot.id);
      if (!src) throw new AutoReelRenderError("render-failed", `Missing speaker input for ${shot.id}.`);
      chains.push(
        `${src}trim=start=${ffsec(shot.startMs)}:end=${ffsec(shot.endMs)},setpts=PTS-STARTPTS,fps=${fps},` +
          `${grade},format=yuv420p,tpad=stop_mode=clone:stop=${tailFrames},` +
          `trim=end_frame=${clipFrames},setsar=1,settb=AVTB${outLabel}`,
      );
      return;
    }

    const bgIndex = bgInput.get(shot.id);
    if (bgIndex === undefined) {
      throw new AutoReelRenderError("render-failed", `Missing backdrop input for ${shot.id}.`);
    }

    if (shot.kind === "speaker-card") {
      const src = speakerInputLabel.get(shot.id);
      const rect = shot.speakerRect ?? { x: 554, y: 626, w: 450, h: 800 };
      if (!src) throw new AutoReelRenderError("render-failed", `Missing speaker input for ${shot.id}.`);
      chains.push(
        `[${bgIndex}:v]trim=end_frame=${bgFrames},setpts=PTS-STARTPTS,` +
          `scale=${W}:${H}:flags=lanczos,format=yuv420p,setsar=1[bg${index}]`,
      );
      chains.push(
        `${src}trim=start=${ffsec(shot.startMs)}:end=${ffsec(shot.endMs)},setpts=PTS-STARTPTS,fps=${fps},` +
          `${grade},scale=${rect.w}:${rect.h}:force_original_aspect_ratio=increase:flags=lanczos,crop=${rect.w}:${rect.h},` +
          `setsar=1,format=yuv420p,tpad=stop_mode=clone:stop=${tailFrames},` +
          `trim=end_frame=${clipFrames}[card${index}]`,
      );
      chains.push(
        `[bg${index}][card${index}]overlay=x=${rect.x}:y=${rect.y}:format=yuv420:eof_action=repeat,` +
          `trim=end_frame=${clipFrames},setpts=PTS-STARTPTS,fps=${fps},format=yuv420p,setsar=1,settb=AVTB${outLabel}`,
      );
      return;
    }

    if (shot.kind === "supporting") {
      const supIndex = supportInput.get(shot.id);
      const rect = shot.visual.layout === "supporting-card" ? shot.visual.cardRect : { x: 72, y: 430, w: 936, h: 930 };
      if (supIndex === undefined) {
        throw new AutoReelRenderError("render-failed", `Missing supporting input for ${shot.id}.`);
      }
      const asset = shot.supporting
        ? supportByAssetId.get(shot.supporting.assetId)
        : undefined;
      chains.push(
        `[${bgIndex}:v]trim=end_frame=${bgFrames},setpts=PTS-STARTPTS,` +
          `scale=${W}:${H}:flags=lanczos,format=yuv420p,setsar=1[bg${index}]`,
      );
      // Show the whole supporting frame inside the card, using a blurred
      // copy of the same frame as a full-bleed matte so portraits are not
      // cropped through the speaker's face.
      const matteFilters =
        `scale=${rect.w}:${rect.h}:force_original_aspect_ratio=increase:force_divisible_by=2:flags=bicubic,` +
        `crop=${rect.w}:${rect.h},gblur=sigma=28,eq=brightness=-0.10:saturation=0.82`;
      const fitFilter =
        `scale=${rect.w}:${rect.h}:force_original_aspect_ratio=decrease:force_divisible_by=2:flags=lanczos`;
      if (asset?.kind === "video") {
        const sourceStart = asset.sourceStartMs ?? shot.supporting?.sourceStartMs ?? 0;
        const sourceEnd = sourceStart + lengthMs + 160;
        chains.push(
          `[${supIndex}:v]trim=start=${progSec(sourceStart)}:end=${progSec(sourceEnd)},setpts=PTS-STARTPTS,` +
            `fps=${fps},tpad=stop_mode=clone:stop=${tailFrames},split=2[suppBg${index}][suppFg${index}]`,
        );
        chains.push(`[suppBg${index}]${matteFilters}[matte${index}]`);
        chains.push(`[suppFg${index}]${fitFilter}[suppFit${index}]`);
        chains.push(
          `[matte${index}][suppFit${index}]overlay=x=(W-w)/2:y=(H-h)/2:format=auto,` +
            `format=yuv420p,trim=end_frame=${clipFrames}[supp${index}]`,
        );
      } else {
        chains.push(
          `[${supIndex}:v]trim=end_frame=${clipFrames},setpts=PTS-STARTPTS,` +
            `split=2[suppBg${index}][suppFg${index}]`,
        );
        chains.push(`[suppBg${index}]${matteFilters}[matte${index}]`);
        chains.push(`[suppFg${index}]${fitFilter}[suppFit${index}]`);
        chains.push(
          `[matte${index}][suppFit${index}]overlay=x=(W-w)/2:y=(H-h)/2:format=auto,` +
            `format=yuv420p[supp${index}]`,
        );
      }
      chains.push(
        `[bg${index}][supp${index}]overlay=x=${rect.x}:y=${rect.y}:format=yuv420:eof_action=repeat,` +
          `trim=end_frame=${clipFrames},setpts=PTS-STARTPTS,fps=${fps},format=yuv420p,setsar=1,settb=AVTB${outLabel}`,
      );
      return;
    }

    // Full-frame graphic backdrops (chart / stat) — intentional static plate,
    // all movement and meaning is drawn in the ASS motion-graphics layer.
    chains.push(
      `[${bgIndex}:v]trim=end_frame=${bgFrames},setpts=PTS-STARTPTS,` +
        `scale=${W}:${H}:flags=lanczos,format=yuv420p,setsar=1,` +
        `trim=end_frame=${clipFrames},setpts=PTS-STARTPTS,fps=${fps},settb=AVTB${outLabel}`,
    );
  });

  // ---- 3. Planned xfade chain ----
  let current = clipLabels[0];
  for (let index = 1; index < plan.shots.length; index += 1) {
    const shot = plan.shots[index];
    const transition = shot.transitionIn;
    const durationMs = Math.max(40, transition?.durationMs ?? 180);
    const offsetSec = progSec(shot.startMs);
    const nextLabel = `[vx${index}]`;
    chains.push(
      `${current}${clipLabels[index]}xfade=transition=${baseXfadeName(shot)}:duration=${progSec(durationMs)}:offset=${offsetSec}${nextLabel}`,
    );
    current = nextLabel;
  }

  // ---- 4. Trim to exact plan duration and burn ASS motion graphics ----
  const escapedAss = escapeFilterPath(assPath);
  // fontsDir is passed by the caller and substituted for the placeholder.
  chains.push(
    `${current}trim=end_frame=${totalFrames},setpts=PTS-STARTPTS,` +
      `ass=filename='${escapedAss}':fontsdir='__FONTS_DIR__',setsar=1,format=yuv420p[vout]`,
  );

  void emit;
  void signal;
  return { inputArgs, filterComplex: chains.join(";") };
}

function buildAudioGraph({
  plan,
  hasSourceAudio,
  hasMusic,
  sfxGain,
  musicGain,
  mixGainDb,
  limiterLimit,
}: {
  plan: AutoReelPlan;
  hasSourceAudio: boolean;
  hasMusic: boolean;
  sfxGain: number;
  musicGain: number;
  mixGainDb: number;
  limiterLimit: number;
}): string {
  const chains: string[] = [];
  const durationSec = progSec(plan.durationMs);
  const audioPrep =
    "aresample=48000,aformat=sample_fmts=fltp:sample_rates=48000:channel_layouts=stereo";

  if (hasSourceAudio) {
    const labels: string[] = [];
    plan.speechRanges.forEach((range, index) => {
      const label = `[va${index}]`;
      labels.push(label);
      chains.push(
        `[1:a]atrim=start=${ffsec(range.sourceStartMs)}:end=${ffsec(range.sourceEndMs)},` +
          `asetpts=PTS-STARTPTS,${audioPrep}${label}`,
      );
    });
    if (labels.length === 1) {
      chains.push(`${labels[0]}loudnorm=I=-16:TP=-1.5:LRA=11,${audioPrep}[voiceNorm]`);
    } else {
      chains.push(
        `${labels.join("")}concat=n=${labels.length}:v=0:a=1,loudnorm=I=-16:TP=-1.5:LRA=11,${audioPrep}[voiceNorm]`,
      );
    }
  } else {
    chains.push(
      `anullsrc=r=48000:cl=stereo,atrim=0:${durationSec},aformat=sample_fmts=fltp:sample_rates=48000:channel_layouts=stereo[voiceNorm]`,
    );
  }

  chains.push(
    `[voiceNorm]apad,atrim=0:${durationSec},${audioPrep}[voiceFull]`,
  );
  if (hasMusic) {
    chains.push("[voiceFull]asplit=2[voice][voiceSC]");
  } else {
    chains.push("[voiceFull]anull[voice]");
  }

  chains.push(
    `[2:a]atrim=0:${durationSec},asetpts=PTS-STARTPTS,${audioPrep},volume=${sfxGain.toFixed(3)}[sfx]`,
  );

  const mixInputs = ["[voice]", "[sfx]"];
  if (hasMusic) {
    const fadeOutStart = Math.max(0, plan.durationMs / 1000 - 0.55).toFixed(3);
    chains.push(
      `[3:a]atrim=0:${durationSec},asetpts=PTS-STARTPTS,${audioPrep}[musicRaw]`,
    );
    chains.push(
      `[musicRaw][voiceSC]sidechaincompress=threshold=0.055:ratio=6:attack=15:release=320:makeup=1,` +
        `volume=${musicGain.toFixed(3)},afade=t=in:st=0:d=0.12,afade=t=out:st=${fadeOutStart}:d=0.55[music]`,
    );
    mixInputs.push("[music]");
  }

  const mixGain = Math.pow(10, mixGainDb / 20);
  chains.push(
    `${mixInputs.join("")}amix=inputs=${mixInputs.length}:duration=longest:dropout_transition=0:normalize=0,` +
      `volume=${mixGain.toFixed(4)},alimiter=limit=${limiterLimit.toFixed(2)}:level=0,` +
      `atrim=0:${durationSec},${audioPrep}[aout]`,
  );
  return chains.join(";");
}

interface MixAdjustments {
  sfxGain: number;
  musicGain: number;
  mixGainDb: number;
  limiterLimit: number;
}

async function renderAudioPass({
  ffmpegPath,
  baseVideoPath,
  inputPath,
  sfxPath,
  musicPath,
  musicDurationMs,
  finalPath,
  plan,
  hasSourceAudio,
  adjustments,
  emit,
  signal,
}: {
  ffmpegPath: string;
  baseVideoPath: string;
  inputPath: string;
  sfxPath: string;
  musicPath?: string | null;
  musicDurationMs?: number | null;
  finalPath: string;
  plan: AutoReelPlan;
  hasSourceAudio: boolean;
  adjustments: MixAdjustments;
  emit: (event: RenderStreamEvent) => void;
  signal: AbortSignal;
}): Promise<void> {
  const hasMusic = Boolean(plan.music.supplied && musicPath);
  const filterComplex = buildAudioGraph({
    plan,
    hasSourceAudio,
    hasMusic,
    sfxGain: adjustments.sfxGain,
    musicGain: adjustments.musicGain,
    mixGainDb: adjustments.mixGainDb,
    limiterLimit: adjustments.limiterLimit,
  });
  const args: string[] = ["-i", baseVideoPath, "-i", inputPath, "-i", sfxPath];
  if (hasMusic && musicPath) {
    const needsLoop = (musicDurationMs ?? 0) > 0 && (musicDurationMs ?? 0) < plan.durationMs + 800;
    if (needsLoop) args.push("-stream_loop", "-1");
    args.push("-i", musicPath);
  }
  args.push(
    "-filter_complex",
    filterComplex,
    "-map",
    "0:v:0",
    "-map",
    "[aout]",
    "-c:v",
    "copy",
    "-c:a",
    "aac",
    "-b:a",
    "192k",
    "-ar",
    "48000",
    "-ac",
    "2",
    "-movflags",
    "+faststart",
    "-t",
    progSec(plan.durationMs),
    "-metadata",
    `title=Auto Reel — ${plan.sourceName}`,
    finalPath,
  );
  await runFfmpeg({
    ffmpegPath,
    args,
    durationSec: plan.durationMs / 1000,
    progressRange: [0.74, 0.9],
    emit,
    signal,
  });
}

function buildSummary(
  plan: AutoReelPlan,
  inspection: AutoReelInspectionReport,
): AutoReelSummary {
  const selectedActs: AutoReelSummary["narrative"]["selected"] = [];
  const seen = new Set<string>();
  for (const sentence of plan.analysis.sentences) {
    if (!sentence.selected || seen.has(sentence.bestAct)) continue;
    seen.add(sentence.bestAct);
    selectedActs.push(sentence.bestAct);
  }
  const order: AutoReelSummary["narrative"]["selected"] = ["hook", "identity", "growth", "proof", "payoff"];
  selectedActs.sort((a, b) => order.indexOf(a) - order.indexOf(b));
  return {
    engine: "auto-reel",
    soundMode: plan.soundMode,
    themeId: plan.theme.id,
    sceneCount: plan.scenes.length,
    shotCount: plan.shots.length,
    musicSupplied: plan.music.supplied,
    bpm: plan.music.analysis.bpm,
    musicSync:
      plan.music.supplied &&
      (plan.shots.some((shot) => shot.beatSnapped) ||
        plan.beatSyncNotes.some((note) => /snapped/i.test(note))),
    inspection,
    narrative: {
      selected: selectedActs,
      method: plan.analysis.method,
      notes: plan.analysis.notes.slice(0, 8),
    },
    cues: plan.cues.length,
  };
}

export async function runAutoReelRender(input: AutoReelRenderInput): Promise<AutoReelRenderResult> {
  const {
    inputPath,
    source,
    transcript: suppliedTranscript,
    brief,
    musicPath,
    musicFileName,
    supporting = [],
    ffmpegPath,
    fontsDir,
    signal,
    emit,
  } = input;
  const projectName = (input.projectName ?? "Auto Reel").trim().slice(0, 64) || "Auto Reel";

  emitStage(emit, "preparing", "Reading the raw talking-head footage locally…", 0.01);
  let sourceProbe;
  try {
    sourceProbe = await probeMediaWithFfmpeg({
      ffmpegPath,
      inputPath,
      signal,
      kind: "video",
    });
  } catch (error) {
    if (isAbortError(error)) throw new AutoReelRenderError("cancelled", "Render cancelled.");
    throw new AutoReelRenderError(
      "unsupported-source",
      error instanceof Error ? error.message : "Could not read the source video.",
    );
  }
  if (!sourceProbe.hasAudio) {
    throw new AutoReelRenderError(
      "unsupported-source",
      "Auto Reel needs speech audio in the source clip, but this video has no audio track.",
    );
  }
  emit({ type: "progress", progress: 0.035 });

  // Transcript: use attached transcript or run the same local Whisper pipeline
  // as Studio/MCP. No remote service.
  let transcript = suppliedTranscript ?? null;
  if (!transcript) {
    emit({
      type: "stage",
      stage: "preparing",
      message: "Transcribing speech locally with the bundled Whisper model…",
    });
    try {
      const { transcribeLocalFile } = await import("@/server/local-processing/transcribe");
      transcript = await transcribeLocalFile({
        inputPath,
        signal,
        onProgress: (progress) => {
          emit({ type: "progress", progress: 0.04 + Math.min(1, Math.max(0, progress)) * 0.1 });
        },
      });
    } catch (error) {
      if (isAbortError(error)) throw new AutoReelRenderError("cancelled", "Render cancelled.");
      throw new AutoReelRenderError(
        "render-failed",
        `Local transcription failed before Auto Reel planning: ${
          error instanceof Error ? error.message : "unknown transcription error"
        }`,
      );
    }
  }
  emit({ type: "progress", progress: 0.15 });

  // Supplied music: analyse real beats locally with FFmpeg PCM + shared FFT.
  let beatMap: AutoReelBeatMap | null = null;
  let musicDurationMs: number | null = null;
  if (musicPath) {
    emitStage(
      emit,
      "preparing",
      "Analysing the supplied music locally for real beats and rhythmic events…",
      0.16,
    );
    try {
      const musicProbe = await probeMediaWithFfmpeg({
        ffmpegPath,
        inputPath: musicPath,
        signal,
        kind: "audio",
      });
      musicDurationMs = musicProbe.durationMs;
      const musicWorkDir = path.join(
        getTempDir(),
        `auto-reel-music-${Date.now().toString(36)}`,
      );
      await mkdir(musicWorkDir, { recursive: true });
      try {
        beatMap = await analyzeMusicFile({
          ffmpegPath,
          musicPath,
          workDir: musicWorkDir,
          signal,
        });
      } finally {
        await rm(musicWorkDir, { recursive: true, force: true }).catch(() => undefined);
      }
    } catch (error) {
      if (isAbortError(error)) throw new AutoReelRenderError("cancelled", "Render cancelled.");
      throw new AutoReelRenderError(
        "invalid-request",
        error instanceof AutoReelMusicError
          ? error.message
          : error instanceof Error
            ? error.message
            : "The supplied music file could not be analysed.",
      );
    }
  }

  // Supporting inputs become planner references (image/video only).
  const supportingRefs: AutoReelSupportingRef[] = supporting
    .filter((item) => item.kind === "image" || item.kind === "video")
    .map((item) => ({
      assetId: item.assetId,
      fileName: item.fileName,
      kind: item.kind,
      ...(item.sourceStartMs !== undefined ? { sourceStartMs: item.sourceStartMs } : {}),
    }));

  emitStage(emit, "planning", "Storyboarding hook, identity, growth, proof and payoff…", 0.18);
  let plan: AutoReelPlan;
  try {
    plan = buildAutoReelPlan({
      transcript,
      sourceName: source.fileName,
      sourceDurationMs: input.sourceDurationMs ?? sourceProbe.durationMs,
      brief: brief ?? "",
      beatMap,
      musicFileName: musicFileName ?? undefined,
      supportingAssets: supportingRefs,
    });
  } catch (error) {
    if (error instanceof AutoReelPlanError) {
      throw new AutoReelRenderError("invalid-request", error.message);
    }
    throw error;
  }

  // Content-addressed cache key including source/music/supporting metadata.
  const specHash = createHash("sha256")
    .update(
      JSON.stringify({
        engine: ENGINE_VERSION,
        sourceName: source.fileName,
        sourceSize: source.sizeBytes,
        plan,
        supporting: supporting.map((item) => ({ id: item.assetId, name: item.fileName })),
      }),
    )
    .digest("hex")
    .slice(0, 32);
  const cacheId = `r-${specHash}`;
  const libraryPath = getRenderFilePath(cacheId);

  if (!input.forceRerender) {
    const cached = await getRenderRecord(cacheId);
    if (cached?.autoReel) {
      try {
        const cachedStat = await stat(libraryPath);
        if (cachedStat.isFile() && cachedStat.size > 0) {
          if (input.destinationPath && path.resolve(input.destinationPath) !== path.resolve(libraryPath)) {
            await mkdir(path.dirname(input.destinationPath), { recursive: true });
            await copyFile(libraryPath, input.destinationPath);
          }
          emit({ type: "progress", progress: 1 });
          emit({ type: "complete", render: cached });
          return {
            record: cached,
            plan,
            inspection: cached.autoReel.inspection,
            summary: cached.autoReel,
            outputPath: input.destinationPath ?? libraryPath,
            libraryPath,
          };
        }
      } catch {
        // Re-render below when the cached media file is missing.
      }
    }
  }

  const tempRoot = path.join(getTempDir(), `auto-reel-${specHash.slice(0, 10)}-${Date.now().toString(36)}`);
  await mkdir(tempRoot, { recursive: true });
  let finalPath = path.join(tempRoot, "final.mp4");
  try {
    emitStage(
      emit,
      "compositing",
      "Building editorial backdrops, speaker cards and typography layers…",
      0.2,
    );
    const backdropFiles = await ensureBackdrops(plan, { emit, signal });
    const assPath = path.join(tempRoot, "overlay.ass");
    await writeFile(assPath, buildAutoReelAss(plan), "utf8");

    const { inputArgs, filterComplex } = await buildBaseGraph({
      plan,
      assPath,
      backdropFiles,
      supporting,
      emit,
      signal,
    });
    // Replace placeholder paths with the actual source and fonts directory.
    const resolvedInputArgs = inputArgs.map((arg) => (arg === "__RAW_SOURCE__" ? inputPath : arg));
    const resolvedFilter = filterComplex.replace(/__FONTS_DIR__/g, escapeFilterPath(fontsDir));

    emitStage(
      emit,
      "cutting",
      `Assembling ${plan.shots.length} shots with speech-locked cuts and transitions…`,
      0.24,
    );
    const basePath = path.join(tempRoot, "base.mp4");
    const baseArgs = [
      ...resolvedInputArgs,
      "-filter_complex",
      resolvedFilter,
      "-map",
      "[vout]",
      "-an",
      "-c:v",
      "libx264",
      "-preset",
      "veryfast",
      "-crf",
      "19",
      "-pix_fmt",
      "yuv420p",
      "-profile:v",
      "high",
      "-r",
      String(plan.fps),
      "-g",
      "60",
      "-movflags",
      "+faststart",
      "-t",
      progSec(plan.durationMs),
      "-metadata",
      `title=Auto Reel — ${source.fileName}`,
      basePath,
    ];
    await runFfmpeg({
      ffmpegPath,
      args: baseArgs,
      durationSec: plan.durationMs / 1000,
      progressRange: [0.28, 0.66],
      emit,
      signal,
    });

    emitStage(
      emit,
      "mixing",
      plan.soundMode === "music+sfx"
        ? "Mixing speech master, ducked music bed and beat-cued sound design…"
        : "Mixing speech master with intentional sound-design cues (no music supplied)…",
      0.68,
    );
    const sfxPath = path.join(tempRoot, "sfx.wav");
    const sfx = await synthesizeAutoReelSfx({ plan, outPath: sfxPath });
    void sfx;

    const adjustments: MixAdjustments = {
      sfxGain: 0.9,
      musicGain: plan.music.volume > 0 ? plan.music.volume : 0.22,
      mixGainDb: 0,
      limiterLimit: 0.94,
    };
    const fixesApplied: string[] = [];
    await renderAudioPass({
      ffmpegPath,
      baseVideoPath: basePath,
      inputPath,
      sfxPath,
      musicPath,
      musicDurationMs,
      finalPath,
      plan,
      hasSourceAudio: sourceProbe.hasAudio,
      adjustments,
      emit,
      signal,
    });

    emitStage(
      emit,
      "finalizing",
      "Inspecting the rendered MP4 before saving it to the render library…",
      0.91,
    );
    let inspection = await inspectAutoReelOutput({
      ffmpegPath,
      filePath: finalPath,
      plan,
      tempDir: path.join(tempRoot, "inspect-1"),
      attempt: 1,
      fixesApplied,
      signal,
    });

    if (!inspection.passed) {
      const failedIds = new Set(
        inspection.checks.filter((check) => !check.passed).map((check) => check.id),
      );
      const audioFixable =
        failedIds.size > 0 &&
        [...failedIds].every((id) => id === "loudness" || id === "clipping" || id === "silence");
      if (audioFixable) {
        const originalFixes: string[] = [];
        if (failedIds.has("clipping")) {
          adjustments.mixGainDb -= 2;
          adjustments.limiterLimit = 0.88;
          originalFixes.push("lowered the final audio mix by 2 dB and tightened the limiter");
        }
        if (
          failedIds.has("loudness") &&
          (inspection.loudness.meanDb ?? -16) < -20 &&
          !failedIds.has("clipping")
        ) {
          adjustments.mixGainDb += 2;
          originalFixes.push("raised the final audio mix by 2 dB to reach speech-first loudness");
        }
        if (failedIds.has("loudness") && (inspection.loudness.meanDb ?? -16) > -13) {
          adjustments.mixGainDb -= 2;
          originalFixes.push("lowered the final audio mix by 2 dB to avoid over-loud delivery");
        }
        if (failedIds.has("silence")) {
          adjustments.sfxGain = Math.min(1.8, adjustments.sfxGain * 1.35);
          originalFixes.push("raised the sound-design cue bed to remove dead-air gaps");
        }
        if (originalFixes.length > 0) {
          const failedLabels = inspection.checks
            .filter((check) => !check.passed)
            .map((check) => check.id)
            .join(", ");
          fixesApplied.push(
            `Attempt 2 auto-fix after inspection flagged [${failedLabels}]: ${originalFixes.join("; ")}.`,
          );
          emit({
            type: "stage",
            stage: "mixing",
            message: "Inspection flagged an audio issue; re-running the audio mix and re-checking…",
          });
          const retryFinal = path.join(tempRoot, "final-retry.mp4");
          await renderAudioPass({
            ffmpegPath,
            baseVideoPath: basePath,
            inputPath,
            sfxPath,
            musicPath,
            musicDurationMs,
            finalPath: retryFinal,
            plan,
            hasSourceAudio: sourceProbe.hasAudio,
            adjustments,
            emit: (event) => {
              if (event.type === "progress") {
                emit({
                  type: "progress",
                  progress: 0.9 + Math.min(1, Math.max(0, event.progress)) * 0.05,
                });
              } else {
                emit(event);
              }
            },
            signal,
          });
          finalPath = retryFinal;
          inspection = await inspectAutoReelOutput({
            ffmpegPath,
            filePath: finalPath,
            plan,
            tempDir: path.join(tempRoot, "inspect-2"),
            attempt: 2,
            fixesApplied,
            signal,
          });
        }
      }
    }

    if (!inspection.passed) {
      const failures = inspection.checks
        .filter((check) => !check.passed)
        .map((check) => `${check.id}: ${check.detail}`)
        .join(" | ");
      throw new AutoReelRenderError(
        "render-failed",
        `Auto Reel inspection failed after ${inspection.attempts} attempt(s): ${failures}`,
      );
    }

    const summary = buildSummary(plan, inspection);
    await ensureRendersDir();
    try {
      await copyFile(finalPath, libraryPath);
    } catch {
      await copyFile(finalPath, libraryPath);
    }
    const libraryStat = await stat(libraryPath);
    const record: RenderRecord = {
      id: cacheId,
      fileName: `${slugify(projectName)}-auto-reel.mp4`,
      url: `/api/renders/${cacheId}/file`,
      styleId: "billboard",
      styleName: "Auto Reel",
      createdAt: new Date().toISOString(),
      durationMs: plan.durationMs,
      sourceDurationMs: sourceProbe.durationMs,
      width: plan.width,
      height: plan.height,
      fps: plan.fps,
      sizeBytes: libraryStat.size,
      specHash,
      sourceName: source.fileName,
      projectName,
      autoReel: summary,
    };
    await saveRenderRecord(record);

    let outputPath = libraryPath;
    if (input.destinationPath && path.resolve(input.destinationPath) !== path.resolve(libraryPath)) {
      await mkdir(path.dirname(input.destinationPath), { recursive: true });
      await copyFile(libraryPath, input.destinationPath);
      outputPath = input.destinationPath;
    }

    emit({ type: "progress", progress: 1 });
    emit({ type: "complete", render: record });
    return { record, plan, inspection, summary, outputPath, libraryPath };
  } catch (error) {
    if (error instanceof AutoReelRenderError) throw error;
    if (isAbortError(error)) throw new AutoReelRenderError("cancelled", "Render cancelled.");
    throw new AutoReelRenderError(
      "render-failed",
      error instanceof Error ? error.message : "The Auto Reel render failed.",
    );
  } finally {
    await rm(tempRoot, { recursive: true, force: true }).catch(() => undefined);
    if (musicPath && beatMap) {
      // Music PCM temp files are removed inside analyzeMusicFile; the empty
      // work directory is left to the system temp cleaner.
    }
  }
}

/**
 * Local FFmpeg render engine.
 *
 * Single-pass pipeline:
 *   uploaded clip → probe → deterministic plan + dead-air cut map
 *     → ASS overlay (typography + motion graphics) + procedural sound score
 *     → one FFmpeg graph: trims/concat + framing + grade + camera + ASS + speech/bed mix
 *     → H.264/AAC MP4 saved into `.zetta/renders` with metadata
 */

import { copyFile, mkdir, rename, rm, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import type { MediaKind } from "@/features/editing/contracts";
import type {
  RenderStreamErrorCode,
  RenderStreamEvent,
} from "@/features/rendering/contracts";
import { buildAssOverlay } from "@/features/rendering/ass";
import type { RenderRecord, StyleId } from "@/features/studio/types";
import { getTempDir } from "../paths";
import { runProcess, isAbortError } from "../run-process";
import { probeMediaWithFfmpeg } from "./probe";
import { coerceRenderProject, compileRenderPlan, type RenderSourceInfo } from "./plan";
import {
  compileCompositionPlan,
  CompositionPlanError,
  type CompositionMediaInput,
  type CompositionPlan,
} from "./composition";
import {
  ensureRendersDir,
  getRenderFilePath,
  getRenderRecord,
  saveRenderRecord,
} from "./library";
import { synthesizeSoundBed } from "./sound";

export class RenderEngineError extends Error {
  readonly code: RenderStreamErrorCode;

  constructor(code: RenderStreamErrorCode, message: string) {
    super(message);
    this.name = "RenderEngineError";
    this.code = code;
  }
}

interface RenderLocalVideoInput {
  project: unknown;
  inputPath: string;
  source: RenderSourceInfo;
  ffmpegPath: string;
  fontsDir: string;
  signal: AbortSignal;
  emit: (event: RenderStreamEvent) => void;
}

const CAMERA: Record<StyleId, { amp: number; fx: number; fy: number; scale: number }> = {
  billboard: { amp: 0.42, fx: 0.55, fy: 0.42, scale: 1.06 },
  eclipse: { amp: 0.75, fx: 1.3, fy: 0.85, scale: 1.075 },
  layercut: { amp: 0.32, fx: 0.5, fy: 0.4, scale: 1.055 },
  afterglow: { amp: 0.22, fx: 0.32, fy: 0.24, scale: 1.05 },
  gridlock: { amp: 0.08, fx: 0.8, fy: 0.6, scale: 1.03 },
  documentary: { amp: 0.18, fx: 0.24, fy: 0.18, scale: 1.05 },
  newsprint: { amp: 0.06, fx: 0.5, fy: 0.4, scale: 1.03 },
  sketchbook: { amp: 0.16, fx: 0.35, fy: 0.3, scale: 1.045 },
  cinematic: { amp: 0.28, fx: 0.22, fy: 0.16, scale: 1.065 },
  retro: { amp: 0.5, fx: 1.1, fy: 0.8, scale: 1.07 },
  explainer: { amp: 0.1, fx: 0.4, fy: 0.3, scale: 1.035 },
  minimal: { amp: 0.04, fx: 0.2, fy: 0.18, scale: 1.02 },
};

const GRADE: Record<StyleId, string> = {
  billboard:
    "eq=contrast=1.06:brightness=-0.012:saturation=1.12:gamma_r=1.05:gamma_g=1.01:gamma_b=0.96," +
    "unsharp=5:5:0.35:5:5:0,noise=alls=3:allf=t,vignette=PI/4.7",
  eclipse:
    "eq=contrast=1.1:brightness=-0.02:saturation=1.05:gamma_r=0.95:gamma_g=0.98:gamma_b=1.1," +
    "noise=alls=3:allf=t,vignette=PI/4.2",
  layercut:
    "eq=contrast=1.04:brightness=0:saturation=1.02:gamma_r=1.02:gamma_g=1.0:gamma_b=0.98," +
    "unsharp=5:5:0.45:5:5:0,vignette=PI/5.2",
  afterglow:
    "eq=contrast=1.04:brightness=0.006:saturation=0.93:gamma_r=1.08:gamma_g=1.02:gamma_b=0.93," +
    "noise=alls=7:allf=t,vignette=PI/4.8",
  gridlock:
    "eq=contrast=1.12:brightness=0.02:saturation=0.72:gamma_r=1.04:gamma_g=1.02:gamma_b=0.98," +
    "unsharp=5:5:0.5:5:5:0,noise=alls=3:allf=t",
  documentary:
    "eq=contrast=1.06:brightness=-0.015:saturation=0.72:gamma_r=1.03:gamma_g=1.0:gamma_b=0.94," +
    "noise=alls=8:allf=t,vignette=PI/4.4",
  newsprint:
    "eq=contrast=1.18:brightness=0.015:saturation=0.68:gamma_r=1.02:gamma_g=1.0:gamma_b=0.96," +
    "unsharp=5:5:0.5:5:5:0,noise=alls=4:allf=t",
  sketchbook:
    "eq=contrast=1.02:brightness=0.025:saturation=0.9:gamma_r=1.04:gamma_g=1.01:gamma_b=0.94," +
    "noise=alls=4:allf=t,vignette=PI/5.5",
  cinematic:
    "eq=contrast=1.12:brightness=-0.01:saturation=0.92:gamma_r=0.92:gamma_g=1.0:gamma_b=1.08," +
    "noise=alls=5:allf=t,vignette=PI/4.0",
  retro:
    "eq=contrast=1.12:brightness=-0.01:saturation=1.22:gamma_r=1.08:gamma_g=0.92:gamma_b=1.08," +
    "noise=alls=12:allf=t,vignette=PI/4.6",
  explainer:
    "eq=contrast=1.03:brightness=0.02:saturation=1.04:gamma_r=0.98:gamma_g=1.0:gamma_b=1.03," +
    "unsharp=5:5:0.3:5:5:0",
  minimal:
    "eq=contrast=1.02:brightness=0.01:saturation=0.82:gamma_r=1.02:gamma_g=1.01:gamma_b=0.99," +
    "noise=alls=2:allf=t",
};

function roundEven(value: number): number {
  return Math.max(2, Math.round(value / 2) * 2);
}

function escapeFilterPath(filePath: string): string {
  return filePath
    .replace(/\\/g, "\\\\")
    .replace(/:/g, "\\:")
    .replace(/'/g, "\\'");
}

function slugify(value: string): string {
  const slug = value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 42);
  return slug || "zetta-cut";
}

function seconds(valueMs: number): string {
  return (Math.max(0, valueMs) / 1000).toFixed(3);
}

function ffmpegFailureMessage(stderr: string): string {
  const lines = stderr
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
  const tail = lines.slice(-4).join(" · ");
  return tail ? tail.slice(-900) : "FFmpeg exited with an unknown error.";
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

function emitStage(
  emit: (event: RenderStreamEvent) => void,
  stage: Extract<RenderStreamEvent, { type: "stage" }>["stage"],
  message: string,
  progress: number,
) {
  emit({ type: "stage", stage, message });
  emit({ type: "progress", progress: Math.min(1, Math.max(0, progress)) });
}

function buildFinalGraph({
  plan,
  assPath,
  fontsDir,
  hasSourceAudio,
}: {
  plan: ReturnType<typeof compileRenderPlan>;
  assPath: string;
  fontsDir: string;
  hasSourceAudio: boolean;
}): { filterComplex: string } {
  const { width: W, height: H, fps, styleId } = plan;
  const chains: string[] = [];
  const prep = `scale=${W}:${H}:force_original_aspect_ratio=increase:flags=lanczos,crop=${W}:${H},fps=${fps},setsar=1`;
  const audioPrep =
    "aresample=48000,aformat=sample_fmts=fltp:sample_rates=48000:channel_layouts=stereo";

  const segments = plan.cutPlan.segments;
  const first = segments[0];
  const fullSingle =
    segments.length === 1 &&
    first.sourceStartMs <= 5 &&
    first.sourceEndMs >= plan.sourceDurationMs - 5;

  // 1. Trim/cut segments and concatenate on the source timeline.
  if (fullSingle) {
    chains.push(`[0:v]${prep}[prep]`);
    if (hasSourceAudio) chains.push(`[0:a]${audioPrep}[voicePre]`);
  } else if (segments.length === 1) {
    const start = seconds(first.sourceStartMs);
    const end = seconds(first.sourceEndMs);
    chains.push(
      `[0:v]trim=start=${start}:end=${end},setpts=PTS-STARTPTS,${prep}[prep]`,
    );
    if (hasSourceAudio) {
      chains.push(
        `[0:a]atrim=start=${start}:end=${end},asetpts=PTS-STARTPTS,${audioPrep}[voicePre]`,
      );
    }
  } else {
    const concatInputs: string[] = [];
    segments.forEach((segment, index) => {
      const start = seconds(segment.sourceStartMs);
      const end = seconds(segment.sourceEndMs);
      chains.push(
        `[0:v]trim=start=${start}:end=${end},setpts=PTS-STARTPTS,${prep}[v${index}]`,
      );
      concatInputs.push(`[v${index}]`);
      if (hasSourceAudio) {
        chains.push(
          `[0:a]atrim=start=${start}:end=${end},asetpts=PTS-STARTPTS,${audioPrep}[a${index}]`,
        );
        concatInputs.push(`[a${index}]`);
      }
    });
    chains.push(
      `${concatInputs.join("")}concat=n=${segments.length}:v=1:a=${hasSourceAudio ? 1 : 0}[prep]${hasSourceAudio ? "[voicePre]" : ""}`,
    );
  }

  // 2. Grade + subtle time-driven camera drift.
  chains.push(`[prep]${GRADE[styleId]}[graded]`);
  const camera = CAMERA[styleId];
  const scaledW = roundEven(W * camera.scale);
  const scaledH = roundEven(H * camera.scale);
  const amplitude = camera.amp * plan.intensity;
  const xExpr = `(iw-ow)*(0.5+${amplitude.toFixed(3)}*0.5*sin(t*${camera.fx.toFixed(3)}))`;
  const yExpr = `(ih-oh)*(0.5+${amplitude.toFixed(3)}*0.5*cos(t*${camera.fy.toFixed(3)}))`;
  chains.push(
    `[graded]scale=${scaledW}:${scaledH}:flags=bicubic,crop=${W}:${H}:x='${xExpr}':y='${yExpr}'[moved]`,
  );

  // 3. Burn ASS typography + motion layers.
  const escapedAss = escapeFilterPath(assPath);
  const escapedFonts = escapeFilterPath(fontsDir);
  chains.push(`[moved]ass=filename='${escapedAss}':fontsdir='${escapedFonts}',setsar=1[subbed]`);
  chains.push("[subbed]format=yuv420p[vout]");

  // 4. Mix speech + procedural sound score.
  const durationSec = seconds(plan.outputDurationMs);
  chains.push(
    `[1:a]aresample=48000,aformat=sample_fmts=fltp:sample_rates=48000:channel_layouts=stereo,volume=${(1.15 * plan.intensity).toFixed(2)}[bed]`,
  );
  if (hasSourceAudio) {
    chains.push(
      `[voicePre]loudnorm=I=-16:TP=-1.5:LRA=11,${audioPrep}[voice0]`,
    );
    chains.push("[voice0]asplit=2[voice][voiceSC]");
    chains.push(
      "[bed][voiceSC]sidechaincompress=threshold=0.045:ratio=5:attack=15:release=320:makeup=1[ducked]",
    );
    chains.push(
      `[voice][ducked]amix=inputs=2:duration=longest:dropout_transition=0:normalize=0,alimiter=limit=0.95:level=0,atrim=0:${durationSec}[aout]`,
    );
  } else {
    chains.push(`[bed]atrim=0:${durationSec},alimiter=limit=0.95:level=0[aout]`);
  }

  return { filterComplex: chains.join(";") };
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
    if (mapped - lastProgress >= 0.01 || mapped >= 0.995) {
      lastProgress = mapped;
      emit({ type: "progress", progress: Math.min(1, Math.max(0, mapped)) });
    }
  };

  const result = await runProcess(
    ffmpegPath,
    ["-hide_banner", "-nostdin", "-y", "-progress", "pipe:1", "-nostats", ...args],
    { signal, onStdout: createProgressReader(onTime) },
  ).catch((error: unknown) => {
    if (isAbortError(error)) throw new RenderEngineError("cancelled", "Render cancelled.");
    throw error;
  });

  if (result.code !== 0) {
    throw new RenderEngineError(
      "render-failed",
      `Local render failed: ${ffmpegFailureMessage(result.stderr)}`,
    );
  }
}

async function clearTemp(dir: string): Promise<void> {
  try {
    await rm(dir, { recursive: true, force: true });
  } catch {
    // Best-effort cleanup.
  }
}

export async function runLocalRender({
  project: rawProject,
  inputPath,
  source,
  ffmpegPath,
  fontsDir,
  signal,
  emit,
}: RenderLocalVideoInput): Promise<RenderRecord> {
  emitStage(emit, "preparing", "Reading the clip on this machine…", 0.02);
  const probe = await probeMediaWithFfmpeg({ ffmpegPath, inputPath, signal }).catch(
    (error: unknown) => {
      if (isAbortError(error)) throw new RenderEngineError("cancelled", "Render cancelled.");
      const message =
        error instanceof Error ? error.message : "Could not read this video file.";
      throw new RenderEngineError("unsupported-source", message);
    },
  );
  emit({ type: "progress", progress: 0.06 });

  emitStage(emit, "planning", "Planning cuts, phrases and style layers…", 0.08);
  const project = coerceRenderProject(rawProject);
  const plan = compileRenderPlan({ project, source: { ...source, ...probe } });

  // Content-addressed cache: an identical project + clip returns the real file.
  const cacheId = `r-${plan.specHash}`;
  const cached = await getRenderRecord(cacheId);
  if (cached) {
    try {
      const cachedStat = await stat(getRenderFilePath(cacheId));
      if (cachedStat.isFile() && cachedStat.size > 0) {
        emit({ type: "progress", progress: 1 });
        emit({ type: "complete", render: cached });
        return cached;
      }
    } catch {
      // Render again when the cached media file is missing.
    }
  }

  const tempRoot = path.join(
    getTempDir(),
    `render-${plan.specHash}-${Date.now().toString(36)}`,
  );
  await mkdir(tempRoot, { recursive: true });

  try {
    const cutCount = plan.cutPlan.cutCount;
    emitStage(
      emit,
      "cutting",
      cutCount > 0
        ? `Trimming ${cutCount} dead-air gap${cutCount === 1 ? "" : "s"} on the edit clock…`
        : "Framing the clip and locking the edit clock…",
      0.12,
    );

    // ASS overlay + procedural sound score.
    emitStage(
      emit,
      "compositing",
      `Building ${plan.styleName} typography and motion layers…`,
      0.18,
    );
    const ass = buildAssOverlay({
      styleId: plan.styleId,
      styleName: plan.styleName,
      width: plan.width,
      height: plan.height,
      durationMs: plan.outputDurationMs,
      phrases: plan.phrases,
      palette: plan.palette,
      typography: plan.typography,
      projectName: project.name,
      titles: plan.titles,
      graphics: plan.graphics,
    });
    const assPath = path.join(tempRoot, "overlay.ass");
    await writeFile(assPath, ass, "utf8");

    emitStage(
      emit,
      "mixing",
      "Grading the footage, moving the camera and mixing local sound design…",
      0.24,
    );
    const sound = synthesizeSoundBed({
      styleId: plan.styleId,
      durationMs: plan.outputDurationMs,
      phraseStartsMs: plan.phrases.map((phrase) => phrase.startMs),
    });
    const soundPath = path.join(tempRoot, "sound.wav");
    await writeFile(soundPath, sound);

    const { filterComplex } = buildFinalGraph({
      plan,
      assPath,
      fontsDir,
      hasSourceAudio: probe.hasAudio,
    });

    const finalPath = path.join(tempRoot, "final.mp4");
    const args = [
      "-i",
      inputPath,
      "-i",
      soundPath,
      "-filter_complex",
      filterComplex,
      "-map",
      "[vout]",
      "-map",
      "[aout]",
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
      seconds(plan.outputDurationMs),
      "-metadata",
      `title=${project.name}`,
      finalPath,
    ];

    await runFfmpeg({
      ffmpegPath,
      args,
      durationSec: plan.outputDurationMs / 1000,
      progressRange: [0.28, 0.96],
      emit,
      signal,
    });

    emitStage(
      emit,
      "finalizing",
      "Saving the finished MP4 to your local render library…",
      0.97,
    );
    await ensureRendersDir();
    const targetPath = getRenderFilePath(cacheId);
    try {
      await rename(finalPath, targetPath);
    } catch {
      await copyFile(finalPath, targetPath);
    }
    const outputStat = await stat(targetPath);

    const record: RenderRecord = {
      id: cacheId,
      fileName: `${slugify(project.name)}-${plan.styleId}.mp4`,
      url: `/api/renders/${cacheId}/file`,
      styleId: plan.styleId,
      styleName: plan.styleName,
      createdAt: new Date().toISOString(),
      durationMs: plan.outputDurationMs,
      sourceDurationMs: plan.sourceDurationMs,
      width: plan.width,
      height: plan.height,
      fps: plan.fps,
      sizeBytes: outputStat.size,
      specHash: plan.specHash,
      sourceName: source.fileName,
      projectName: project.name,
    };
    await saveRenderRecord(record);
    emit({ type: "progress", progress: 1 });
    emit({ type: "complete", render: record });
    return record;
  } catch (error) {
    if (error instanceof RenderEngineError) throw error;
    if (isAbortError(error)) throw new RenderEngineError("cancelled", "Render cancelled.");
    throw new RenderEngineError(
      "render-failed",
      error instanceof Error ? error.message : "The local render failed.",
    );
  } finally {
    await clearTemp(tempRoot);
  }
}

export interface RenderMediaInput {
  id: string;
  filePath: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  kind?: MediaKind;
}

interface RenderLocalCompositionInput {
  project: unknown;
  media: RenderMediaInput[];
  ffmpegPath: string;
  fontsDir: string;
  signal: AbortSignal;
  emit: (event: RenderStreamEvent) => void;
}

function buildCompositionGraph({
  plan,
  assPath,
  fontsDir,
  soundPath,
}: {
  plan: CompositionPlan;
  assPath: string;
  fontsDir: string;
  soundPath?: string;
}): { filterComplex: string; effectiveDurationMs: number } {
  const { width: W, height: H, fps, styleId } = plan;
  const chains: string[] = [];
  const audioPrep =
    "aresample=48000,aformat=sample_fmts=fltp:sample_rates=48000:channel_layouts=stereo";
  const padColor = /^#[0-9a-fA-F]{6}$/.test(plan.palette.background)
    ? plan.palette.background.slice(1)
    : "101010";
  const prepFor = (clip: CompositionPlan["clips"][number]) =>
    clip.fit === "contain"
      ? `scale=${W}:${H}:force_original_aspect_ratio=decrease:flags=lanczos,pad=${W}:${H}:(ow-iw)/2:(oh-ih)/2:color=0x${padColor},fps=${fps},setsar=1,format=yuv420p,settb=AVTB`
      : `scale=${W}:${H}:force_original_aspect_ratio=increase:flags=lanczos,crop=${W}:${H},fps=${fps},setsar=1,format=yuv420p,settb=AVTB`;

  const anySourceAudio = plan.clips.some(
    (clip) =>
      clip.kind === "video" &&
      plan.media[clip.mediaIndex].probe.hasAudio &&
      clip.volume > 0,
  );
  plan.clips.forEach((clip, index) => {
    const inputIndex = clip.mediaIndex;
    const media = plan.media[inputIndex];
    const dur = seconds(clip.outputDurationMs);
    if (clip.kind === "image") {
      chains.push(
        `[${inputIndex}:v]trim=start=0:end=${dur},setpts=PTS-STARTPTS,${prepFor(clip)}[v${index}]`,
      );
    } else {
      chains.push(
        `[${inputIndex}:v]trim=start=${seconds(clip.sourceStartMs)}:end=${seconds(clip.sourceEndMs)},setpts=PTS-STARTPTS,${prepFor(clip)}[v${index}]`,
      );
    }
    if (!anySourceAudio) return;
    const hasClipAudio =
      clip.kind === "video" && media.probe.hasAudio && clip.volume > 0;
    if (hasClipAudio) {
      chains.push(
        `[${inputIndex}:a]atrim=start=${seconds(clip.sourceStartMs)}:end=${seconds(clip.sourceEndMs)},asetpts=PTS-STARTPTS,${audioPrep},volume=${clip.volume.toFixed(3)},apad,atrim=0:${dur}[a${index}]`,
      );
    } else {
      chains.push(
        `anullsrc=r=48000:cl=stereo,atrim=0:${dur},aformat=sample_fmts=fltp:sample_rates=48000:channel_layouts=stereo[a${index}]`,
      );
    }
  });

  // Group consecutive hard-cut segments so concat handles cuts and xfade handles transitions.
  interface Group {
    clips: number[];
    transitionFromPrev?: { type: NonNullable<CompositionPlan["clips"][number]["transition"]>; durationMs: number };
  }
  const groups: Group[] = [];
  plan.clips.forEach((clip, index) => {
    if (index === 0) {
      groups.push({ clips: [index] });
    } else if (clip.transition === "cut") {
      groups[groups.length - 1].clips.push(index);
    } else {
      groups.push({
        clips: [index],
        transitionFromPrev: { type: clip.transition, durationMs: clip.transitionDurationMs },
      });
    }
  });

  const groupVideoLabels: string[] = [];
  const groupAudioLabels: string[] = [];
  const groupDurations: number[] = [];
  groups.forEach((group, groupIndex) => {
    const duration = group.clips.reduce(
      (sum, clipIndex) => sum + plan.clips[clipIndex].outputDurationMs,
      0,
    );
    groupDurations.push(duration);
    if (group.clips.length === 1) {
      const clipIndex = group.clips[0];
      groupVideoLabels.push(`[v${clipIndex}]`);
      if (anySourceAudio) groupAudioLabels.push(`[a${clipIndex}]`);
    } else {
      const vLabel = `[gv${groupIndex}]`;
      chains.push(
        `${group.clips.map((clipIndex) => `[v${clipIndex}]`).join("")}concat=n=${group.clips.length}:v=1:a=0${vLabel}`,
      );
      groupVideoLabels.push(vLabel);
      if (anySourceAudio) {
        const aLabel = `[ga${groupIndex}]`;
        chains.push(
          `${group.clips.map((clipIndex) => `[a${clipIndex}]`).join("")}concat=n=${group.clips.length}:v=0:a=1${aLabel}`,
        );
        groupAudioLabels.push(aLabel);
      }
    }
  });

  let currentV = groupVideoLabels[0];
  let currentA = anySourceAudio ? groupAudioLabels[0] : "";
  let currentDur = groupDurations[0] ?? plan.clips[0].outputDurationMs;
  const XFADE: Record<string, string> = {
    fade: "fade",
    "dip-black": "fadeblack",
    "slide-left": "slideleft",
    "slide-up": "slideup",
    zoom: "zoomin",
    flash: "fadewhite",
    wipe: "wipeleft",
  };
  for (let groupIndex = 1; groupIndex < groups.length; groupIndex += 1) {
    const transition = groups[groupIndex].transitionFromPrev;
    const groupDur = groupDurations[groupIndex];
    const overlapMs = Math.max(
      1,
      Math.min(transition?.durationMs ?? 250, currentDur * 0.5, groupDur * 0.5),
    );
    const transitionName = XFADE[transition?.type ?? "fade"] ?? "fade";
    const transitionSec = seconds(overlapMs);
    const offsetSec = seconds(Math.max(0, currentDur - overlapMs));
    const nextV = `[vj${groupIndex}]`;
    chains.push(
      `${currentV}${groupVideoLabels[groupIndex]}xfade=transition=${transitionName}:duration=${transitionSec}:offset=${offsetSec}${nextV}`,
    );
    currentV = nextV;
    if (anySourceAudio) {
      const nextA = `[aj${groupIndex}]`;
      chains.push(
        `${currentA}${groupAudioLabels[groupIndex]}acrossfade=d=${transitionSec}:c1=tri:c2=tri${nextA}`,
      );
      currentA = nextA;
    }
    currentDur = currentDur + groupDur - overlapMs;
  }
  const effectiveDurationMs = Math.max(100, Math.round(currentDur));

  // Grade + subtle camera drift (same grade/camera tables as the legacy path).
  chains.push(`${currentV}${GRADE[styleId]}[graded]`);
  const camera = CAMERA[styleId];
  const scaledW = roundEven(W * camera.scale);
  const scaledH = roundEven(H * camera.scale);
  const amplitude = camera.amp * plan.intensity;
  const xExpr = `(iw-ow)*(0.5+${amplitude.toFixed(3)}*0.5*sin(t*${camera.fx.toFixed(3)}))`;
  const yExpr = `(ih-oh)*(0.5+${amplitude.toFixed(3)}*0.5*cos(t*${camera.fy.toFixed(3)}))`;
  chains.push(
    `[graded]scale=${scaledW}:${scaledH}:flags=bicubic,crop=${W}:${H}:x='${xExpr}':y='${yExpr}'[moved]`,
  );

  const escapedAss = escapeFilterPath(assPath);
  const escapedFonts = escapeFilterPath(fontsDir);
  chains.push(`[moved]ass=filename='${escapedAss}':fontsdir='${escapedFonts}',setsar=1[subbed]`);
  chains.push("[subbed]format=yuv420p[vout]");

  // Audio: speech from clips + optional sound bed + external audio layers.
  const durationSec = seconds(plan.outputDurationMs);
  const mixInputs: string[] = [];
  if (anySourceAudio) {
    chains.push(`${currentA}loudnorm=I=-16:TP=-1.5:LRA=11,${audioPrep}[voice0]`);
    mixInputs.push("[voice0]");
  }
  if (plan.soundBed && soundPath) {
    chains.push(
      `[${plan.media.length}:a]${audioPrep},volume=${(1.15 * plan.intensity).toFixed(2)}[bed]`,
    );
    mixInputs.push("[bed]");
  }
  plan.audioLayers.forEach((layer, index) => {
    const layerDur = layer.endMs - layer.startMs;
    const layerDurSec = seconds(layerDur);
    const sourceStartSec = seconds(layer.sourceStartMs);
    const sourceEndSec = seconds(layer.sourceStartMs + layerDur);
    const filters = [
      `atrim=start=${sourceStartSec}:end=${sourceEndSec}`,
      "asetpts=PTS-STARTPTS",
      audioPrep,
      `volume=${layer.volume.toFixed(3)}`,
    ];
    if (layer.fadeInMs > 0) {
      filters.push(`afade=t=in:st=0:d=${seconds(layer.fadeInMs)}`);
    }
    if (layer.fadeOutMs > 0) {
      filters.push(
        `afade=t=out:st=${seconds(Math.max(0, layerDur - layer.fadeOutMs))}:d=${seconds(layer.fadeOutMs)}`,
      );
    }
    filters.push(`adelay=${layer.startMs}|${layer.startMs}`);
    filters.push(`atrim=0:${layerDurSec}`);
    chains.push(`[${layer.mediaIndex}:a]${filters.join(",")}[al${index}]`);
    mixInputs.push(`[al${index}]`);
  });

  if (mixInputs.length === 1) {
    chains.push(
      `${mixInputs[0]}apad,atrim=0:${durationSec},alimiter=limit=0.95:level=0[aout]`,
    );
  } else if (mixInputs.length > 1) {
    chains.push(
      `${mixInputs.join("")}amix=inputs=${mixInputs.length}:duration=longest:dropout_transition=0:normalize=0,apad,atrim=0:${durationSec},alimiter=limit=0.95:level=0[aout]`,
    );
  } else {
    chains.push(
      `anullsrc=r=48000:cl=stereo,atrim=0:${durationSec},aformat=sample_fmts=fltp:sample_rates=48000:channel_layouts=stereo[aout]`,
    );
  }

  return { filterComplex: chains.join(";"), effectiveDurationMs };
}

/**
 * Multi-source local render path. Accepts video, still-image and audio inputs;
 * builds the ordered timeline, transitions, audio layers, titles/graphics and
 * recipe overlay through the same local FFmpeg engine used by the Studio.
 */
export async function runLocalCompositionRender({
  project: rawProject,
  media,
  ffmpegPath,
  fontsDir,
  signal,
  emit,
}: RenderLocalCompositionInput): Promise<RenderRecord> {
  emitStage(emit, "preparing", "Reading local media files…", 0.02);
  if (media.length === 0) {
    throw new RenderEngineError("empty-source", "No media files were provided for this render.");
  }
  let project = coerceRenderProject(rawProject);
  const existingAssets = new Map((project.media ?? []).map((asset) => [asset.id, asset]));
  if (!project.media || project.media.length === 0) {
    project = {
      ...project,
      media: media.map((item) => ({
        id: item.id,
        kind: item.kind ?? "video",
        fileName: item.fileName,
        mimeType: item.mimeType,
        sizeBytes: item.sizeBytes,
      })),
    };
  }

  const probedMedia: CompositionMediaInput[] = [];
  for (const item of media) {
    let asset = existingAssets.get(item.id);
    if (!asset) {
      const base = project.media?.find((entry) => entry.id === item.id);
      asset =
        base ??
        ({
          id: item.id,
          kind: item.kind ?? "video",
          fileName: item.fileName,
          mimeType: item.mimeType,
          sizeBytes: item.sizeBytes,
        } as CompositionMediaInput["asset"]);
    }
    try {
      const probe = await probeMediaWithFfmpeg({
        ffmpegPath,
        inputPath: item.filePath,
        signal,
        kind: asset.kind,
      });
      if (probe.kind && probe.kind !== asset.kind) {
        throw new Error(
          `"${asset.fileName}" was registered as ${asset.kind} but looks like ${probe.kind}.`,
        );
      }
      const enriched = {
        ...asset,
        kind: probe.kind ?? asset.kind,
        fileName: asset.fileName || item.fileName,
        mimeType: asset.mimeType ?? item.mimeType,
        sizeBytes: item.sizeBytes,
        ...(probe.durationMs > 0 ? { durationMs: probe.durationMs } : {}),
        ...(probe.width > 0 ? { width: probe.width } : {}),
        ...(probe.height > 0 ? { height: probe.height } : {}),
        hasAudio: probe.hasAudio,
      };
      probedMedia.push({ asset: enriched, filePath: item.filePath, probe });
    } catch (error) {
      if (error instanceof RenderEngineError) throw error;
      if (isAbortError(error)) throw new RenderEngineError("cancelled", "Render cancelled.");
      const message =
        error instanceof Error ? error.message : "Could not read a media file for this render.";
      throw new RenderEngineError("unsupported-source", message);
    }
  }
  emit({ type: "progress", progress: 0.07 });

  emitStage(emit, "planning", "Planning the multi-source timeline, captions and sound…", 0.1);
  let plan: CompositionPlan;
  try {
    plan = compileCompositionPlan({ project, media: probedMedia });
  } catch (error) {
    if (error instanceof CompositionPlanError) {
      throw new RenderEngineError("invalid-request", error.message);
    }
    throw error;
  }

  const cacheId = `r-${plan.specHash}`;
  const cached = await getRenderRecord(cacheId);
  if (cached) {
    try {
      const cachedStat = await stat(getRenderFilePath(cacheId));
      if (cachedStat.isFile() && cachedStat.size > 0) {
        emit({ type: "progress", progress: 1 });
        emit({ type: "complete", render: cached });
        return cached;
      }
    } catch {
      // Fall through and re-render when the cached media file is missing.
    }
  }

  const tempRoot = path.join(
    getTempDir(),
    `composition-${plan.specHash}-${Date.now().toString(36)}`,
  );
  await mkdir(tempRoot, { recursive: true });

  try {
    emitStage(
      emit,
      "cutting",
      `Cutting ${plan.clips.length} timeline segment${plan.clips.length === 1 ? "" : "s"} and transitions…`,
      0.14,
    );

    emitStage(
      emit,
      "compositing",
      `Building ${plan.styleName} typography, titles and graphics…`,
      0.2,
    );
    const ass = buildAssOverlay({
      styleId: plan.styleId,
      styleName: plan.styleName,
      width: plan.width,
      height: plan.height,
      durationMs: plan.outputDurationMs,
      phrases: plan.phrases,
      palette: plan.palette,
      typography: plan.typography,
      projectName: project.name,
      titles: plan.titles,
      graphics: plan.graphics,
    });
    const assPath = path.join(tempRoot, "overlay.ass");
    await writeFile(assPath, ass, "utf8");

    let soundPath: string | undefined;
    if (plan.soundBed) {
      emitStage(
        emit,
        "mixing",
        "Mixing source audio, music layers and local sound design…",
        0.25,
      );
      const sound = synthesizeSoundBed({
        styleId: plan.styleId,
        durationMs: plan.outputDurationMs,
        phraseStartsMs: plan.phrases.map((phrase) => phrase.startMs),
      });
      soundPath = path.join(tempRoot, "sound.wav");
      await writeFile(soundPath, sound);
    }

    const { filterComplex } = buildCompositionGraph({
      plan,
      assPath,
      fontsDir,
      soundPath,
    });

    const inputArgs: string[] = [];
    plan.media.forEach((item) => {
      if (item.asset.kind === "image") {
        inputArgs.push("-loop", "1", "-framerate", String(plan.fps), "-i", item.filePath);
      } else {
        const loopedAudio =
          item.asset.kind === "audio" &&
          plan.audioLayers.some((layer) => layer.mediaIndex === plan.media.indexOf(item) && layer.loop);
        if (loopedAudio) inputArgs.push("-stream_loop", "-1");
        inputArgs.push("-i", item.filePath);
      }
    });
    if (plan.soundBed && soundPath) inputArgs.push("-i", soundPath);

    const finalPath = path.join(tempRoot, "final.mp4");
    const args = [
      ...inputArgs,
      "-filter_complex",
      filterComplex,
      "-map",
      "[vout]",
      "-map",
      "[aout]",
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
      seconds(plan.outputDurationMs),
      "-metadata",
      `title=${project.name}`,
      finalPath,
    ];

    await runFfmpeg({
      ffmpegPath,
      args,
      durationSec: plan.outputDurationMs / 1000,
      progressRange: [0.28, 0.96],
      emit,
      signal,
    });

    emitStage(
      emit,
      "finalizing",
      "Saving the finished MP4 to your local render library…",
      0.97,
    );
    await ensureRendersDir();
    const targetPath = getRenderFilePath(cacheId);
    try {
      await rename(finalPath, targetPath);
    } catch {
      await copyFile(finalPath, targetPath);
    }
    const outputStat = await stat(targetPath);
    const record: RenderRecord = {
      id: cacheId,
      fileName: `${slugify(project.name)}-${plan.styleId}.mp4`,
      url: `/api/renders/${cacheId}/file`,
      styleId: plan.styleId,
      styleName: plan.styleName,
      createdAt: new Date().toISOString(),
      durationMs: plan.outputDurationMs,
      sourceDurationMs: plan.sourceDurationMs,
      width: plan.width,
      height: plan.height,
      fps: plan.fps,
      sizeBytes: outputStat.size,
      specHash: plan.specHash,
      sourceName: plan.sourceName,
      projectName: project.name,
    };
    await saveRenderRecord(record);
    emit({ type: "progress", progress: 1 });
    emit({ type: "complete", render: record });
    return record;
  } catch (error) {
    if (error instanceof RenderEngineError) throw error;
    if (isAbortError(error)) throw new RenderEngineError("cancelled", "Render cancelled.");
    throw new RenderEngineError(
      "render-failed",
      error instanceof Error ? error.message : "The local composition render failed.",
    );
  } finally {
    await clearTemp(tempRoot);
  }
}

export type { RenderSourceInfo };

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
  const xExpr = `(iw-ow)*(0.5+${camera.amp.toFixed(3)}*0.5*sin(t*${camera.fx.toFixed(3)}))`;
  const yExpr = `(ih-oh)*(0.5+${camera.amp.toFixed(3)}*0.5*cos(t*${camera.fy.toFixed(3)}))`;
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
    "[1:a]aresample=48000,aformat=sample_fmts=fltp:sample_rates=48000:channel_layouts=stereo,volume=1.15[bed]",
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

export type { RenderSourceInfo };

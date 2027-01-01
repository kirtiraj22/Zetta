/**
 * Deterministic stereo sound-design renderer for Auto Reel cues.
 *
 * No external samples, libraries or procedural "music": when the user gives no
 * music, this produces intentional foley/sound design (whooshes, taps, risers,
 * stamps, impacts and a quiet room-tone air bed). With supplied music only the
 * cue layer is generated so the real track can drive the edit.
 */

import { writeFile } from "node:fs/promises";
import type { AutoReelCue, AutoReelPlan } from "@/features/auto-reel/contracts";

const SAMPLE_RATE = 48_000;

export interface AutoReelSfxResult {
  path: string;
  durationMs: number;
  cueCount: number;
  peak: number;
  rms: number;
  bedIncluded: boolean;
}

function hashSeed(text: string): number {
  let hash = 2166136261;
  for (let i = 0; i < text.length; i += 1) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

function makeRng(seed: number): () => number {
  let state = seed || 1;
  return () => {
    state ^= state << 13;
    state ^= state >>> 17;
    state ^= state << 5;
    return ((state >>> 0) / 4294967296) * 2 - 1;
  };
}

function clamp(value: number, min: number, max: number): number {
  return value < min ? min : value > max ? max : value;
}

interface StereoBuffer {
  left: Float32Array;
  right: Float32Array;
  sampleRate: number;
}

function addPanned(
  buffer: StereoBuffer,
  index: number,
  sample: number,
  pan: number,
): void {
  if (index < 0 || index >= buffer.left.length) return;
  const p = clamp(pan, -1, 1);
  const angle = ((p + 1) * Math.PI) / 4;
  buffer.left[index] += sample * Math.cos(angle);
  buffer.right[index] += sample * Math.sin(angle);
}

interface NoiseSweepOptions {
  gain: number;
  f0: number;
  f1: number;
  q?: number;
  attackMs?: number;
  shape?: "whoosh" | "rise" | "drop" | "tail";
  panFrom?: number;
  panTo?: number;
  seed: string;
  stereoSpread?: number;
}

function addNoiseSweep(
  buffer: StereoBuffer,
  startMs: number,
  durationMs: number,
  options: NoiseSweepOptions,
): void {
  const sr = buffer.sampleRate;
  const start = Math.max(0, Math.round((startMs / 1000) * sr));
  const total = Math.max(1, Math.round((durationMs / 1000) * sr));
  const seed = hashSeed(options.seed);
  const noiseL = makeRng(seed);
  const noiseR = makeRng(seed ^ 0x9e3779b9);
  const q = options.q ?? 1.2;
  const attackMs = options.attackMs ?? Math.min(50, durationMs * 0.15);
  const spread = options.stereoSpread ?? 0.25;
  const panFrom = options.panFrom ?? -0.25;
  const panTo = options.panTo ?? 0.25;
  let lowL = 0;
  let bandL = 0;
  let lowR = 0;
  let bandR = 0;
  for (let i = 0; i < total; i += 1) {
    const t = i / total;
    const timeMs = t * durationMs;
    const freq = options.f0 + (options.f1 - options.f0) * (options.shape === "rise" ? t * t * (3 - 2 * t) : t);
    const f = Math.min(0.95, 2 * Math.sin((Math.PI * Math.min(freq, 7000)) / sr));
    const nL = noiseL();
    const nR = noiseR();
    const inL = nL * (1 - spread) + nR * spread;
    const inR = nR * (1 - spread) + nL * spread;
    const highL = inL - lowL - q * bandL;
    bandL += f * highL;
    lowL += f * bandL;
    const highR = inR - lowR - q * bandR;
    bandR += f * highR;
    lowR += f * bandR;

    let env = 0;
    if (options.shape === "rise") {
      env = Math.pow(t, 2.2);
      if (t > 0.94) env *= Math.max(0, (1 - t) / 0.06);
    } else if (options.shape === "drop") {
      env = Math.pow(1 - t, 1.5);
    } else if (options.shape === "tail") {
      env = Math.pow(1 - t, 2.6);
    } else {
      const attack = Math.max(1, attackMs / durationMs);
      env = t < attack ? t / attack : Math.pow(1 - (t - attack) / (1 - attack), 1.7);
    }
    const pan = panFrom + (panTo - panFrom) * t;
    const outL = bandL * env * options.gain;
    const outR = bandR * env * options.gain;
    const angle = ((clamp(pan, -1, 1) + 1) * Math.PI) / 4;
    const gainL = Math.cos(angle) * 1.414;
    const gainR = Math.sin(angle) * 1.414;
    const index = start + i;
    if (index >= 0 && index < buffer.left.length) {
      buffer.left[index] += outL * gainL;
      buffer.right[index] += outR * gainR;
    }
  }
}

function addToneSweep(
  buffer: StereoBuffer,
  startMs: number,
  durationMs: number,
  options: {
    f0: number;
    f1: number;
    gain: number;
    pan?: number;
    decayPower?: number;
    attackMs?: number;
    harm?: number;
  },
): void {
  const sr = buffer.sampleRate;
  const start = Math.max(0, Math.round((startMs / 1000) * sr));
  const total = Math.max(1, Math.round((durationMs / 1000) * sr));
  const attackMs = options.attackMs ?? 4;
  let phase = 0;
  for (let i = 0; i < total; i += 1) {
    const t = i / total;
    const timeMs = (i / sr) * 1000;
    const freq = options.f0 * Math.pow(options.f1 / options.f0, t);
    phase += (Math.PI * 2 * freq) / sr;
    const attack = timeMs < attackMs ? timeMs / attackMs : 1;
    const decay = Math.pow(1 - t, options.decayPower ?? 2.4);
    let sample = Math.sin(phase);
    if (options.harm) sample += Math.sin(phase * 2) * options.harm;
    sample *= attack * decay * options.gain;
    addPanned(buffer, start + i, sample, options.pan ?? 0);
  }
}

function addCue(buffer: StereoBuffer, cue: AutoReelCue): void {
  const s = cue.strength;
  switch (cue.type) {
    case "whoosh": {
      addNoiseSweep(buffer, cue.atMs - 180, 420, {
        gain: 0.26 * s,
        f0: 380,
        f1: 2800,
        q: 1.6,
        shape: "whoosh",
        panFrom: -0.5,
        panTo: 0.55,
        seed: `${cue.id}:whoosh`,
      });
      break;
    }
    case "transition": {
      addNoiseSweep(buffer, cue.atMs - 90, 260, {
        gain: 0.3 * s,
        f0: 1600,
        f1: 260,
        q: 1.2,
        shape: "drop",
        panFrom: 0.25,
        panTo: -0.25,
        seed: `${cue.id}:trans`,
      });
      addToneSweep(buffer, cue.atMs - 20, 230, {
        f0: 128,
        f1: 46,
        gain: 0.38 * s,
        decayPower: 2.6,
        attackMs: 3,
      });
      break;
    }
    case "impact": {
      addToneSweep(buffer, cue.atMs, 300, {
        f0: 150,
        f1: 42,
        gain: 0.52 * s,
        decayPower: 2.8,
        attackMs: 2,
      });
      addNoiseSweep(buffer, cue.atMs, 180, {
        gain: 0.26 * s,
        f0: 1800,
        f1: 320,
        q: 0.8,
        shape: "drop",
        panFrom: 0,
        panTo: 0,
        seed: `${cue.id}:impact`,
      });
      break;
    }
    case "rise": {
      addNoiseSweep(buffer, cue.atMs - 520, 760, {
        gain: 0.2 * s,
        f0: 350,
        f1: 3600,
        q: 1.8,
        shape: "rise",
        panFrom: -0.35,
        panTo: 0.2,
        seed: `${cue.id}:rise`,
      });
      addToneSweep(buffer, cue.atMs - 300, 540, {
        f0: 190,
        f1: 760,
        gain: 0.1 * s,
        attackMs: 120,
        decayPower: 0.8,
      });
      break;
    }
    case "pop": {
      addToneSweep(buffer, cue.atMs, 95, {
        f0: 520,
        f1: 880,
        gain: 0.25 * s,
        decayPower: 3.4,
        attackMs: 2,
      });
      addNoiseSweep(buffer, cue.atMs, 35, {
        gain: 0.11 * s,
        f0: 2600,
        f1: 1200,
        q: 0.7,
        shape: "drop",
        panFrom: 0.1,
        panTo: 0.1,
        seed: `${cue.id}:pop`,
      });
      break;
    }
    case "tick": {
      addNoiseSweep(buffer, cue.atMs, 36, {
        gain: 0.16 * s,
        f0: 4200,
        f1: 2400,
        q: 0.6,
        shape: "drop",
        panFrom: 0.15,
        panTo: 0.15,
        seed: `${cue.id}:tick`,
      });
      addToneSweep(buffer, cue.atMs, 28, {
        f0: 2200,
        f1: 1600,
        gain: 0.09 * s,
        decayPower: 4,
      });
      break;
    }
    case "stamp": {
      addToneSweep(buffer, cue.atMs, 220, {
        f0: 170,
        f1: 52,
        gain: 0.5 * s,
        decayPower: 3.0,
        attackMs: 1,
      });
      addNoiseSweep(buffer, cue.atMs, 190, {
        gain: 0.32 * s,
        f0: 2400,
        f1: 420,
        q: 0.75,
        shape: "drop",
        panFrom: 0.05,
        panTo: -0.05,
        seed: `${cue.id}:stamp`,
      });
      break;
    }
    case "outro": {
      addNoiseSweep(buffer, cue.atMs - 520, 880, {
        gain: 0.22 * s,
        f0: 500,
        f1: 4200,
        q: 1.9,
        shape: "rise",
        panFrom: -0.3,
        panTo: 0.3,
        seed: `${cue.id}:outroRise`,
      });
      addToneSweep(buffer, cue.atMs, 620, {
        f0: 120,
        f1: 44,
        gain: 0.46 * s,
        decayPower: 2.7,
        attackMs: 12,
      });
      addNoiseSweep(buffer, cue.atMs, 1200, {
        gain: 0.12 * s,
        f0: 3200,
        f1: 1200,
        q: 0.9,
        shape: "tail",
        panFrom: 0.3,
        panTo: -0.3,
        seed: `${cue.id}:outroTail`,
      });
      break;
    }
  }
}

function addAmbientBed(buffer: StereoBuffer, durationMs: number): void {
  const sr = buffer.sampleRate;
  const total = buffer.left.length;
  const fadeSamples = Math.round((sr * 0.7));
  const seed = hashSeed("auto-reel-room-tone-bed");
  const noiseL = makeRng(seed);
  const noiseR = makeRng(seed ^ 0x51ed270b);
  let lowL = 0;
  let bandL = 0;
  let lowR = 0;
  let bandR = 0;
  for (let i = 0; i < total; i += 1) {
    const timeSec = i / sr;
    const freq = 420 + Math.sin(timeSec * 0.34) * 130;
    const f = Math.min(0.3, 2 * Math.sin((Math.PI * freq) / sr));
    const q = 2.0;
    const nL = noiseL();
    const nR = noiseR();
    const highL = nL - lowL - q * bandL;
    bandL += f * highL;
    lowL += f * bandL;
    const highR = nR - lowR - q * bandR;
    bandR += f * highR;
    lowR += f * bandR;
    const swell =
      0.55 +
      0.25 * Math.sin(timeSec * 0.42 + 0.3) +
      0.2 * Math.sin(timeSec * 1.07);
    const fadeIn = Math.min(1, i / fadeSamples);
    const fadeOut = Math.min(1, (total - i) / fadeSamples);
    const gain = 0.018 * swell * fadeIn * fadeOut;
    buffer.left[i] += bandL * gain;
    buffer.right[i] += bandR * gain;
  }
}

function writeWav(buffer: StereoBuffer): Buffer {
  const frames = buffer.left.length;
  const dataBytes = frames * 4;
  const wav = Buffer.alloc(44 + dataBytes);
  wav.write("RIFF", 0, "ascii");
  wav.writeUInt32LE(36 + dataBytes, 4);
  wav.write("WAVE", 8, "ascii");
  wav.write("fmt ", 12, "ascii");
  wav.writeUInt32LE(16, 16);
  wav.writeUInt16LE(1, 20);
  wav.writeUInt16LE(2, 22);
  wav.writeUInt32LE(SAMPLE_RATE, 24);
  wav.writeUInt32LE(SAMPLE_RATE * 4, 28);
  wav.writeUInt16LE(4, 32);
  wav.writeUInt16LE(16, 34);
  wav.write("data", 36, "ascii");
  wav.writeUInt32LE(dataBytes, 40);
  let offset = 44;
  for (let i = 0; i < frames; i += 1) {
    const l = clamp(buffer.left[i], -1, 1);
    const r = clamp(buffer.right[i], -1, 1);
    wav.writeInt16LE(Math.round(l * 32767), offset);
    wav.writeInt16LE(Math.round(r * 32767), offset + 2);
    offset += 4;
  }
  return wav;
}

export async function synthesizeAutoReelSfx(input: {
  plan: AutoReelPlan;
  outPath: string;
}): Promise<AutoReelSfxResult> {
  const { plan, outPath } = input;
  const totalSamples = Math.max(1, Math.ceil((plan.durationMs / 1000) * SAMPLE_RATE));
  const buffer: StereoBuffer = {
    left: new Float32Array(totalSamples),
    right: new Float32Array(totalSamples),
    sampleRate: SAMPLE_RATE,
  };
  const bedIncluded = plan.soundMode === "sound-design";
  if (bedIncluded) {
    addAmbientBed(buffer, plan.durationMs);
  }
  for (const cue of plan.cues) {
    addCue(buffer, cue);
  }
  // Soft final 15 ms safety ramp to guarantee a clean tail.
  const tail = Math.min(totalSamples, Math.round(SAMPLE_RATE * 0.015));
  for (let i = 0; i < tail; i += 1) {
    const factor = i / tail;
    const index = totalSamples - tail + i;
    buffer.left[index] *= factor;
    buffer.right[index] *= factor;
  }
  // Peak control (never clip), leaving room for the speech master.
  let peak = 0;
  let sumSq = 0;
  for (let i = 0; i < totalSamples; i += 1) {
    const l = Math.abs(buffer.left[i]);
    const r = Math.abs(buffer.right[i]);
    if (l > peak) peak = l;
    if (r > peak) peak = r;
    sumSq += buffer.left[i] * buffer.left[i] + buffer.right[i] * buffer.right[i];
  }
  const targetPeak = 0.86;
  if (peak > targetPeak) {
    const scale = targetPeak / peak;
    for (let i = 0; i < totalSamples; i += 1) {
      buffer.left[i] *= scale;
      buffer.right[i] *= scale;
    }
    peak = targetPeak;
    sumSq *= scale * scale;
  }
  const wav = writeWav(buffer);
  await writeFile(outPath, wav);
  return {
    path: outPath,
    durationMs: plan.durationMs,
    cueCount: plan.cues.length,
    peak: Math.round(peak * 1000) / 1000,
    rms: Math.round(Math.sqrt(sumSq / (totalSamples * 2)) * 10000) / 10000,
    bedIncluded,
  };
}

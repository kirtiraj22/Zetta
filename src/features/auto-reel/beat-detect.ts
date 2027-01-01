/**
 * Local music rhythm analysis for Auto Reel.
 *
 * Decoded PCM is scanned with an FFT spectral-flux onset detector. Onsets and
 * an estimated tempo grid give the Reel planner real rhythmic events for cut
 * timing, graphic entrances, transitions and impact sound design. No external
 * service or model is involved.
 */

import type { AutoReelBeatMap } from "./contracts";

function fftInPlace(real: Float64Array, imag: Float64Array): void {
  const n = real.length;
  // Bit-reversal permutation.
  let j = 0;
  for (let i = 1; i < n; i += 1) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      const tr = real[i];
      real[i] = real[j];
      real[j] = tr;
      const ti = imag[i];
      imag[i] = imag[j];
      imag[j] = ti;
    }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const angle = (-2 * Math.PI) / len;
    const wReal = Math.cos(angle);
    const wImag = Math.sin(angle);
    for (let i = 0; i < n; i += len) {
      let curReal = 1;
      let curImag = 0;
      for (let k = 0; k < len / 2; k += 1) {
        const uReal = real[i + k];
        const uImag = imag[i + k];
        const vReal = real[i + k + len / 2] * curReal - imag[i + k + len / 2] * curImag;
        const vImag = real[i + k + len / 2] * curImag + imag[i + k + len / 2] * curReal;
        real[i + k] = uReal + vReal;
        imag[i + k] = uImag + vImag;
        real[i + k + len / 2] = uReal - vReal;
        imag[i + k + len / 2] = uImag - vImag;
        const nextReal = curReal * wReal - curImag * wImag;
        curImag = curReal * wImag + curImag * wReal;
        curReal = nextReal;
      }
    }
  }
}

function percentile(values: number[], ratio: number): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const index = Math.min(sorted.length - 1, Math.max(0, Math.floor(ratio * (sorted.length - 1))));
  return sorted[index];
}

function localMax(arr: number[], index: number): boolean {
  const value = arr[index];
  return value > 0 && (index === 0 || value >= arr[index - 1]) && (index === arr.length - 1 || value >= arr[index + 1]);
}

export const EMPTY_BEAT_MAP: AutoReelBeatMap = {
  source: "none",
  bpm: null,
  beatMs: null,
  beatsMs: [],
  strongBeatsMs: [],
  onsetsMs: [],
  meanEnergy: 0,
  peakEnergy: 0,
  durationMs: 0,
  notes: ["No music was supplied; timing uses speech structure and intentional sound design."],
};

export function analyzeBeatPcm({
  samples,
  sampleRate,
  durationMs,
}: {
  samples: Float32Array;
  sampleRate: number;
  durationMs?: number;
}): AutoReelBeatMap {
  const safeRate = Math.max(8000, Math.round(sampleRate));
  const totalSamples = Math.min(samples.length, Math.ceil((durationMs ?? 90_000) / 1000 * safeRate));
  if (totalSamples < safeRate * 0.8) {
    return {
      ...EMPTY_BEAT_MAP,
      notes: ["The supplied music was too short to analyse rhythm reliably."],
      durationMs: Math.round((samples.length / safeRate) * 1000),
    };
  }

  const fftSize = 1024;
  const hop = 512;
  const window = new Float64Array(fftSize);
  for (let i = 0; i < fftSize; i += 1) {
    window[i] = 0.5 * (1 - Math.cos((2 * Math.PI * i) / (fftSize - 1)));
  }
  const frames = Math.max(0, Math.floor((totalSamples - fftSize) / hop) + 1);
  const flux: number[] = new Array(frames).fill(0);
  const rms: number[] = new Array(frames).fill(0);
  let previousMag = new Float64Array(fftSize / 2);
  const real = new Float64Array(fftSize);
  const imag = new Float64Array(fftSize);

  for (let frame = 0; frame < frames; frame += 1) {
    const offset = frame * hop;
    let energy = 0;
    for (let i = 0; i < fftSize; i += 1) {
      const sample = samples[offset + i] ?? 0;
      real[i] = sample * window[i];
      imag[i] = 0;
      energy += sample * sample;
    }
    rms[frame] = Math.sqrt(energy / fftSize);
    fftInPlace(real, imag);
    const mag = new Float64Array(fftSize / 2);
    let positive = 0;
    for (let bin = 1; bin < fftSize / 2; bin += 1) {
      const value = Math.log1p(1000 * Math.hypot(real[bin], imag[bin]));
      mag[bin] = value;
      const diff = value - previousMag[bin];
      if (diff > 0) positive += diff;
    }
    flux[frame] = positive;
    previousMag = mag;
  }

  // Normalize spectral flux for stable thresholds regardless of recording level.
  const maxFlux = Math.max(1e-6, ...flux);
  const normFlux = flux.map((value) => value / maxFlux);
  const meanEnergy = rms.reduce((sum, value) => sum + value, 0) / Math.max(1, rms.length);
  const peakEnergy = rms.reduce((max, value) => Math.max(max, value), 0);
  const frameMs = (hop / safeRate) * 1000;
  const frameCenterMs = (fftSize / 2 / safeRate) * 1000;

  // Adaptive local peak picking.
  const onsetFrames: { frame: number; strength: number }[] = [];
  const localWindow = Math.max(12, Math.round(1400 / frameMs));
  const minSpacingFrames = Math.max(2, Math.round(160 / frameMs));
  for (let frame = 2; frame < frames - 2; frame += 1) {
    if (!localMax(normFlux, frame)) continue;
    if (normFlux[frame] < 0.08) continue;
    const from = Math.max(0, frame - localWindow);
    const to = Math.min(frames, frame + localWindow);
    const slice = normFlux.slice(from, to);
    const localMean = slice.reduce((sum, value) => sum + value, 0) / Math.max(1, slice.length);
    const localVar = slice.reduce((sum, value) => sum + (value - localMean) ** 2, 0) / Math.max(1, slice.length);
    const threshold = localMean + Math.sqrt(localVar) * 0.65 + 0.025;
    if (normFlux[frame] < threshold) continue;
    const last = onsetFrames[onsetFrames.length - 1];
    if (last && frame - last.frame < minSpacingFrames) {
      if (normFlux[frame] > last.strength) {
        last.frame = frame;
        last.strength = normFlux[frame];
      }
      continue;
    }
    onsetFrames.push({ frame, strength: normFlux[frame] });
  }
  onsetFrames.sort((a, b) => b.strength - a.strength);
  const keptOnsets = onsetFrames.slice(0, 180).sort((a, b) => a.frame - b.frame);
  const onsetsMs = keptOnsets.map((entry) =>
    Math.round(entry.frame * frameMs + frameCenterMs),
  );

  // Tempo via autocorrelation of the onset envelope in the 68-182 BPM band.
  const minLag = Math.round((60 / 182) * 1000 / frameMs);
  const maxLag = Math.round((60 / 68) * 1000 / frameMs);
  let bestLag = 0;
  let bestCorr = 0;
  for (let lag = minLag; lag <= Math.min(maxLag, frames - 4); lag += 1) {
    let corr = 0;
    for (let i = 0; i + lag < frames; i += 1) {
      corr += normFlux[i] * normFlux[i + lag];
    }
    // Slight preference for musically common 84-132 BPM region.
    const bpm = 60_000 / (lag * frameMs);
    const preference = bpm >= 80 && bpm <= 140 ? 1.06 : 1;
    const weighted = corr * preference;
    if (weighted > bestCorr) {
      bestCorr = weighted;
      bestLag = lag;
    }
  }
  let bpm: number | null = null;
  if (bestLag > 0 && bestCorr > 0) {
    const rawBpm = 60_000 / (bestLag * frameMs);
    bpm = Math.round(rawBpm * 10) / 10;
  }

  const notes: string[] = [];
  if (bpm === null) {
    return {
      source: "music",
      bpm: null,
      beatMs: null,
      beatsMs: [],
      strongBeatsMs: [],
      onsetsMs,
      meanEnergy: Math.round(meanEnergy * 10000) / 10000,
      peakEnergy: Math.round(peakEnergy * 10000) / 10000,
      durationMs: Math.round((totalSamples / safeRate) * 1000),
      notes: ["Music was analysed but no stable tempo grid was found; detected onsets are still available."],
    };
  }

  // Align a beat grid to the onset envelope phase maximizing grid energy.
  const beatLagFrames = Math.round(60_000 / bpm / frameMs);
  const beatMs = Math.round((60_000 / bpm) * 10) / 10;
  const seconds = totalSamples / safeRate;
  const totalBeats = Math.max(1, Math.floor((seconds * 1000) / beatMs));
  let bestPhase = 0;
  let bestPhaseScore = -1;
  for (let phase = 0; phase < beatLagFrames; phase += 1) {
    let score = 0;
    for (let beat = 0; beat < Math.min(totalBeats, 160); beat += 1) {
      const frame = Math.round(phase + beat * beatLagFrames + (frameCenterMs / frameMs));
      if (frame < 0 || frame >= frames) continue;
      const neighborhood = Math.max(0, normFlux[frame - 1] ?? 0) + normFlux[frame] + Math.max(0, normFlux[frame + 1] ?? 0);
      score += neighborhood;
    }
    if (score > bestPhaseScore) {
      bestPhaseScore = score;
      bestPhase = phase;
    }
  }
  const phaseMs = bestPhase * frameMs + frameCenterMs;
  const beatsMs: number[] = [];
  for (let beat = 0; beat < totalBeats; beat += 1) {
    const at = Math.round((phaseMs + beat * beatMs) % beatMs + Math.floor((phaseMs + beat * beatMs) / beatMs) * beatMs);
    if (at >= 0 && at <= (durationMs ?? totalSamples / safeRate * 1000)) beatsMs.push(at);
  }
  const uniqueBeats = [...new Set(beatsMs)].sort((a, b) => a - b);
  const strongBeatsMs = uniqueBeats.filter((_, index) => index % 4 === 0);
  notes.push(
    `Spectral-flux analysis found ${onsetsMs.length} onsets and a ${bpm} BPM grid (phase ${Math.round(phaseMs)} ms).`,
  );
  notes.push(
    "Auto Reel snaps shot cuts and graphic entrances to this grid when the speech edit leaves room, and keys transition/impact sound to the same events.",
  );

  return {
    source: "music",
    bpm,
    beatMs,
    beatsMs: uniqueBeats,
    strongBeatsMs,
    onsetsMs,
    meanEnergy: Math.round(meanEnergy * 10000) / 10000,
    peakEnergy: Math.round(peakEnergy * 10000) / 10000,
    durationMs: Math.round((totalSamples / safeRate) * 1000),
    notes,
  };
}

/** Decode 16-bit little-endian mono PCM bytes into normalized samples. */
export function pcm16ToFloat32(pcm: Uint8Array): Float32Array {
  const view = new DataView(pcm.buffer, pcm.byteOffset, pcm.byteLength);
  const count = Math.floor(pcm.byteLength / 2);
  const samples = new Float32Array(count);
  for (let i = 0; i < count; i += 1) {
    samples[i] = view.getInt16(i * 2, true) / 32768;
  }
  return samples;
}

/** Nearest event helper used by the planner/exporter. */
export function nearestBeatMs(
  targetMs: number,
  beatMap: AutoReelBeatMap,
  toleranceMs: number,
): number | null {
  const candidates = beatMap.beatsMs.length > 0 ? beatMap.beatsMs : beatMap.strongBeatsMs;
  let best: number | null = null;
  let bestDistance = Number.POSITIVE_INFINITY;
  for (const candidate of candidates) {
    const distance = Math.abs(candidate - targetMs);
    if (distance <= toleranceMs && distance < bestDistance) {
      best = candidate;
      bestDistance = distance;
    }
  }
  return best;
}

/** Small debug helper used in tests / proof reports. */
export function beatSummary(beatMap: AutoReelBeatMap): string {
  if (beatMap.source === "none") return "no music";
  return `${beatMap.bpm ?? "?"} BPM, ${beatMap.beatsMs.length} beats, ${beatMap.onsetsMs.length} onsets`;
}

export { percentile };

/**
 * Deterministic procedural sound design.
 *
 * Zetta doesn't ship stock music. Each style synthesises its own low-key bed
 * plus phrase-synced impacts / whooshes as a stereo 48 kHz 16-bit WAV, which
 * FFmpeg mixes under the locally transcribed speech.
 */

import type { StyleId } from "@/features/studio/types";

export interface SoundBedInput {
  styleId: StyleId;
  durationMs: number;
  /** Phrase start times on the edited clock. */
  phraseStartsMs: readonly number[];
}

const SAMPLE_RATE = 48000;

function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

class Mixer {
  readonly left: Float32Array;
  readonly right: Float32Array;
  private readonly durationSec: number;

  constructor(durationMs: number) {
    this.durationSec = Math.max(0.1, durationMs / 1000);
    const length = Math.ceil(this.durationSec * SAMPLE_RATE);
    this.left = new Float32Array(length);
    this.right = new Float32Array(length);
  }

  private panGains(pan: number): [number, number] {
    const angle = ((Math.min(1, Math.max(-1, pan)) + 1) * Math.PI) / 4;
    return [Math.cos(angle), Math.sin(angle)];
  }

  private add(index: number, sample: number, pan: number) {
    if (index < 0 || index >= this.left.length) return;
    const [lg, rg] = this.panGains(pan);
    this.left[index] += sample * lg;
    this.right[index] += sample * rg;
  }

  tone({
    startSec,
    durationSec,
    freqStart,
    freqEnd = freqStart,
    amp,
    attack = 0.01,
    release = 0.1,
    pan = 0,
    harmonic = 0.2,
    curve = "sine",
  }: {
    startSec: number;
    durationSec: number;
    freqStart: number;
    freqEnd?: number;
    amp: number;
    attack?: number;
    release?: number;
    pan?: number;
    harmonic?: number;
    curve?: "sine" | "soft";
  }) {
    const start = Math.max(0, Math.floor(startSec * SAMPLE_RATE));
    const count = Math.max(1, Math.floor(durationSec * SAMPLE_RATE));
    const end = Math.min(this.left.length, start + count);
    const total = Math.max(1, count);
    let phase = 0;
    for (let i = start; i < end; i += 1) {
      const t = (i - start) / total;
      const progress = (i - start) / total;
      const freq = freqStart * Math.pow(freqEnd / freqStart, progress);
      phase += (Math.PI * 2 * freq) / SAMPLE_RATE;
      const waveshape =
        curve === "soft" ? 0.72 * Math.sin(phase) + 0.18 * Math.sin(phase * 2) : Math.sin(phase);
      const env =
        Math.min(1, (t * durationSec) / Math.max(0.001, attack)) *
        Math.min(1, ((1 - t) * durationSec) / Math.max(0.001, release));
      const sample = (waveshape + harmonic * Math.sin(phase * 3) * 0.3) * amp * env;
      this.add(i, sample, pan);
    }
  }

  pluck(startSec: number, freq: number, amp: number, decay = 0.16, pan = 0) {
    const start = Math.max(0, Math.floor(startSec * SAMPLE_RATE));
    const count = Math.floor(Math.min(1.2, decay * 6) * SAMPLE_RATE);
    const end = Math.min(this.left.length, start + count);
    let phase = 0;
    for (let i = start; i < end; i += 1) {
      const t = (i - start) / SAMPLE_RATE;
      phase += (Math.PI * 2 * freq) / SAMPLE_RATE;
      const env = Math.exp(-t / decay) * Math.min(1, t / 0.004);
      const sample = (Math.sin(phase) + 0.28 * Math.sin(phase * 2.02) + 0.1 * Math.sin(phase * 3.01)) * amp * env;
      this.add(i, sample, pan);
    }
  }

  kick(startSec: number, amp: number, fromFreq = 120, toFreq = 44, decay = 0.22, pan = 0) {
    const start = Math.max(0, Math.floor(startSec * SAMPLE_RATE));
    const count = Math.floor(Math.min(1.2, decay * 6) * SAMPLE_RATE);
    const end = Math.min(this.left.length, start + count);
    let phase = 0;
    for (let i = start; i < end; i += 1) {
      const t = (i - start) / SAMPLE_RATE;
      const freq = toFreq + (fromFreq - toFreq) * Math.exp(-t / (decay * 0.4));
      phase += (Math.PI * 2 * freq) / SAMPLE_RATE;
      const env = Math.exp(-t / decay) * Math.min(1, t / 0.003);
      this.add(i, Math.sin(phase) * amp * env, pan);
    }
  }

  click(startSec: number, amp: number, freq = 2400, decay = 0.018, pan = 0) {
    const start = Math.max(0, Math.floor(startSec * SAMPLE_RATE));
    const count = Math.floor(Math.min(0.5, decay * 8) * SAMPLE_RATE);
    const end = Math.min(this.left.length, start + count);
    let phase = 0;
    for (let i = start; i < end; i += 1) {
      const t = (i - start) / SAMPLE_RATE;
      phase += (Math.PI * 2 * freq) / SAMPLE_RATE;
      const env = Math.exp(-t / decay) * Math.min(1, t / 0.001);
      this.add(i, (Math.sin(phase) + 0.5 * Math.sin(phase * 0.51)) * amp * env, pan);
    }
  }

  noise(
    startSec: number,
    durationSec: number,
    amp: number,
    seed: number,
    options: { attack?: number; release?: number; sweep?: boolean; pan?: number } = {},
  ) {
    const random = mulberry32(seed);
    const start = Math.max(0, Math.floor(startSec * SAMPLE_RATE));
    const count = Math.max(1, Math.floor(durationSec * SAMPLE_RATE));
    const end = Math.min(this.left.length, start + count);
    const attack = options.attack ?? durationSec * 0.25;
    const release = options.release ?? durationSec * 0.55;
    const pan = options.pan ?? 0;
    let low = 0;
    for (let i = start; i < end; i += 1) {
      const t = (i - start) / SAMPLE_RATE;
      let filtered = random() * 2 - 1;
      if (options.sweep) {
        const progress = (i - start) / count;
        const cutoff = 0.04 + 0.3 * Math.sin(Math.PI * progress);
        low += cutoff * (filtered - low);
        filtered = low;
      } else {
        low += 0.12 * (filtered - low);
        filtered = low;
      }
      const env =
        Math.min(1, t / Math.max(0.001, attack)) *
        Math.min(1, (durationSec - t) / Math.max(0.001, release));
      this.add(i, filtered * amp * env, pan);
    }
  }

  fadeEdges(fadeSec = 0.08) {
    const frames = Math.floor(fadeSec * SAMPLE_RATE);
    const len = this.left.length;
    for (let i = 0; i < frames && i < len; i += 1) {
      const gain = i / frames;
      this.left[i] *= gain;
      this.right[i] *= gain;
    }
    for (let i = 0; i < frames && i < len; i += 1) {
      const index = len - 1 - i;
      const gain = i / frames;
      this.left[index] *= gain;
      this.right[index] *= gain;
    }
  }

  toWav(): Buffer {
    // Gentle soft-clip safety.
    for (let i = 0; i < this.left.length; i += 1) {
      this.left[i] = Math.tanh(this.left[i] * 1.15) * 0.9;
      this.right[i] = Math.tanh(this.right[i] * 1.15) * 0.9;
    }
    const channels = 2;
    const bytesPerSample = 2;
    const dataSize = this.left.length * channels * bytesPerSample;
    const buffer = Buffer.alloc(44 + dataSize);
    buffer.write("RIFF", 0);
    buffer.writeUInt32LE(36 + dataSize, 4);
    buffer.write("WAVE", 8);
    buffer.write("fmt ", 12);
    buffer.writeUInt32LE(16, 16);
    buffer.writeUInt16LE(1, 20);
    buffer.writeUInt16LE(channels, 22);
    buffer.writeUInt32LE(SAMPLE_RATE, 24);
    buffer.writeUInt32LE(SAMPLE_RATE * channels * bytesPerSample, 28);
    buffer.writeUInt16LE(channels * bytesPerSample, 32);
    buffer.writeUInt16LE(16 * 1, 34);
    buffer.write("data", 36);
    buffer.writeUInt32LE(dataSize, 40);
    let offset = 44;
    for (let i = 0; i < this.left.length; i += 1) {
      const l = Math.max(-1, Math.min(1, this.left[i]));
      const r = Math.max(-1, Math.min(1, this.right[i]));
      buffer.writeInt16LE(Math.round(l * 32767), offset);
      buffer.writeInt16LE(Math.round(r * 32767), offset + 2);
      offset += 4;
    }
    return buffer;
  }
}

function seedFor(id: StyleId): number {
  switch (id) {
    case "billboard":
      return 0x1a2b3c;
    case "eclipse":
      return 0x2b3c4d;
    case "layercut":
      return 0x3c4d5e;
    case "afterglow":
      return 0x4d5e6f;
    case "gridlock":
      return 0x5e6f70;
    case "documentary":
      return 0x617283;
    case "newsprint":
      return 0x728394;
    case "sketchbook":
      return 0x8394a5;
    case "cinematic":
      return 0x94a5b6;
    case "retro":
      return 0xa5b6c7;
    case "explainer":
      return 0xb6c7d8;
    case "minimal":
      return 0xc7d8e9;
  }
}

/** Synthesize the complete procedural sound bed as a WAV buffer. */
export function synthesizeSoundBed(input: SoundBedInput): Buffer {
  const durationSec = Math.max(0.1, input.durationMs / 1000);
  const mix = new Mixer(input.durationMs);
  const boundaries = input.phraseStartsMs
    .map((ms) => Math.max(0, ms / 1000))
    .filter((sec) => sec < durationSec)
    .sort((a, b) => a - b);
  if (boundaries.length === 0 || boundaries[0] > 0.02) boundaries.unshift(0);
  const seed = seedFor(input.styleId);

  if (input.styleId === "billboard") {
    // Warm, confident bed: low D-minor drone + soft quarter-note pulse + sub impacts.
    const chord = [73.42, 110.0, 146.83, 174.61];
    chord.forEach((freq, index) =>
      mix.tone({
        startSec: 0,
        durationSec,
        freqStart: freq,
        amp: 0.055 / (1 + index * 0.25),
        attack: 0.8,
        release: 1.2,
        pan: (index - 1.5) * 0.22,
        harmonic: 0.25,
        curve: "soft",
      }),
    );
    const beat = 0.6667;
    for (let t = 0; t < durationSec; t += beat) {
      mix.pluck(t, 293.66, 0.032, 0.14, -0.2);
      if (Math.round(t / beat) % 2 === 1) mix.pluck(t, 220.0, 0.025, 0.18, 0.22);
    }
    for (const boundary of boundaries) {
      mix.kick(boundary, 0.3, 105, 42, 0.3);
      mix.noise(Math.max(0, boundary - 0.22), 0.34, 0.07, seed + Math.floor(boundary * 97), {
        sweep: true,
      });
      mix.pluck(boundary + 0.02, 440, 0.05, 0.12, 0.15);
    }
  } else if (input.styleId === "eclipse") {
    // Driving midnight pulse: 128 BPM sub, dark minor pad, sharp ticks.
    const chord = [65.41, 98.0, 155.56, 233.08];
    chord.forEach((freq, index) =>
      mix.tone({
        startSec: 0,
        durationSec,
        freqStart: freq,
        amp: 0.05 / (1 + index * 0.3),
        attack: 0.5,
        release: 0.9,
        pan: (index - 1.5) * 0.28,
        harmonic: 0.4,
      }),
    );
    const eighth = 0.234375;
    let step = 0;
    for (let t = 0; t < durationSec; t += eighth) {
      if (step % 2 === 0) mix.kick(t, step % 8 === 0 ? 0.34 : 0.24, 110, 45, 0.17);
      if (step % 8 === 4) mix.click(t, 0.12, 3200, 0.016, 0.3);
      if (step % 8 === 6) mix.click(t, 0.08, 1800, 0.025, -0.3);
      if (step % 4 === 2) mix.pluck(t, 130.81, 0.035, 0.09, 0.1);
      step += 1;
    }
    for (const boundary of boundaries) {
      mix.kick(boundary, 0.42, 130, 38, 0.34);
      mix.noise(Math.max(0, boundary - 0.28), 0.34, 0.09, seed + Math.floor(boundary * 131), {
        sweep: true,
      });
      mix.click(boundary, 0.18, 2600, 0.02);
    }
  } else if (input.styleId === "layercut") {
    // Editorial tech: plucked A-minor pentatonic arpeggio, soft pad, UI ticks.
    const pad = [110.0, 164.81, 220.0];
    pad.forEach((freq, index) =>
      mix.tone({
        startSec: 0,
        durationSec,
        freqStart: freq,
        amp: 0.04 / (1 + index * 0.35),
        attack: 0.9,
        release: 1.1,
        pan: (index - 1) * 0.3,
        harmonic: 0.18,
        curve: "soft",
      }),
    );
    const notes = [220.0, 261.63, 293.66, 329.63, 392.0, 329.63, 293.66, 261.63];
    const step = 0.3;
    let noteIndex = 0;
    for (let t = 0.05; t < durationSec; t += step) {
      const freq = notes[noteIndex % notes.length];
      mix.pluck(t, freq, 0.042, 0.12, ((noteIndex % 4) - 1.5) * 0.18);
      if (noteIndex % 4 === 0) mix.click(t, 0.055, 2600, 0.012, 0.12);
      noteIndex += 1;
    }
    for (const boundary of boundaries) {
      mix.kick(boundary, 0.25, 95, 46, 0.2);
      mix.click(boundary + 0.01, 0.16, 2000, 0.02, -0.1);
      mix.pluck(boundary + 0.025, 659.25, 0.075, 0.1, 0.2);
      mix.noise(Math.max(0, boundary - 0.18), 0.26, 0.055, seed + Math.floor(boundary * 71), {
        sweep: true,
      });
    }
  } else if (input.styleId === "afterglow") {
    // Warm ambient pad, slow chord shifts, soft bells and breathy transitions.
    const chords = [
      [65.41, 98.0, 130.81, 164.81, 293.66],
      [55.0, 82.41, 130.81, 164.81, 246.94],
      [73.42, 110.0, 146.83, 220.0, 329.63],
    ];
    const segment = Math.max(6, durationSec / 2.4);
    for (let start = 0, index = 0; start < durationSec; start += segment, index += 1) {
      const chord = chords[index % chords.length];
      const len = Math.min(segment + 1.4, durationSec - start);
      chord.forEach((freq, chordIndex) =>
        mix.tone({
          startSec: start,
          durationSec: len,
          freqStart: freq,
          amp: 0.06 / (1 + chordIndex * 0.28),
          attack: Math.min(1.6, len * 0.4),
          release: Math.min(2.0, len * 0.45),
          pan: (chordIndex - 2) * 0.24,
          harmonic: 0.22,
          curve: "soft",
        }),
      );
    }
    mix.noise(0, durationSec, 0.012, seed, { attack: 0.6, release: 0.6 });
    for (const boundary of boundaries) {
      mix.noise(Math.max(0, boundary - 0.35), 0.75, 0.075, seed + Math.floor(boundary * 53), {
        sweep: true,
        attack: 0.3,
        release: 0.4,
      });
      mix.pluck(boundary + 0.02, 523.25, 0.065, 0.3, 0.18);
      mix.pluck(boundary + 0.06, 659.25, 0.04, 0.34, -0.18);
    }
  } else if (input.styleId === "documentary") {
    // Low archival drone, sparse cello-like swells and restrained impacts.
    [55.0, 82.41, 110.0, 164.81].forEach((freq, index) =>
      mix.tone({
        startSec: 0,
        durationSec,
        freqStart: freq,
        amp: 0.052 / (1 + index * 0.32),
        attack: 1.6,
        release: 2.0,
        pan: (index - 1.5) * 0.22,
        harmonic: 0.22,
        curve: "soft",
      }),
    );
    mix.noise(0, durationSec, 0.014, seed, { attack: 0.9, release: 1.1 });
    for (let t = 1.2; t < durationSec; t += 3.6) {
      mix.tone({
        startSec: t,
        durationSec: Math.min(2.8, durationSec - t),
        freqStart: 146.83,
        amp: 0.032,
        attack: 0.9,
        release: 1.2,
        pan: -0.18,
        harmonic: 0.18,
        curve: "soft",
      });
    }
    for (const boundary of boundaries) {
      mix.kick(boundary, 0.24, 82, 36, 0.45);
      mix.noise(boundary, 0.22, 0.035, seed + Math.floor(boundary * 43), {
        attack: 0.01,
        release: 0.18,
      });
      mix.pluck(boundary + 0.03, 293.66, 0.035, 0.42, 0.22);
    }
  } else if (input.styleId === "newsprint") {
    // Press-room rhythm: dry typewriter clicks, brass-like stabs, tight hits.
    const beat = 0.5;
    let step = 0;
    for (let t = 0; t < durationSec; t += beat / 2) {
      if (step % 2 === 0) {
        mix.click(t, 0.15, 2100 + (step % 4) * 220, 0.016, step % 4 === 0 ? -0.22 : 0.22);
      } else {
        mix.click(t, 0.07, 3400, 0.01, 0.08);
      }
      if (step % 8 === 0) mix.kick(t, 0.3, 105, 48, 0.16);
      if (step % 8 === 4) mix.noise(t, 0.09, 0.11, seed + step, { attack: 0.003, release: 0.07 });
      step += 1;
    }
    for (let t = 0; t < durationSec; t += 2) {
      mix.pluck(t + 0.25, 246.94, 0.035, 0.13, -0.2);
      mix.pluck(t + 0.5, 293.66, 0.028, 0.12, 0.2);
    }
    for (const boundary of boundaries) {
      mix.kick(boundary, 0.36, 120, 42, 0.2);
      mix.click(boundary, 0.2, 1800, 0.02);
      mix.noise(Math.max(0, boundary - 0.1), 0.16, 0.06, seed + Math.floor(boundary * 59), {
        attack: 0.004,
        release: 0.12,
      });
    }
  } else if (input.styleId === "sketchbook") {
    // Warm plucked notes, pencil taps and a light paper-page texture.
    [110.0, 164.81, 220.0].forEach((freq, index) =>
      mix.tone({
        startSec: 0,
        durationSec,
        freqStart: freq,
        amp: 0.025 / (1 + index * 0.3),
        attack: 1.1,
        release: 1.4,
        pan: (index - 1) * 0.28,
        harmonic: 0.12,
        curve: "soft",
      }),
    );
    const notes = [261.63, 293.66, 329.63, 392.0, 440.0, 392.0, 329.63, 293.66];
    const step = 0.42;
    let noteIndex = 0;
    for (let t = 0.1; t < durationSec; t += step) {
      mix.pluck(t, notes[noteIndex % notes.length], 0.04, 0.2, ((noteIndex % 3) - 1) * 0.22);
      if (noteIndex % 3 === 0) mix.click(t, 0.035, 1250, 0.024, 0.1);
      noteIndex += 1;
    }
    mix.noise(0, durationSec, 0.012, seed, { attack: 0.7, release: 0.8 });
    for (const boundary of boundaries) {
      mix.click(boundary, 0.13, 900, 0.03, -0.1);
      mix.pluck(boundary + 0.04, 523.25, 0.055, 0.22, 0.18);
      mix.noise(Math.max(0, boundary - 0.08), 0.2, 0.035, seed + Math.floor(boundary * 67), {
        sweep: true,
        attack: 0.04,
        release: 0.16,
      });
    }
  } else if (input.styleId === "cinematic") {
    // Low braams, wide fifth drones, wind and sparse sub drops.
    [36.71, 73.42, 110.0].forEach((freq, index) =>
      mix.tone({
        startSec: 0,
        durationSec,
        freqStart: freq,
        amp: 0.06 / (1 + index * 0.35),
        attack: 1.8,
        release: 2.2,
        pan: (index - 1) * 0.3,
        harmonic: 0.38,
        curve: "soft",
      }),
    );
    mix.noise(0, durationSec, 0.02, seed, { attack: 1.2, release: 1.4 });
    for (let t = 0.8; t < durationSec; t += 4.2) {
      mix.tone({
        startSec: t,
        durationSec: Math.min(2.6, durationSec - t),
        freqStart: 55.0,
        freqEnd: 36.71,
        amp: 0.075,
        attack: 0.35,
        release: 1.3,
        pan: 0.1,
        harmonic: 0.5,
      });
    }
    for (const boundary of boundaries) {
      mix.kick(boundary, 0.34, 88, 32, 0.5);
      mix.noise(Math.max(0, boundary - 0.4), 0.9, 0.05, seed + Math.floor(boundary * 73), {
        sweep: true,
        attack: 0.3,
        release: 0.5,
      });
      mix.pluck(boundary + 0.04, 146.83, 0.055, 0.38, -0.24);
    }
  } else if (input.styleId === "retro") {
    // VHS synth arpeggio, gated kick/snare and tape hiss.
    mix.noise(0, durationSec, 0.025, seed, { attack: 0.3, release: 0.4 });
    const arp = [110.0, 164.81, 220.0, 329.63, 440.0, 329.63, 220.0, 164.81];
    const sixteenth = 0.15;
    let step = 0;
    for (let t = 0; t < durationSec; t += sixteenth) {
      mix.pluck(t, arp[step % arp.length], step % 4 === 0 ? 0.058 : 0.04, 0.07, step % 2 === 0 ? -0.28 : 0.28);
      if (step % 4 === 0) mix.kick(t, 0.32, 125, 44, 0.15);
      if (step % 8 === 4) mix.noise(t, 0.08, 0.13, seed + step, { attack: 0.002, release: 0.06 });
      if (step % 2 === 1) mix.click(t, 0.055, 3200, 0.01, 0.25);
      step += 1;
    }
    for (let t = 0; t < durationSec; t += 1.6) {
      mix.tone({
        startSec: t,
        durationSec: Math.min(1.5, durationSec - t),
        freqStart: 55.0,
        amp: 0.08,
        attack: 0.08,
        release: 0.3,
        harmonic: 0.4,
      });
    }
    for (const boundary of boundaries) {
      mix.kick(boundary, 0.38, 140, 38, 0.28);
      mix.noise(Math.max(0, boundary - 0.12), 0.24, 0.09, seed + Math.floor(boundary * 79), {
        sweep: true,
        attack: 0.008,
        release: 0.18,
      });
      mix.click(boundary, 0.16, 2600, 0.02, -0.2);
    }
  } else if (input.styleId === "explainer") {
    // Friendly marimba plucks, UI ticks and an optimistic light pulse.
    const pattern = [261.63, 329.63, 392.0, 329.63, 440.0, 392.0, 329.63, 293.66];
    const step = 0.25;
    let index = 0;
    for (let t = 0.05; t < durationSec; t += step) {
      if (index % 2 === 0) {
        mix.pluck(t, pattern[(index / 2) % pattern.length], 0.045, 0.14, ((index % 4) - 1.5) * 0.18);
      }
      if (index % 4 === 0) mix.click(t, 0.065, 2800, 0.012, 0.16);
      if (index % 8 === 0) mix.kick(t, 0.2, 95, 48, 0.16);
      index += 1;
    }
    [130.81, 196.0].forEach((freq, i) =>
      mix.tone({
        startSec: 0,
        durationSec,
        freqStart: freq,
        amp: 0.032 / (1 + i * 0.3),
        attack: 0.8,
        release: 1.0,
        pan: (i - 0.5) * 0.24,
        harmonic: 0.16,
        curve: "soft",
      }),
    );
    for (const boundary of boundaries) {
      mix.click(boundary, 0.16, 2200, 0.02, -0.12);
      mix.pluck(boundary + 0.02, 659.25, 0.07, 0.16, 0.2);
      mix.kick(boundary, 0.22, 100, 48, 0.16);
    }
  } else if (input.styleId === "minimal") {
    // Quiet sine air, felt ticks and sparse soft bells.
    [98.0, 146.83, 196.0].forEach((freq, index) =>
      mix.tone({
        startSec: 0,
        durationSec,
        freqStart: freq,
        amp: 0.032 / (1 + index * 0.35),
        attack: 1.8,
        release: 2.2,
        pan: (index - 1) * 0.22,
        harmonic: 0.08,
        curve: "soft",
      }),
    );
    mix.noise(0, durationSec, 0.008, seed, { attack: 1.0, release: 1.2 });
    for (let t = 1.4; t < durationSec; t += 2.8) {
      mix.click(t, 0.035, 1500, 0.028, 0.12);
      mix.pluck(t + 0.02, 440.0, 0.025, 0.42, -0.16);
    }
    for (const boundary of boundaries) {
      mix.click(boundary, 0.09, 1100, 0.03, 0);
      mix.pluck(boundary + 0.05, 587.33, 0.035, 0.5, 0.18);
    }
  } else {
    // Gridlock: dry mechanical clicks, muted thump, no lush wash.
    const beat = 0.54545;
    let tick = 0;
    for (let t = 0; t < durationSec; t += beat) {
      mix.click(t, 0.12, tick % 2 === 0 ? 1900 : 2600, 0.018, tick % 2 === 0 ? -0.25 : 0.25);
      if (tick % 4 === 0) mix.kick(t, 0.28, 100, 48, 0.16);
      if (tick % 4 === 2) mix.click(t + beat / 2, 0.07, 3200, 0.012, 0.1);
      tick += 1;
    }
    for (const boundary of boundaries) {
      mix.kick(boundary, 0.32, 120, 44, 0.18);
      mix.click(boundary, 0.2, 1500, 0.02, 0);
      mix.noise(boundary, 0.08, 0.1, seed + Math.floor(boundary * 37), {
        attack: 0.002,
        release: 0.05,
      });
    }
  }

  mix.fadeEdges(0.06);
  return mix.toWav();
}

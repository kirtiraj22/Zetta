import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import type { Transcript } from "@/features/rendering/contracts";
import type { AutoReelBeatMap } from "@/features/auto-reel/contracts";
import { buildAutoReelPlan } from "@/features/auto-reel/planner";
import { resolveFfmpeg } from "../../ffmpeg";
import { analyzeMusicFile, AutoReelMusicError } from "./music";
import { synthesizeAutoReelSfx } from "./sfx";
import { inspectAutoReelOutput } from "./inspect";

const execFileAsync = promisify(execFile);

let tempDir = "";
let ffmpegPath = "";

function makeTranscript(): Transcript {
  const sentences = [
    "Good teachers bring out the best in students.",
    "My name is Asha, and I am a proud member of the science club for three years.",
    "My curiosity in physics and mathematics gradually increased my understanding and confidence.",
    "I managed to score 87 percent in my final exam.",
    "It helped me a lot and I believe my thinking ability improved.",
  ];
  let cursor = 0;
  return {
    language: "en",
    model: "fixture",
    segments: sentences.map((text, sentenceIndex) => {
      const words = text.split(/\s+/).map((token) => {
        const startMs = cursor;
        const endMs = startMs + 250;
        cursor = endMs + 35;
        return { text: token, startMs, endMs };
      });
      const startMs = words[0].startMs;
      const endMs = words[words.length - 1].endMs;
      cursor = endMs + 520;
      return { id: `seg-${sentenceIndex + 1}`, text, startMs, endMs, words };
    }),
  };
}

const BEAT_MAP: AutoReelBeatMap = {
  source: "music",
  bpm: 120,
  beatMs: 500,
  beatsMs: Array.from({ length: 80 }, (_, index) => index * 500),
  strongBeatsMs: Array.from({ length: 80 }, (_, index) => index * 500).filter(
    (_, index) => index % 4 === 0,
  ),
  onsetsMs: Array.from({ length: 80 }, (_, index) => index * 500),
  meanEnergy: 0.2,
  peakEnergy: 0.6,
  durationMs: 45_000,
  notes: ["Synthetic 120 BPM click grid."],
};

function makeClickWav(sampleRate: number, durationSec: number, clickEverySec = 0.5): Buffer {
  const sampleCount = Math.round(sampleRate * durationSec);
  const buffer = Buffer.alloc(44 + sampleCount * 2);
  buffer.write("RIFF", 0);
  buffer.writeUInt32LE(36 + sampleCount * 2, 4);
  buffer.write("WAVE", 8);
  buffer.write("fmt ", 12);
  buffer.writeUInt32LE(16, 16);
  buffer.writeUInt16LE(1, 20);
  buffer.writeUInt16LE(1, 22);
  buffer.writeUInt32LE(sampleRate, 24);
  buffer.writeUInt32LE(sampleRate * 2, 28);
  buffer.writeUInt16LE(2, 32);
  buffer.writeUInt16LE(16, 34);
  buffer.write("data", 36);
  buffer.writeUInt32LE(sampleCount * 2, 40);
  const clickSamples = Math.round(sampleRate * 0.06);
  for (let index = 0; index < sampleCount; index += 1) {
    let value = 0;
    const t = index / sampleRate;
    const sinceClick = t % clickEverySec;
    const offset = Math.round(sinceClick * sampleRate);
    if (offset < clickSamples) {
      const local = offset / sampleRate;
      const decay = Math.exp(-local * 55);
      value =
        0.6 *
        decay *
        (Math.sin(2 * Math.PI * 1100 * local) +
          0.4 * Math.sin(2 * Math.PI * 220 * local) +
          0.25 * Math.sin(offset * 12.9898));
    }
    buffer.writeInt16LE(Math.max(-32767, Math.min(32767, Math.round(value * 32767))), 44 + index * 2);
  }
  return buffer;
}

beforeAll(async () => {
  await mkdir("/tmp/opencode", { recursive: true });
  tempDir = await mkdtemp(path.join("/tmp/opencode", "zetta-auto-reel-server-"));
  const resolved = resolveFfmpeg();
  if (!resolved.available || !resolved.path) throw new Error("Bundled FFmpeg is required.");
  ffmpegPath = resolved.path;
}, 30_000);

afterAll(async () => {
  await rm(tempDir, { recursive: true, force: true });
});

describe("Auto Reel server helpers", () => {
  it("decodes supplied music locally and detects its real beat grid", async () => {
    const musicPath = path.join(tempDir, "click-track.wav");
    await writeFile(musicPath, makeClickWav(22_050, 6));
    const map = await analyzeMusicFile({ ffmpegPath, musicPath, workDir: tempDir });
    expect(map.source).toBe("music");
    expect(map.bpm).not.toBeNull();
    expect(map.bpm ?? 0).toBeGreaterThan(115);
    expect(map.bpm ?? 0).toBeLessThan(125);
    expect(map.beatMs ?? 0).toBeGreaterThan(480);
    expect(map.beatMs ?? 0).toBeLessThan(520);
    expect(map.beatsMs.length).toBeGreaterThan(6);
    expect(map.onsetsMs.length).toBeGreaterThan(2);
    expect(map.durationMs).toBeGreaterThan(5800);
    expect(map.notes.join(" ")).toContain("BPM");
  });

  it("rejects undecodable or too-short supplied music with a clear AutoReelMusicError", async () => {
    const invalidPath = path.join(tempDir, "not-audio.wav");
    await writeFile(invalidPath, "plain text, not audio");
    await expect(
      analyzeMusicFile({ ffmpegPath, musicPath: invalidPath, workDir: tempDir }),
    ).rejects.toBeInstanceOf(AutoReelMusicError);

    const shortPath = path.join(tempDir, "too-short.wav");
    await writeFile(shortPath, makeClickWav(22_050, 0.4));
    await expect(
      analyzeMusicFile({ ffmpegPath, musicPath: shortPath, workDir: tempDir }),
    ).rejects.toThrow(/less than one second/i);
  });

  it("synthesizes deterministic, bounded SFX beds for both no-music and music modes", async () => {
    const transcript = makeTranscript();
    const noMusicPlan = buildAutoReelPlan({
      transcript,
      sourceName: "talk.mp4",
      sourceDurationMs: 25_000,
      brief: "Calm editorial",
    });
    const musicPlan = buildAutoReelPlan({
      transcript,
      sourceName: "talk.mp4",
      sourceDurationMs: 25_000,
      brief: "Cool midnight",
      beatMap: BEAT_MAP,
      musicFileName: "track.mp3",
    });
    expect(noMusicPlan.soundMode).toBe("sound-design");
    expect(musicPlan.soundMode).toBe("music+sfx");

    const noMusicPath = path.join(tempDir, "sfx-no-music.wav");
    const noMusicAgainPath = path.join(tempDir, "sfx-no-music-again.wav");
    const first = await synthesizeAutoReelSfx({ plan: noMusicPlan, outPath: noMusicPath });
    await synthesizeAutoReelSfx({ plan: noMusicPlan, outPath: noMusicAgainPath });
    expect(first).toMatchObject({
      path: noMusicPath,
      durationMs: noMusicPlan.durationMs,
      cueCount: noMusicPlan.cues.length,
      bedIncluded: true,
    });
    expect(first.peak).toBeGreaterThan(0);
    expect(first.peak).toBeLessThanOrEqual(0.86);
    expect(first.rms).toBeGreaterThan(0);
    const wavA = await readFile(noMusicPath);
    const wavB = await readFile(noMusicAgainPath);
    expect(wavA.subarray(0, 4).toString("ascii")).toBe("RIFF");
    expect(wavA.subarray(8, 12).toString("ascii")).toBe("WAVE");
    expect(wavA.equals(wavB)).toBe(true);

    const musicPath = path.join(tempDir, "sfx-music.wav");
    const musicSfx = await synthesizeAutoReelSfx({ plan: musicPlan, outPath: musicPath });
    expect(musicSfx.bedIncluded).toBe(false);
    expect(musicSfx.cueCount).toBe(musicPlan.cues.length);
    expect(musicSfx.peak).toBeGreaterThan(0);
    expect(musicSfx.peak).toBeLessThanOrEqual(0.86);
  });

  it("inspects a real encoded output for specs, sync, decode, loudness and frame content", async () => {
    const outputPath = path.join(tempDir, "inspect-sample.mp4");
    await execFileAsync(
      ffmpegPath,
      [
        "-hide_banner",
        "-loglevel",
        "error",
        "-y",
        "-f",
        "lavfi",
        "-i",
        "testsrc2=size=360x640:rate=30:duration=1.2",
        "-f",
        "lavfi",
        "-i",
        "sine=frequency=440:duration=1.2",
        "-af",
        "volume=1.5,alimiter=limit=0.8",
        "-c:v",
        "libx264",
        "-preset",
        "ultrafast",
        "-pix_fmt",
        "yuv420p",
        "-r",
        "30",
        "-c:a",
        "aac",
        "-b:a",
        "128k",
        "-ar",
        "48000",
        "-ac",
        "2",
        "-t",
        "1.2",
        outputPath,
      ],
      { maxBuffer: 8 * 1024 * 1024 },
    );

    const built = buildAutoReelPlan({
      transcript: makeTranscript(),
      sourceName: "talk.mp4",
      sourceDurationMs: 25_000,
    });
    const plan = {
      ...built,
      width: 360,
      height: 640,
      durationMs: 1200,
      shots: [{ ...built.shots[0], startMs: 0, endMs: 1200, transitionIn: null }],
    };
    const report = await inspectAutoReelOutput({
      ffmpegPath,
      filePath: outputPath,
      plan,
      tempDir: path.join(tempDir, "inspect-work"),
    });
    expect(report.passed).toBe(true);
    expect(report.decodeOk).toBe(true);
    expect(report.width).toBe(360);
    expect(report.height).toBe(640);
    expect(report.fps).toBe(30);
    expect(report.videoCodec).toContain("264");
    expect(report.audioCodec).toContain("aac");
    expect(report.hasAudio).toBe(true);
    expect(report.loudness.meanDb).toBeGreaterThanOrEqual(-20);
    expect(report.loudness.meanDb).toBeLessThanOrEqual(-13);
    expect(report.loudness.clipDetected).toBe(false);
    expect(report.blackSegments).toEqual([]);
    expect(report.sampledFrames.length).toBeGreaterThan(0);
    expect(report.checks.every((check) => check.passed)).toBe(true);
    expect(report.issues.filter((issue) => issue.severity === "error")).toEqual([]);
  }, 30_000);
});

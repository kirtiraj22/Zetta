/**
 * Local supplied-music beat analysis for Auto Reel.
 *
 * Decodes audio with bundled FFmpeg to mono 22.05 kHz PCM in a workspace temp
 * file, then runs the shared spectral-flux / autocorrelation detector. No
 * network or paid service is involved.
 */

import { readFile, rm } from "node:fs/promises";
import path from "node:path";
import type { AutoReelBeatMap } from "@/features/auto-reel/contracts";
import {
  analyzeBeatPcm,
  EMPTY_BEAT_MAP,
  pcm16ToFloat32,
} from "@/features/auto-reel/beat-detect";
import { runProcess } from "../../run-process";

const ANALYSIS_SAMPLE_RATE = 22_050;
const MAX_ANALYSIS_MS = 90_000;

export class AutoReelMusicError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "AutoReelMusicError";
  }
}

export async function analyzeMusicFile({
  ffmpegPath,
  musicPath,
  workDir,
  signal,
}: {
  ffmpegPath: string;
  musicPath: string;
  workDir: string;
  signal?: AbortSignal;
}): Promise<AutoReelBeatMap> {
  const pcmPath = path.join(workDir, "music-analysis.pcm");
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
        musicPath,
        "-t",
        String(MAX_ANALYSIS_MS / 1000),
        "-vn",
        "-ac",
        "1",
        "-ar",
        String(ANALYSIS_SAMPLE_RATE),
        "-f",
        "s16le",
        pcmPath,
      ],
      { signal },
    );
    if (result.code !== 0) {
      const tail = result.stderr.trim().split(/\r?\n/).slice(-3).join(" · ");
      throw new AutoReelMusicError(
        `Could not decode the supplied music with FFmpeg${tail ? `: ${tail}` : "."}`,
      );
    }
    const bytes = await readFile(pcmPath);
    if (bytes.byteLength < 2 * ANALYSIS_SAMPLE_RATE) {
      throw new AutoReelMusicError("The supplied music file produced less than one second of audio.");
    }
    const samples = pcm16ToFloat32(new Uint8Array(bytes.buffer, bytes.byteOffset, bytes.byteLength));
    const durationMs = Math.round((samples.length / ANALYSIS_SAMPLE_RATE) * 1000);
    const map = analyzeBeatPcm({
      samples,
      sampleRate: ANALYSIS_SAMPLE_RATE,
      durationMs,
    });
    if (map.source === "none") return { ...EMPTY_BEAT_MAP, source: "music", notes: map.notes };
    return map;
  } catch (error) {
    if (error instanceof AutoReelMusicError) throw error;
    throw new AutoReelMusicError(
      error instanceof Error ? error.message : "The supplied music could not be analysed.",
    );
  } finally {
    await rm(pcmPath, { force: true }).catch(() => undefined);
  }
}

import { readFile } from "node:fs/promises";
import path from "node:path";
import type { Transcript } from "@/features/rendering/contracts";
import {
  parseWhisperCliJson,
  WhisperTranscriptParseError,
} from "@/features/processing/whisper-json";
import { isAbortError, runProcess } from "./run-process";

export class WhisperCliError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "WhisperCliError";
  }
}

function lastMeaningfulLine(output: string): string {
  const lines = output
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(
      (line) =>
        Boolean(line) &&
        !/^progress\s*=/i.test(line) &&
        !/^whisper_.*progress/i.test(line),
    );
  const line = lines[lines.length - 1] ?? "";
  return line.length > 240 ? `${line.slice(0, 237)}…` : line;
}

export interface WhisperCliOptions {
  binaryPath: string;
  modelPath: string;
  modelId: string;
  wavPath: string;
  workDir: string;
  language: string;
  threads: number;
  signal: AbortSignal;
  onProgress?: (progress: number) => void;
}

/**
 * Run the local whisper.cpp CLI for one extracted WAV file.
 * Always uses CPU-only (`-ng`), one split-on-word entry per word (`-ml 1 -sow`)
 * and full JSON (`-ojf`) so the parser can recover word-level timing.
 */
export async function transcribeWavWithWhisperCli(
  options: WhisperCliOptions,
): Promise<Transcript> {
  const outputPrefix = path.join(options.workDir, "whisper-result");
  let lastPercent = -1;

  const onChunk = (chunk: string) => {
    const pattern = /progress\s*=\s*(\d+(?:\.\d+)?)\s*%/gi;
    let match: RegExpExecArray | null;
    while ((match = pattern.exec(chunk)) !== null) {
      const value = Number.parseFloat(match[1]);
      if (!Number.isFinite(value)) continue;
      const percent = Math.max(0, Math.min(100, Math.round(value)));
      if (percent > lastPercent) {
        lastPercent = percent;
        options.onProgress?.(percent / 100);
      }
    }
  };

  let result: Awaited<ReturnType<typeof runProcess>>;
  try {
    result = await runProcess(
      options.binaryPath,
      [
        "-m",
        options.modelPath,
        "-f",
        options.wavPath,
        "-l",
        options.language,
        "-ml",
        "1",
        "-sow",
        "-ng",
        "-t",
        String(options.threads),
        "-pp",
        "-ojf",
        "-of",
        outputPrefix,
      ],
      {
        cwd: path.dirname(options.binaryPath),
        signal: options.signal,
        onStdout: onChunk,
        onStderr: onChunk,
      },
    );
  } catch (error) {
    if (isAbortError(error) || options.signal.aborted) throw error;
    throw new WhisperCliError(
      error instanceof Error
        ? `Could not start whisper-cli: ${error.message}`
        : "Could not start whisper-cli.",
    );
  }

  if (result.code !== 0) {
    const detail = lastMeaningfulLine(result.stderr || result.stdout);
    throw new WhisperCliError(
      detail
        ? `Local transcription failed: ${detail}`
        : `Local transcription exited with code ${result.code}.`,
    );
  }

  let raw: string;
  try {
    raw = await readFile(`${outputPrefix}.json`, "utf8");
  } catch {
    throw new WhisperCliError(
      "Whisper finished without writing a transcript file. The whisper-cli version may be incompatible.",
    );
  }

  try {
    return parseWhisperCliJson(raw, {
      model: options.modelId,
      languageFallback: options.language,
    });
  } catch (error) {
    if (error instanceof WhisperTranscriptParseError) {
      throw new WhisperCliError(error.message);
    }
    throw new WhisperCliError("Whisper returned an unreadable transcript.");
  }
}

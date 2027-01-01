import { mkdir, mkdtemp, open, rm } from "node:fs/promises";
import path from "node:path";
import type {
  TranscriptionErrorCode,
  TranscriptionStreamEvent,
} from "@/features/processing/contracts";
import type { Transcript } from "@/features/rendering/contracts";
import { AudioExtractionError, extractAudioToWav } from "./ffmpeg";
import { ensureDataDir, getTempDir } from "./paths";
import { getTranscriptionRuntimeStatus } from "./runtime";
import { isAbortError, ProcessAbortError } from "./run-process";
import {
  transcribeWavWithWhisperCli,
  WhisperCliError,
} from "./whisper-cli";

/** Upper bound for a local source clip streamed to the transcription route. */
export const MAX_SOURCE_BYTES = 1024 * 1024 * 1024;

export class TranscriptionRunError extends Error {
  readonly code: TranscriptionErrorCode;

  constructor(code: TranscriptionErrorCode, message: string) {
    super(message);
    this.name = "TranscriptionRunError";
    this.code = code;
  }
}

export function sanitizeSourceName(raw: string | null | undefined): string {
  const base = (raw ?? "").split(/[\\/]/).pop()?.trim() || "clip";
  const cleaned = base.replace(/[\u0000-\u001f\u007f]/g, "").slice(0, 160);
  return cleaned || "clip";
}

function sourceExtension(fileName: string): string | null {
  const match = /\.([a-zA-Z0-9]{1,8})$/.exec(fileName);
  return match ? match[1].toLowerCase() : null;
}

async function streamBodyToFile({
  body,
  destination,
  contentLength,
  signal,
}: {
  body: ReadableStream<Uint8Array> | null;
  destination: string;
  contentLength: number | null;
  signal: AbortSignal;
}): Promise<number> {
  if (!body) {
    throw new TranscriptionRunError("empty-source", "No clip data was received.");
  }
  if (contentLength !== null && contentLength > MAX_SOURCE_BYTES) {
    throw new TranscriptionRunError(
      "source-too-large",
      `This clip is larger than the ${Math.round(MAX_SOURCE_BYTES / (1024 * 1024))} MB local transcription limit.`,
    );
  }
  if (signal.aborted) throw new ProcessAbortError();

  const reader = body.getReader();
  const handle = await open(destination, "w");
  let received = 0;
  try {
    while (true) {
      if (signal.aborted) {
        await reader.cancel().catch(() => undefined);
        throw new ProcessAbortError();
      }
      const { done, value } = await reader.read();
      if (done) break;
      if (!value || value.byteLength === 0) continue;
      received += value.byteLength;
      if (received > MAX_SOURCE_BYTES) {
        await reader.cancel().catch(() => undefined);
        throw new TranscriptionRunError(
          "source-too-large",
          `This clip is larger than the ${Math.round(MAX_SOURCE_BYTES / (1024 * 1024))} MB local transcription limit.`,
        );
      }
      let offset = 0;
      while (offset < value.byteLength) {
        const { bytesWritten } = await handle.write(
          value,
          offset,
          value.byteLength - offset,
          null,
        );
        if (bytesWritten <= 0) {
          throw new TranscriptionRunError(
            "unknown",
            "Could not save the clip to local temporary storage.",
          );
        }
        offset += bytesWritten;
      }
    }
  } catch (error) {
    if (isAbortError(error) || signal.aborted) throw new ProcessAbortError();
    if (error instanceof TranscriptionRunError) throw error;
    throw new TranscriptionRunError(
      "empty-source",
      "The clip upload to the local processor was interrupted.",
    );
  } finally {
    await handle.close().catch(() => undefined);
  }

  if (received === 0) {
    throw new TranscriptionRunError("empty-source", "The imported clip was empty.");
  }
  return received;
}

function classifyFailure(error: unknown): {
  code: TranscriptionErrorCode;
  message: string;
  includeRuntime: boolean;
} {
  if (error instanceof TranscriptionRunError) {
    return {
      code: error.code,
      message: error.message,
      includeRuntime: error.code === "runtime-not-ready",
    };
  }
  if (error instanceof AudioExtractionError) {
    return { code: error.code, message: error.message, includeRuntime: false };
  }
  if (error instanceof WhisperCliError) {
    return {
      code: "transcription-failed",
      message: error.message,
      includeRuntime: true,
    };
  }
  if (error instanceof ProcessAbortError || isAbortError(error)) {
    return {
      code: "cancelled",
      message: "Transcription was cancelled.",
      includeRuntime: false,
    };
  }
  return {
    code: "unknown",
    message: "Local transcription failed unexpectedly. Check the clip and try again.",
    includeRuntime: false,
  };
}

/**
 * Transcribe a file already on this machine (workspace media or a project
 * asset) through the same local FFmpeg -> whisper.cpp CPU pipeline.
 */
export async function transcribeLocalFile({
  inputPath,
  signal,
  onProgress,
}: {
  inputPath: string;
  signal: AbortSignal;
  onProgress?: (progress: number) => void;
}): Promise<Transcript> {
  if (signal.aborted) throw new ProcessAbortError();
  const status = getTranscriptionRuntimeStatus();
  if (!status.ready) {
    throw new TranscriptionRunError(
      "runtime-not-ready",
      status.issues[0]?.message ?? "Local transcription is not set up yet.",
    );
  }
  const tempRoot = await ensureDataDir(getTempDir());
  const workDir = await mkdtemp(path.join(tempRoot, "transcribe-"));
  try {
    const wavPath = path.join(workDir, "audio-16k.wav");
    await extractAudioToWav({
      ffmpegPath: status.ffmpeg.path as string,
      inputPath,
      outputPath: wavPath,
      signal,
    });
    const transcript = await transcribeWavWithWhisperCli({
      binaryPath: status.whisper.binary.path as string,
      modelPath: status.whisper.model.path as string,
      modelId: status.whisper.model.id,
      wavPath,
      workDir,
      language: status.whisper.language,
      threads: status.whisper.threads,
      signal,
      onProgress: (progress) => onProgress?.(Math.min(1, Math.max(0, progress))),
    });
    const wordCount = transcript.segments.reduce(
      (sum, segment) => sum + segment.words.length,
      0,
    );
    if (wordCount === 0) {
      throw new TranscriptionRunError(
        "no-speech",
        "No speech was detected in this clip. Try a clip with clearer speech.",
      );
    }
    return transcript;
  } finally {
    await rm(workDir, { recursive: true, force: true }).catch(() => undefined);
  }
}

/**
 * Run the full local-only pipeline for one uploaded clip:
 * stream to a temp file -> FFmpeg 16 kHz mono WAV -> whisper.cpp JSON ->
 * Transcript (real word timestamps) -> cleanup.
 */
export async function runLocalTranscription({
  body,
  fileName,
  contentLength,
  signal,
  emit,
}: {
  body: ReadableStream<Uint8Array> | null;
  fileName: string | null;
  contentLength: number | null;
  signal: AbortSignal;
  emit: (event: TranscriptionStreamEvent) => void;
}): Promise<void> {
  const startedAt = Date.now();
  let workDir: string | null = null;

  try {
    if (signal.aborted) throw new ProcessAbortError();

    const status = getTranscriptionRuntimeStatus();
    if (!status.ready) {
      throw new TranscriptionRunError(
        "runtime-not-ready",
        status.issues[0]?.message ?? "Local transcription is not set up yet.",
      );
    }

    const sourceName = sanitizeSourceName(fileName);
    const extension = sourceExtension(sourceName);
    const tempRoot = await ensureDataDir(getTempDir());
    workDir = await mkdtemp(path.join(tempRoot, "job-"));
    await mkdir(workDir, { recursive: true });
    const inputPath = path.join(
      /* turbopackIgnore: true */ workDir,
      extension ? `source.${extension}` : "source",
    );
    const wavPath = path.join(workDir, "audio-16k.wav");

    emit({
      type: "stage",
      stage: "preparing",
      message: "Receiving the clip for local analysis…",
    });
    emit({ type: "progress", progress: 0.02 });

    await streamBodyToFile({
      body,
      destination: inputPath,
      contentLength,
      signal,
    });
    emit({ type: "progress", progress: 0.06 });

    emit({
      type: "stage",
      stage: "extracting-audio",
      message: "Extracting speech audio locally with FFmpeg…",
    });
    try {
      await extractAudioToWav({
        ffmpegPath: status.ffmpeg.path as string,
        inputPath,
        outputPath: wavPath,
        signal,
      });
    } catch (error) {
      if (isAbortError(error) || signal.aborted) throw new ProcessAbortError();
      throw error;
    }
    emit({ type: "progress", progress: 0.14 });

    emit({
      type: "stage",
      stage: "transcribing",
      message: `Transcribing locally with whisper.cpp (${status.whisper.model.id})…`,
    });
    const transcript = await transcribeWavWithWhisperCli({
      binaryPath: status.whisper.binary.path as string,
      modelPath: status.whisper.model.path as string,
      modelId: status.whisper.model.id,
      wavPath,
      workDir,
      language: status.whisper.language,
      threads: status.whisper.threads,
      signal,
      onProgress: (progress) => {
        emit({
          type: "progress",
          progress: Math.min(0.97, 0.16 + progress * 0.8),
        });
      },
    });

    const wordCount = transcript.segments.reduce(
      (sum, segment) => sum + segment.words.length,
      0,
    );
    if (wordCount === 0) {
      throw new TranscriptionRunError(
        "no-speech",
        "No speech was detected in this clip. Try a clip with clearer speech.",
      );
    }

    emit({ type: "progress", progress: 0.98 });
    emit({
      type: "stage",
      stage: "finalizing",
      message: "Compiling transcript and phrase timing…",
    });
    emit({
      type: "complete",
      transcript,
      meta: {
        elapsedMs: Date.now() - startedAt,
        wordCount,
        model: transcript.model,
        language: transcript.language,
        sourceName,
      },
    });
  } catch (error) {
    if (signal.aborted || isAbortError(error)) return;
    const failure = classifyFailure(error);
    if (failure.code === "cancelled") return;
    emit({
      type: "error",
      code: failure.code,
      message: failure.message,
      ...(failure.includeRuntime
        ? { runtime: getTranscriptionRuntimeStatus() }
        : {}),
    });
  } finally {
    if (workDir) {
      await rm(workDir, { recursive: true, force: true }).catch(() => undefined);
    }
  }
}

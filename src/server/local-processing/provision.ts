import { createHash, randomUUID } from "node:crypto";
import { chmod, mkdir, open, rename, rm } from "node:fs/promises";
import path from "node:path";
import type {
  LocalTranscriptionRuntimeStatus,
  SetupStreamEvent,
} from "@/features/processing/contracts";
import {
  DEFAULT_WHISPER_MODEL,
  WHISPER_ENGINE,
} from "./model-catalog";
import {
  getDataDir,
  getManagedModelPath,
  getManagedWhisperRootDir,
  getModelsDir,
  getTempDir,
  getWhisperRuntimeDir,
} from "./paths";
import { isExecutableFile } from "./ffmpeg";
import { isAbortError, runProcess } from "./run-process";
import { getTranscriptionRuntimeStatus } from "./runtime";

export class SetupError extends Error {
  readonly code: "setup-failed" | "setup-unavailable" | "setup-in-progress";

  constructor(
    code: "setup-failed" | "setup-unavailable" | "setup-in-progress",
    message: string,
  ) {
    super(message);
    this.name = "SetupError";
    this.code = code;
  }
}

const activeSetups = new Set<string>();

interface DownloadOptions {
  expectedBytes: number;
  expectedSha256: string;
  signal: AbortSignal;
  onProgress: (received: number, total: number) => void;
}

function abortError(): Error {
  const error = new Error("Download aborted");
  error.name = "AbortError";
  return error;
}

async function downloadToFile(
  url: string,
  destination: string,
  options: DownloadOptions,
): Promise<void> {
  const { expectedBytes, expectedSha256, signal, onProgress } = options;
  if (signal.aborted) throw abortError();

  await mkdir(path.dirname(destination), { recursive: true });
  const temporary = `${destination}.${randomUUID()}.part`;
  let response: Response;
  try {
    response = await fetch(url, { signal, redirect: "follow" });
  } catch (error) {
    if (signal.aborted || isAbortError(error)) throw abortError();
    throw new SetupError(
      "setup-failed",
      "Could not reach the download host. Check your network connection and try again.",
    );
  }

  if (!response.ok || !response.body) {
    throw new SetupError(
      "setup-failed",
      `Download failed with HTTP ${response.status}. Try again later.`,
    );
  }

  const hash = createHash("sha256");
  let received = 0;
  let handle: Awaited<ReturnType<typeof open>> | null = null;
  try {
    handle = await open(temporary, "w");
    const reader = response.body.getReader();
    while (true) {
      if (signal.aborted) {
        await reader.cancel().catch(() => undefined);
        throw abortError();
      }
      const { done, value } = await reader.read();
      if (done) break;
      if (!value) continue;
      received += value.byteLength;
      if (received > expectedBytes + 1024 * 1024) {
        await reader.cancel().catch(() => undefined);
        throw new SetupError(
          "setup-failed",
          "The download was larger than expected and was stopped.",
        );
      }
      hash.update(value);
      let offset = 0;
      while (offset < value.byteLength) {
        const { bytesWritten } = await handle.write(
          value,
          offset,
          value.byteLength - offset,
          null,
        );
        if (bytesWritten <= 0) {
          throw new SetupError("setup-failed", "Could not write the downloaded file to disk.");
        }
        offset += bytesWritten;
      }
      onProgress(received, expectedBytes);
    }
    await handle.close();
    handle = null;

    if (received !== expectedBytes) {
      throw new SetupError(
        "setup-failed",
        `The download was incomplete (${received} of ${expectedBytes} bytes). Try again.`,
      );
    }
    if (hash.digest("hex") !== expectedSha256) {
      throw new SetupError(
        "setup-failed",
        "The downloaded file failed its integrity check and was discarded. Try again.",
      );
    }

    await rm(destination, { force: true });
    await rename(temporary, destination);
  } catch (error) {
    if (handle) await handle.close().catch(() => undefined);
    await rm(temporary, { force: true }).catch(() => undefined);
    if (error instanceof SetupError || isAbortError(error) || signal.aborted) {
      throw error;
    }
    throw new SetupError(
      "setup-failed",
      error instanceof Error ? error.message : "The download could not be saved.",
    );
  }
}

function setupProgress(
  emit: (event: SetupStreamEvent) => void,
  stage: "engine" | "model",
  message: string,
) {
  let lastPercent = -1;
  return (received: number, total: number) => {
    const progress = total > 0 ? Math.min(1, received / total) : null;
    const percent = progress === null ? -1 : Math.floor(progress * 100);
    if (percent === lastPercent) return;
    lastPercent = percent;
    emit({
      type: "progress",
      stage,
      message,
      progress,
      receivedBytes: received,
      totalBytes: total,
    });
  };
}

/**
 * Explicitly download and verify the pinned managed whisper.cpp engine and
 * tiny.en model. Called only from POST /api/transcription/setup.
 */
export async function setupLocalTranscriptionRuntime({
  signal,
  emit,
}: {
  signal: AbortSignal;
  emit: (event: SetupStreamEvent) => void;
}): Promise<LocalTranscriptionRuntimeStatus> {
  const dataDir = getDataDir();
  if (activeSetups.has(dataDir)) {
    throw new SetupError("setup-in-progress", "Local transcription setup is already running.");
  }
  activeSetups.add(dataDir);

  try {
    const initial = getTranscriptionRuntimeStatus();
    if (initial.ready) return initial;

    const blockingIssue = initial.issues.find((issue) => issue.actionable !== "download");
    if (blockingIssue) {
      throw new SetupError("setup-unavailable", blockingIssue.message);
    }

    const engineNeeded = initial.downloads.engine.needed && initial.downloads.engine.supported;
    const modelNeeded = initial.downloads.model.needed && initial.downloads.model.supported;
    if (!engineNeeded && !modelNeeded) {
      throw new SetupError(
        "setup-unavailable",
        initial.issues[0]?.message ?? "Automatic local transcription setup is not available.",
      );
    }

    if (engineNeeded) {
      const runtimeDir = getWhisperRuntimeDir();
      await mkdir(runtimeDir, { recursive: true });
      await mkdir(getTempDir(), { recursive: true });
      const archivePath = path.join(
        getTempDir(),
        `whisper-engine-${randomUUID()}.tar.gz`,
      );
      const stagingDir = path.join(runtimeDir, `.staging-${randomUUID()}`);

      emit({
        type: "progress",
        stage: "engine",
        message: `Downloading the ${WHISPER_ENGINE.label}…`,
        progress: 0,
        receivedBytes: 0,
        totalBytes: WHISPER_ENGINE.archiveBytes,
      });

      try {
        await downloadToFile(WHISPER_ENGINE.url, archivePath, {
          expectedBytes: WHISPER_ENGINE.archiveBytes,
          expectedSha256: WHISPER_ENGINE.archiveSha256,
          signal,
          onProgress: setupProgress(
            emit,
            "engine",
            `Downloading the ${WHISPER_ENGINE.label}…`,
          ),
        });

        emit({
          type: "progress",
          stage: "engine",
          message: "Extracting the whisper.cpp CPU engine locally…",
          progress: null,
        });

        await mkdir(stagingDir, { recursive: true });
        let extraction: Awaited<ReturnType<typeof runProcess>>;
        try {
          extraction = await runProcess(
            "tar",
            ["-xzf", archivePath, "-C", stagingDir],
            { signal },
          );
        } catch (error) {
          if (isAbortError(error) || signal.aborted) throw abortError();
          throw new SetupError(
            "setup-failed",
            "The `tar` utility is required to unpack the Whisper engine archive, but it could not be started.",
          );
        }
        if (extraction.code !== 0) {
          throw new SetupError(
            "setup-failed",
            "Could not unpack the Whisper engine archive. Check that `tar` is available and try again.",
          );
        }

        const extractedRoot = path.join(stagingDir, WHISPER_ENGINE.unpackedDirName);
        const extractedBinary = path.join(extractedRoot, WHISPER_ENGINE.executable);
        if (!isExecutableFile(extractedBinary)) {
          throw new SetupError(
            "setup-failed",
            "The downloaded Whisper engine archive did not contain the expected whisper-cli binary.",
          );
        }
        await chmod(extractedBinary, 0o755);

        const finalRoot = getManagedWhisperRootDir();
        await mkdir(path.dirname(finalRoot), { recursive: true });
        await rm(finalRoot, { recursive: true, force: true });
        await rename(extractedRoot, finalRoot);
      } finally {
        await rm(stagingDir, { recursive: true, force: true }).catch(() => undefined);
        await rm(archivePath, { force: true }).catch(() => undefined);
      }
    }

    if (modelNeeded) {
      await mkdir(getModelsDir(), { recursive: true });
      const modelPath = getManagedModelPath(DEFAULT_WHISPER_MODEL.fileName);
      emit({
        type: "progress",
        stage: "model",
        message: `Downloading ${DEFAULT_WHISPER_MODEL.label}…`,
        progress: 0,
        receivedBytes: 0,
        totalBytes: DEFAULT_WHISPER_MODEL.sizeBytes,
      });
      await downloadToFile(DEFAULT_WHISPER_MODEL.url, modelPath, {
        expectedBytes: DEFAULT_WHISPER_MODEL.sizeBytes,
        expectedSha256: DEFAULT_WHISPER_MODEL.sha256,
        signal,
        onProgress: setupProgress(
          emit,
          "model",
          `Downloading ${DEFAULT_WHISPER_MODEL.label}…`,
        ),
      });
    }

    emit({
      type: "progress",
      stage: "finishing",
      message: "Checking the local transcription tools…",
      progress: 1,
    });

    const status = getTranscriptionRuntimeStatus();
    if (!status.ready) {
      throw new SetupError(
        "setup-failed",
        status.issues[0]?.message ?? "Local transcription is still unavailable after setup.",
      );
    }
    return status;
  } finally {
    activeSetups.delete(dataDir);
  }
}

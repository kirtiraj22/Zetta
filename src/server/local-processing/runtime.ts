import { statSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import type {
  LocalTranscriptionRuntimeStatus,
  RuntimeIssue,
  WhisperBinarySource,
  WhisperModelSource,
} from "@/features/processing/contracts";
import {
  DEFAULT_WHISPER_LANGUAGE,
  DEFAULT_WHISPER_MODEL,
  WHISPER_ENGINE,
} from "./model-catalog";
import {
  getManagedModelPath,
  getManagedWhisperBinaryPath,
} from "./paths";
import { isExecutableFile, resolveFfmpeg } from "./ffmpeg";

export function hasManagedPlatformSupport(): boolean {
  if (process.platform !== "linux" || process.arch !== "x64") return false;
  try {
    const report = process.report?.getReport() as
      | { header?: { glibcVersionRuntime?: unknown } }
      | undefined;
    return Boolean(report?.header?.glibcVersionRuntime);
  } catch {
    return false;
  }
}

function findExecutableOnPath(name: string): string | null {
  const pathValue = process.env.PATH;
  if (!pathValue) return null;
  for (const segment of pathValue.split(path.delimiter)) {
    if (!segment) continue;
    const candidate = path.join(segment, name);
    if (isExecutableFile(candidate)) return candidate;
  }
  return null;
}

function readLanguage(): string {
  const raw = process.env.WHISPER_LANGUAGE?.trim();
  return raw && /^[a-zA-Z-]{2,12}$/.test(raw)
    ? raw.toLowerCase()
    : DEFAULT_WHISPER_LANGUAGE;
}

function readThreads(): number {
  const cpus = Math.max(1, os.cpus().length);
  const raw = process.env.WHISPER_THREADS?.trim();
  const parsed = raw ? Number.parseInt(raw, 10) : Number.NaN;
  if (Number.isFinite(parsed) && parsed > 0) return Math.min(parsed, Math.max(16, cpus));
  return Math.max(1, Math.min(4, cpus));
}

function fileSize(filePath: string): number | null {
  try {
    const stats = statSync(filePath);
    return stats.isFile() ? stats.size : null;
  } catch {
    return null;
  }
}

/**
 * Resolve the availability of the local speech toolchain from the filesystem
 * and optional env overrides. Never downloads anything.
 */
export function getTranscriptionRuntimeStatus(): LocalTranscriptionRuntimeStatus {
  const managedSupported = hasManagedPlatformSupport();
  const issues: RuntimeIssue[] = [];

  const ffmpeg = resolveFfmpeg();
  if (!ffmpeg.available) {
    issues.push({
      component: "ffmpeg",
      code: "ffmpeg-unavailable",
      message:
        ffmpeg.source === "env"
          ? (ffmpeg.error ?? "FFMPEG_PATH is not usable.")
          : (ffmpeg.error ?? "FFmpeg is unavailable."),
      actionable: ffmpeg.source === "env" ? "env" : "manual",
    });
  }

  let binary: {
    available: boolean;
    source: WhisperBinarySource | null;
    path: string | null;
    error: string | null;
    envOverride: boolean;
  };
  const engineDownload = {
    supported: managedSupported,
    needed: false,
    label: WHISPER_ENGINE.label,
    sizeBytes: WHISPER_ENGINE.archiveBytes,
  };

  const envBin = process.env.WHISPER_BIN_PATH?.trim();
  if (envBin) {
    const resolved = path.resolve(envBin);
    if (isExecutableFile(resolved)) {
      binary = {
        available: true,
        source: "env",
        path: resolved,
        error: null,
        envOverride: true,
      };
    } else {
      const message = `WHISPER_BIN_PATH does not point to an executable whisper-cli file: ${resolved}`;
      binary = {
        available: false,
        source: "env",
        path: resolved,
        error: message,
        envOverride: true,
      };
      issues.push({
        component: "whisper",
        code: "whisper-binary-unavailable",
        message,
        actionable: "env",
      });
    }
  } else {
    const managedPath = getManagedWhisperBinaryPath();
    if (managedSupported && isExecutableFile(managedPath)) {
      binary = {
        available: true,
        source: "managed",
        path: managedPath,
        error: null,
        envOverride: false,
      };
    } else {
      const onPath = findExecutableOnPath(
        process.platform === "win32" ? "whisper-cli.exe" : "whisper-cli",
      );
      if (onPath) {
        binary = {
          available: true,
          source: "path",
          path: onPath,
          error: null,
          envOverride: false,
        };
      } else if (managedSupported) {
        binary = {
          available: false,
          source: null,
          path: null,
          error: "The whisper.cpp CPU engine has not been downloaded yet.",
          envOverride: false,
        };
        engineDownload.needed = true;
        issues.push({
          component: "whisper",
          code: "whisper-binary-missing",
          message: "The whisper.cpp CPU engine is not installed yet.",
          actionable: "download",
        });
      } else {
        const message =
          "Automatic engine download is only available for Linux x64 (glibc). Install whisper.cpp (whisper-cli) and set WHISPER_BIN_PATH.";
        binary = {
          available: false,
          source: null,
          path: null,
          error: message,
          envOverride: false,
        };
        issues.push({
          component: "whisper",
          code: "whisper-binary-unsupported",
          message,
          actionable: "manual",
        });
      }
    }
  }

  const modelDownload = {
    supported: true,
    needed: false,
    label: DEFAULT_WHISPER_MODEL.label,
    sizeBytes: DEFAULT_WHISPER_MODEL.sizeBytes,
    fileName: DEFAULT_WHISPER_MODEL.fileName,
  };

  let model: {
    available: boolean;
    source: WhisperModelSource | null;
    path: string | null;
    id: string;
    label: string;
    sizeBytes: number;
    expectedSizeBytes: number;
    error: string | null;
    envOverride: boolean;
  };

  const envModel = process.env.WHISPER_MODEL_PATH?.trim();
  if (envModel) {
    modelDownload.supported = false;
    const resolved = path.resolve(envModel);
    const size = fileSize(resolved);
    if (size !== null && size > 0) {
      const base = path.basename(resolved);
      model = {
        available: true,
        source: "env",
        path: resolved,
        id: base,
        label: `Custom Whisper model (${base})`,
        sizeBytes: size,
        expectedSizeBytes: size,
        error: null,
        envOverride: true,
      };
    } else {
      const message = `WHISPER_MODEL_PATH does not point to a readable model file: ${resolved}`;
      model = {
        available: false,
        source: "env",
        path: resolved,
        id: DEFAULT_WHISPER_MODEL.id,
        label: DEFAULT_WHISPER_MODEL.label,
        sizeBytes: 0,
        expectedSizeBytes: DEFAULT_WHISPER_MODEL.sizeBytes,
        error: message,
        envOverride: true,
      };
      issues.push({
        component: "model",
        code: "model-invalid",
        message,
        actionable: "env",
      });
    }
  } else {
    const managedPath = getManagedModelPath(DEFAULT_WHISPER_MODEL.fileName);
    const size = fileSize(managedPath);
    if (size === DEFAULT_WHISPER_MODEL.sizeBytes) {
      model = {
        available: true,
        source: "managed",
        path: managedPath,
        id: DEFAULT_WHISPER_MODEL.id,
        label: DEFAULT_WHISPER_MODEL.label,
        sizeBytes: size,
        expectedSizeBytes: DEFAULT_WHISPER_MODEL.sizeBytes,
        error: null,
        envOverride: false,
      };
    } else if (size !== null) {
      const message = `The local Whisper model is incomplete (${size} of ${DEFAULT_WHISPER_MODEL.sizeBytes} bytes). Download it again.`;
      model = {
        available: false,
        source: "managed",
        path: managedPath,
        id: DEFAULT_WHISPER_MODEL.id,
        label: DEFAULT_WHISPER_MODEL.label,
        sizeBytes: size,
        expectedSizeBytes: DEFAULT_WHISPER_MODEL.sizeBytes,
        error: message,
        envOverride: false,
      };
      modelDownload.needed = true;
      issues.push({
        component: "model",
        code: "model-invalid",
        message,
        actionable: "download",
      });
    } else {
      model = {
        available: false,
        source: null,
        path: null,
        id: DEFAULT_WHISPER_MODEL.id,
        label: DEFAULT_WHISPER_MODEL.label,
        sizeBytes: 0,
        expectedSizeBytes: DEFAULT_WHISPER_MODEL.sizeBytes,
        error: "The Whisper model has not been downloaded yet.",
        envOverride: false,
      };
      modelDownload.needed = true;
      issues.push({
        component: "model",
        code: "model-missing",
        message: `The local transcription model (${DEFAULT_WHISPER_MODEL.label}) is not downloaded yet.`,
        actionable: "download",
      });
    }
  }

  return {
    ready: ffmpeg.available && binary.available && model.available,
    platform: {
      name: process.platform,
      arch: process.arch,
      managedInstallSupported: managedSupported,
    },
    ffmpeg,
    whisper: {
      binary,
      model,
      language: readLanguage(),
      threads: readThreads(),
    },
    downloads: {
      engine: engineDownload,
      model: modelDownload,
    },
    issues,
  };
}

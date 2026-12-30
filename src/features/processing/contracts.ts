/**
 * Shared contracts between the Studio (browser) and the local processing
 * boundary (Next.js route handlers -> local whisper.cpp / FFmpeg processes).
 *
 * Type-only: safe to import from both client and server code. Nothing here
 * performs I/O or triggers a download.
 */

import type { Transcript } from "@/features/rendering/contracts";

/* ------------------------------------------------------------------ */
/*  Runtime status                                                     */
/* ------------------------------------------------------------------ */

export type WhisperBinarySource = "env" | "path" | "managed";
export type WhisperModelSource = "env" | "managed";

export type RuntimeIssueCode =
  | "ffmpeg-unavailable"
  | "whisper-binary-missing"
  | "whisper-binary-unavailable"
  | "whisper-binary-unsupported"
  | "model-missing"
  | "model-invalid";

export interface RuntimeIssue {
  component: "ffmpeg" | "whisper" | "model";
  code: RuntimeIssueCode;
  message: string;
  /** How the user can resolve it: automatic download, env fix, or manual install. */
  actionable: "download" | "env" | "manual";
}

export interface LocalTranscriptionRuntimeStatus {
  ready: boolean;
  platform: {
    name: string;
    arch: string;
    managedInstallSupported: boolean;
  };
  ffmpeg: {
    available: boolean;
    source: "env" | "bundled" | null;
    path: string | null;
    error: string | null;
  };
  whisper: {
    binary: {
      available: boolean;
      source: WhisperBinarySource | null;
      path: string | null;
      error: string | null;
      envOverride: boolean;
    };
    model: {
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
    language: string;
    threads: number;
  };
  downloads: {
    engine: {
      supported: boolean;
      needed: boolean;
      label: string;
      sizeBytes: number;
    };
    model: {
      supported: boolean;
      needed: boolean;
      label: string;
      sizeBytes: number;
      fileName: string;
    };
  };
  issues: RuntimeIssue[];
}

/* ------------------------------------------------------------------ */
/*  Explicit setup stream                                              */
/* ------------------------------------------------------------------ */

export type SetupStage = "engine" | "model" | "finishing";

export type SetupStreamEvent =
  | {
      type: "progress";
      stage: SetupStage;
      message: string;
      progress: number | null;
      receivedBytes?: number;
      totalBytes?: number;
    }
  | { type: "complete"; runtime: LocalTranscriptionRuntimeStatus }
  | {
      type: "error";
      code: "setup-failed" | "setup-unavailable" | "setup-in-progress";
      message: string;
      runtime?: LocalTranscriptionRuntimeStatus;
    };

/* ------------------------------------------------------------------ */
/*  Transcription stream                                               */
/* ------------------------------------------------------------------ */

export type TranscriptionStage =
  | "preparing"
  | "extracting-audio"
  | "transcribing"
  | "finalizing";

export type TranscriptionErrorCode =
  | "runtime-not-ready"
  | "empty-source"
  | "source-too-large"
  | "audio-extraction-failed"
  | "no-audio"
  | "transcription-failed"
  | "no-speech"
  | "cancelled"
  | "unknown";

export interface TranscriptionCompleteMeta {
  elapsedMs: number;
  wordCount: number;
  model: string;
  language: string;
  sourceName: string;
}

export type TranscriptionStreamEvent =
  | { type: "stage"; stage: TranscriptionStage; message: string }
  | { type: "progress"; progress: number; message?: string }
  | {
      type: "complete";
      transcript: Transcript;
      meta: TranscriptionCompleteMeta;
    }
  | {
      type: "error";
      code: TranscriptionErrorCode;
      message: string;
      runtime?: LocalTranscriptionRuntimeStatus;
    };

/** JSON body returned before an NDJSON stream starts (e.g. 409/413). */
export interface TranscriptionHttpError {
  error: {
    code: TranscriptionErrorCode;
    message: string;
    runtime?: LocalTranscriptionRuntimeStatus;
  };
}

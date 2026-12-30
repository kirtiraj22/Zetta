import type { Transcript } from "@/features/rendering/contracts";
import type {
  LocalTranscriptionRuntimeStatus,
  TranscriptionErrorCode,
  TranscriptionStreamEvent,
} from "@/features/processing/contracts";
import { countTranscriptWords } from "./phrases";
import type { TranscriptSource } from "./types";

export type TranscriptionJobPhase =
  | "idle"
  | "checking"
  | "needs-setup"
  | "processing"
  | "complete"
  | "error";

export interface TranscriptionFailure {
  code: TranscriptionErrorCode | "network";
  message: string;
}

export interface TranscriptionJobSnapshot {
  phase: TranscriptionJobPhase;
  sourceKey: string | null;
  stageMessage: string | null;
  progress: number | null;
  error: TranscriptionFailure | null;
}

export interface TranscriptionSetupSnapshot {
  active: boolean;
  progress: number | null;
  message: string | null;
  error: string | null;
}

export type TranscriptionUiStatus =
  | "idle"
  | "checking"
  | "needs-setup"
  | "processing"
  | "complete"
  | "saved"
  | "error";

export interface TranscriptionUiModel {
  status: TranscriptionUiStatus;
  runtime: LocalTranscriptionRuntimeStatus | null;
  runtimeLoading: boolean;
  runtimeError: string | null;
  transcript: Transcript | null;
  transcriptSource: TranscriptSource | null;
  wordCount: number;
  hasClip: boolean;
  clipMatchesTranscript: boolean;
  stageMessage: string | null;
  progress: number | null;
  setup: TranscriptionSetupSnapshot;
  errorCode: TranscriptionFailure["code"] | null;
  errorMessage: string | null;
}

export type TranscriptStreamEvent = TranscriptionStreamEvent;
export type { Transcript };

export function buildTranscriptionUiModel({
  runtime,
  runtimeLoading,
  runtimeError,
  job,
  setup,
  transcript,
  transcriptSource,
  hasClip,
  sourceKey,
}: {
  runtime: LocalTranscriptionRuntimeStatus | null;
  runtimeLoading: boolean;
  runtimeError: string | null;
  job: TranscriptionJobSnapshot;
  setup: TranscriptionSetupSnapshot;
  transcript: Transcript | null;
  transcriptSource: TranscriptSource | null;
  hasClip: boolean;
  sourceKey: string | null;
}): TranscriptionUiModel {
  const clipMatchesTranscript = Boolean(
    hasClip &&
      sourceKey &&
      transcript &&
      transcriptSource &&
      transcriptSource.key === sourceKey,
  );
  const wordCount = transcript ? countTranscriptWords(transcript) : 0;

  const base = {
    runtime,
    runtimeLoading,
    runtimeError,
    transcript,
    transcriptSource,
    wordCount,
    hasClip,
    clipMatchesTranscript,
    setup,
  };

  // An active job for the current clip takes priority over any saved transcript.
  if (hasClip && sourceKey && job.sourceKey === sourceKey) {
    if (job.phase === "checking") {
      return {
        ...base,
        status: "checking",
        stageMessage: job.stageMessage ?? "Checking local speech tools…",
        progress: job.progress,
        errorCode: null,
        errorMessage: null,
      };
    }
    if (job.phase === "processing") {
      return {
        ...base,
        status: "processing",
        stageMessage: job.stageMessage ?? "Transcribing locally…",
        progress: job.progress,
        errorCode: null,
        errorMessage: null,
      };
    }
    if (job.phase === "error") {
      return {
        ...base,
        status: "error",
        stageMessage: null,
        progress: null,
        errorCode: job.error?.code ?? "unknown",
        errorMessage: job.error?.message ?? "Local transcription failed.",
      };
    }
    if (job.phase === "needs-setup") {
      return {
        ...base,
        status: "needs-setup",
        stageMessage: null,
        progress: null,
        errorCode: job.error?.code ?? null,
        errorMessage: job.error?.message ?? null,
      };
    }
  }

  if (clipMatchesTranscript && transcript) {
    return {
      ...base,
      status: "complete",
      stageMessage: null,
      progress: 1,
      errorCode: null,
      errorMessage: null,
    };
  }

  if (!hasClip && transcript) {
    return {
      ...base,
      status: "saved",
      stageMessage: null,
      progress: null,
      errorCode: null,
      errorMessage: null,
    };
  }

  if (runtimeError) {
    return {
      ...base,
      status: "error",
      stageMessage: null,
      progress: null,
      errorCode: "network",
      errorMessage: runtimeError,
    };
  }

  if (runtimeLoading || !runtime) {
    return {
      ...base,
      status: "checking",
      stageMessage: "Checking local speech tools…",
      progress: null,
      errorCode: null,
      errorMessage: null,
    };
  }

  if (!runtime.ready) {
    return {
      ...base,
      status: "needs-setup",
      stageMessage: null,
      progress: null,
      errorCode: null,
      errorMessage: null,
    };
  }

  return {
    ...base,
    status: "idle",
    stageMessage: null,
    progress: null,
    errorCode: null,
    errorMessage: null,
  };
}

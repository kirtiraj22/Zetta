"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { Transcript } from "@/features/rendering/contracts";
import type {
  LocalTranscriptionRuntimeStatus,
  SetupStreamEvent,
  TranscriptionCompleteMeta,
  TranscriptionHttpError,
  TranscriptionStreamEvent,
} from "@/features/processing/contracts";
import type {
  TranscriptionJobSnapshot,
  TranscriptionSetupSnapshot,
} from "../transcription-model";

const IDLE_JOB: TranscriptionJobSnapshot = {
  phase: "idle",
  sourceKey: null,
  stageMessage: null,
  progress: null,
  error: null,
};

const IDLE_SETUP: TranscriptionSetupSnapshot = {
  active: false,
  progress: null,
  message: null,
  error: null,
};

async function fetchRuntimeStatus(
  signal?: AbortSignal,
): Promise<LocalTranscriptionRuntimeStatus> {
  const response = await fetch("/api/transcription/runtime", {
    cache: "no-store",
    signal,
  });
  if (!response.ok) {
    throw new Error(`Local runtime check failed (${response.status}).`);
  }
  return (await response.json()) as LocalTranscriptionRuntimeStatus;
}

function isAbortError(error: unknown): boolean {
  return (
    (error instanceof DOMException && error.name === "AbortError") ||
    (error instanceof Error && error.name === "AbortError")
  );
}

async function* readNdjson<T>(
  body: ReadableStream<Uint8Array>,
  signal: AbortSignal,
): AsyncGenerator<T> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  try {
    while (true) {
      if (signal.aborted) {
        await reader.cancel().catch(() => undefined);
        return;
      }
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      let newline = buffer.indexOf("\n");
      while (newline >= 0) {
        const line = buffer.slice(0, newline).trim();
        buffer = buffer.slice(newline + 1);
        if (line) {
          try {
            yield JSON.parse(line) as T;
          } catch {
            throw new Error("The local processor returned an unreadable response.");
          }
        }
        newline = buffer.indexOf("\n");
      }
    }
    buffer += decoder.decode();
    const tail = buffer.trim();
    if (tail) {
      try {
        yield JSON.parse(tail) as T;
      } catch {
        throw new Error("The local processor returned an unreadable response.");
      }
    }
  } finally {
    try {
      reader.releaseLock();
    } catch {
      // The reader may already be closed/cancelled.
    }
  }
}

export interface LocalTranscriptionOptions {
  onTranscript: (
    transcript: Transcript,
    meta: TranscriptionCompleteMeta,
    source: { key: string; fileName: string },
  ) => void;
}

export interface LocalTranscriptionHook {
  runtime: LocalTranscriptionRuntimeStatus | null;
  runtimeLoading: boolean;
  runtimeError: string | null;
  job: TranscriptionJobSnapshot;
  setup: TranscriptionSetupSnapshot;
  startForFile: (file: File, sourceKey: string) => void;
  retry: () => void;
  cancelJob: () => void;
  refreshRuntime: () => Promise<LocalTranscriptionRuntimeStatus | null>;
  setupRuntime: () => Promise<void>;
}

/**
 * Browser-side orchestration for local transcription:
 * - checks runtime availability without triggering any download;
 * - streams the selected clip to the local Next.js processing route;
 * - consumes real NDJSON stage/progress events and cancellation;
 * - downloads the managed runtime only after an explicit setup action.
 */
export function useLocalTranscription(
  options: LocalTranscriptionOptions,
): LocalTranscriptionHook {
  const onTranscriptRef = useRef(options.onTranscript);
  useEffect(() => {
    onTranscriptRef.current = options.onTranscript;
  }, [options.onTranscript]);

  const [runtime, setRuntime] = useState<LocalTranscriptionRuntimeStatus | null>(null);
  const [runtimeLoading, setRuntimeLoading] = useState(true);
  const [runtimeError, setRuntimeError] = useState<string | null>(null);
  const [job, setJob] = useState<TranscriptionJobSnapshot>(IDLE_JOB);
  const [setup, setSetup] = useState<TranscriptionSetupSnapshot>(IDLE_SETUP);

  const jobIdRef = useRef(0);
  const jobAbortRef = useRef<AbortController | null>(null);
  const setupAbortRef = useRef<AbortController | null>(null);
  const pendingRef = useRef<{ file: File; key: string } | null>(null);
  const lastFileRef = useRef<{ file: File; key: string } | null>(null);

  const startJob = useCallback(async (file: File, key: string): Promise<void> => {
    lastFileRef.current = { file, key };
    pendingRef.current = null;
    const previous = jobAbortRef.current;
    const token = ++jobIdRef.current;
    const controller = new AbortController();
    jobAbortRef.current = controller;
    previous?.abort();

    setSetup((current) => (current.error ? { ...current, error: null } : current));
    setJob({
      phase: "checking",
      sourceKey: key,
      stageMessage: "Checking local speech tools…",
      progress: null,
      error: null,
    });
    setRuntimeLoading(true);
    setRuntimeError(null);

    try {
      let status: LocalTranscriptionRuntimeStatus;
      try {
        status = await fetchRuntimeStatus(controller.signal);
      } catch (error) {
        if (token !== jobIdRef.current || isAbortError(error)) return;
        throw error;
      }
      if (token !== jobIdRef.current) return;

      setRuntime(status);
      setRuntimeLoading(false);
      if (!status.ready) {
        pendingRef.current = { file, key };
        setJob({
          phase: "needs-setup",
          sourceKey: key,
          stageMessage: null,
          progress: null,
          error: null,
        });
        return;
      }

      setJob({
        phase: "processing",
        sourceKey: key,
        stageMessage: "Preparing local transcription…",
        progress: 0,
        error: null,
      });

      let response: Response;
      try {
        response = await fetch("/api/transcription", {
          method: "POST",
          headers: {
            "Content-Type": file.type || "application/octet-stream",
            "x-zetta-filename": encodeURIComponent(file.name),
          },
          body: file,
          signal: controller.signal,
        });
      } catch (error) {
        if (token !== jobIdRef.current || isAbortError(error)) return;
        throw new Error("Could not reach the local processing server.");
      }
      if (token !== jobIdRef.current) return;

      if (response.status === 409) {
        let runtimeFromError: LocalTranscriptionRuntimeStatus | undefined;
        try {
          const body = (await response.json()) as TranscriptionHttpError;
          runtimeFromError = body.error?.runtime;
        } catch {
          // Ignore malformed JSON; the refreshed runtime below covers it.
        }
        if (token !== jobIdRef.current) return;
        if (runtimeFromError) setRuntime(runtimeFromError);
        pendingRef.current = { file, key };
        setJob({
          phase: "needs-setup",
          sourceKey: key,
          stageMessage: null,
          progress: null,
          error: null,
        });
        return;
      }

      if (!response.ok) {
        let message = `Local transcription failed (${response.status}).`;
        try {
          const body = (await response.json()) as Partial<TranscriptionHttpError>;
          if (body.error?.message) message = body.error.message;
        } catch {
          // Keep the status-based message.
        }
        if (token !== jobIdRef.current) return;
        setJob({
          phase: "error",
          sourceKey: key,
          stageMessage: null,
          progress: null,
          error: { code: "unknown", message },
        });
        return;
      }
      if (!response.body) {
        throw new Error("The local processor returned no response stream.");
      }

      let terminal = false;
      const handleEvent = (event: TranscriptionStreamEvent) => {
        if (token !== jobIdRef.current || terminal) return;
        if (event.type === "stage") {
          setJob((current) => ({
            ...current,
            phase: "processing",
            stageMessage: event.message,
          }));
          return;
        }
        if (event.type === "progress") {
          setJob((current) => ({ ...current, progress: event.progress }));
          return;
        }
        if (event.type === "complete") {
          terminal = true;
          pendingRef.current = null;
          onTranscriptRef.current(event.transcript, event.meta, {
            key,
            fileName: file.name,
          });
          setJob({
            phase: "complete",
            sourceKey: key,
            stageMessage: `Transcript ready · ${event.meta.wordCount} words`,
            progress: 1,
            error: null,
          });
          return;
        }
        if (event.type === "error") {
          terminal = true;
          if (event.runtime) {
            setRuntime(event.runtime);
            if (!event.runtime.ready) {
              pendingRef.current = { file, key };
              setJob({
                phase: "needs-setup",
                sourceKey: key,
                stageMessage: null,
                progress: null,
                error: null,
              });
              return;
            }
          }
          setJob({
            phase: "error",
            sourceKey: key,
            stageMessage: null,
            progress: null,
            error: { code: event.code, message: event.message },
          });
        }
      };

      for await (const event of readNdjson<TranscriptionStreamEvent>(
        response.body,
        controller.signal,
      )) {
        if (token !== jobIdRef.current) return;
        handleEvent(event);
      }

      if (token !== jobIdRef.current) return;
      if (!terminal) {
        setJob({
          phase: "error",
          sourceKey: key,
          stageMessage: null,
          progress: null,
          error: {
            code: "network",
            message: "The local transcription stream ended before finishing.",
          },
        });
      }
    } catch (error) {
      if (token !== jobIdRef.current || isAbortError(error) || controller.signal.aborted) {
        return;
      }
      const message =
        error instanceof TypeError
          ? "Could not reach the local processing server."
          : error instanceof Error
            ? error.message
            : "Local transcription failed.";
      setJob({
        phase: "error",
        sourceKey: key,
        stageMessage: null,
        progress: null,
        error: { code: "network", message },
      });
    } finally {
      if (token === jobIdRef.current) setRuntimeLoading(false);
      if (jobAbortRef.current === controller) jobAbortRef.current = null;
    }
  }, []);

  const refreshRuntime = useCallback(async (): Promise<LocalTranscriptionRuntimeStatus | null> => {
    setRuntimeLoading(true);
    setRuntimeError(null);
    try {
      const status = await fetchRuntimeStatus();
      setRuntime(status);
      if (status.ready && pendingRef.current && !jobAbortRef.current) {
        const pending = pendingRef.current;
        pendingRef.current = null;
        void startJob(pending.file, pending.key);
      }
      return status;
    } catch (error) {
      if (!isAbortError(error)) {
        setRuntimeError("Could not reach the local processing server.");
      }
      return null;
    } finally {
      setRuntimeLoading(false);
    }
  }, [startJob]);

  const setupRuntime = useCallback(async (): Promise<void> => {
    if (setupAbortRef.current) return;
    const controller = new AbortController();
    setupAbortRef.current = controller;
    setSetup({
      active: true,
      progress: null,
      message: "Starting local setup…",
      error: null,
    });

    try {
      const response = await fetch("/api/transcription/setup", {
        method: "POST",
        signal: controller.signal,
      });
      if (!response.ok || !response.body) {
        let message = `Local setup failed (${response.status}).`;
        try {
          const body = (await response.json()) as { error?: { message?: string } };
          if (body.error?.message) message = body.error.message;
        } catch {
          // Keep the status-based message.
        }
        throw new Error(message);
      }

      let terminal = false;
      for await (const event of readNdjson<SetupStreamEvent>(
        response.body,
        controller.signal,
      )) {
        if (controller.signal.aborted) return;
        if (event.type === "progress") {
          setSetup({
            active: true,
            progress: event.progress,
            message: event.message,
            error: null,
          });
          continue;
        }
        if (event.type === "complete") {
          terminal = true;
          setRuntime(event.runtime);
          setRuntimeError(null);
          setSetup(IDLE_SETUP);
          const pending = pendingRef.current;
          pendingRef.current = null;
          if (pending) {
            if (event.runtime.ready) {
              void startJob(pending.file, pending.key);
            } else {
              setJob((current) =>
                current.sourceKey === pending.key
                  ? { ...current, phase: "needs-setup" }
                  : current,
              );
            }
          }
          continue;
        }
        if (event.type === "error") {
          terminal = true;
          if (event.runtime) setRuntime(event.runtime);
          setSetup({
            active: false,
            progress: null,
            message: null,
            error: event.message,
          });
        }
      }

      if (!terminal) throw new Error("Local setup ended before finishing.");
    } catch (error) {
      if (isAbortError(error) || controller.signal.aborted) return;
      const message =
        error instanceof TypeError
          ? "Could not reach the local processing server."
          : error instanceof Error
            ? error.message
            : "Local setup failed.";
      setSetup((current) => ({ ...current, active: false, error: message }));
    } finally {
      if (setupAbortRef.current === controller) setupAbortRef.current = null;
    }
  }, [startJob]);

  const retry = useCallback(() => {
    const last = lastFileRef.current;
    if (last) void startJob(last.file, last.key);
  }, [startJob]);

  const cancelJob = useCallback(() => {
    jobIdRef.current += 1;
    jobAbortRef.current?.abort();
    jobAbortRef.current = null;
    pendingRef.current = null;
    lastFileRef.current = null;
    setRuntimeLoading(false);
    setJob(IDLE_JOB);
  }, []);

  const startForFile = useCallback(
    (file: File, sourceKey: string) => {
      void startJob(file, sourceKey);
    },
    [startJob],
  );

  useEffect(() => {
    let cancelled = false;
    const controller = new AbortController();

    async function check(): Promise<void> {
      try {
        const status = await fetchRuntimeStatus(controller.signal);
        if (cancelled) return;
        setRuntime(status);
        setRuntimeError(null);
        setRuntimeLoading(false);
        if (status.ready && pendingRef.current && !jobAbortRef.current) {
          const pending = pendingRef.current;
          pendingRef.current = null;
          void startJob(pending.file, pending.key);
        }
      } catch (error) {
        if (cancelled || isAbortError(error)) return;
        setRuntimeError("Could not reach the local processing server.");
        setRuntimeLoading(false);
      }
    }

    void check();
    return () => {
      cancelled = true;
      controller.abort();
      jobIdRef.current += 1;
      jobAbortRef.current?.abort();
      setupAbortRef.current?.abort();
    };
  }, [startJob]);

  return {
    runtime,
    runtimeLoading,
    runtimeError,
    job,
    setup,
    startForFile,
    retry,
    cancelJob,
    refreshRuntime,
    setupRuntime,
  };
}

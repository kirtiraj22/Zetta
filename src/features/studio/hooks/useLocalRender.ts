"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type {
  LocalRenderStage,
  RenderListResponse,
  RenderStreamEvent,
  Transcript,
} from "@/features/rendering/contracts";
import type { RenderRecord, StudioProject } from "../types";

export type RenderJobPhase = "idle" | "running" | "complete" | "error";

export interface RenderJobSnapshot {
  phase: RenderJobPhase;
  stage: LocalRenderStage | null;
  message: string | null;
  progress: number | null;
  error: string | null;
  render: RenderRecord | null;
}

const IDLE_JOB: RenderJobSnapshot = {
  phase: "idle",
  stage: null,
  message: null,
  progress: null,
  error: null,
  render: null,
};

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
        if (line) yield JSON.parse(line) as T;
        newline = buffer.indexOf("\n");
      }
    }
    buffer += decoder.decode();
    const tail = buffer.trim();
    if (tail) yield JSON.parse(tail) as T;
  } finally {
    try {
      reader.releaseLock();
    } catch {
      // Reader may already be closed.
    }
  }
}

export interface LocalRenderOptions {
  onComplete?: (render: RenderRecord) => void;
}

export interface LocalRenderStartInput {
  /** Legacy single-clip upload (kept for the no-timeline Studio flow). */
  file?: File;
  /** Multi-source upload files keyed by media asset id. */
  files?: Map<string, File> | Record<string, File>;
  project: StudioProject;
}

export interface AutoReelStartInput {
  source: File;
  music?: File | null;
  supporting?: File[];
  brief?: string;
  projectName?: string;
  transcript?: Transcript | null;
}

export interface LocalRenderHook {
  renders: RenderRecord[];
  rendersLoading: boolean;
  libraryError: string | null;
  job: RenderJobSnapshot;
  startRender: (input: LocalRenderStartInput) => void;
  startAutoReel: (input: AutoReelStartInput) => void;
  cancelRender: () => void;
  refreshRenders: () => Promise<void>;
  deleteRender: (id: string) => Promise<boolean>;
}

/**
 * Browser-side orchestration for the local render engine.
 * Uploads the selected clip to the local Next.js process, consumes real
 * NDJSON stage/progress events and refreshes the on-disk render library.
 */
export function useLocalRender(options: LocalRenderOptions = {}): LocalRenderHook {
  const onCompleteRef = useRef(options.onComplete);
  useEffect(() => {
    onCompleteRef.current = options.onComplete;
  }, [options.onComplete]);

  const [renders, setRenders] = useState<RenderRecord[]>([]);
  const [rendersLoading, setRendersLoading] = useState(true);
  const [libraryError, setLibraryError] = useState<string | null>(null);
  const [job, setJob] = useState<RenderJobSnapshot>(IDLE_JOB);

  const jobIdRef = useRef(0);
  const abortRef = useRef<AbortController | null>(null);

  const fetchLibrary = useCallback(async (): Promise<{
    renders: RenderRecord[];
    error: string | null;
  }> => {
    try {
      const response = await fetch("/api/renders", { cache: "no-store" });
      if (!response.ok) throw new Error(`Render library check failed (${response.status}).`);
      const body = (await response.json()) as RenderListResponse;
      return {
        renders: Array.isArray(body.renders) ? body.renders : [],
        error: null,
      };
    } catch (error) {
      return {
        renders: [],
        error:
          error instanceof Error ? error.message : "Could not read the local render library.",
      };
    }
  }, []);

  const refreshRenders = useCallback(async (): Promise<void> => {
    setRendersLoading(true);
    const result = await fetchLibrary();
    setRenders(result.renders);
    setLibraryError(result.error);
    setRendersLoading(false);
  }, [fetchLibrary]);

  useEffect(() => {
    let cancelled = false;
    void fetchLibrary().then((result) => {
      if (cancelled) return;
      setRenders(result.renders);
      setLibraryError(result.error);
      setRendersLoading(false);
    });
    return () => {
      cancelled = true;
      jobIdRef.current += 1;
      abortRef.current?.abort();
    };
  }, [fetchLibrary]);

  const startRender = useCallback(({ file, files, project }: LocalRenderStartInput) => {
    const fileEntries: Array<[string, File]> =
      files instanceof Map
        ? [...files.entries()]
        : files
          ? Object.entries(files)
          : [];
    if (!file && fileEntries.length === 0) {
      setJob({
        phase: "error",
        stage: null,
        message: null,
        progress: null,
        error: "Add at least one local media file before rendering.",
        render: null,
      });
      return;
    }
    const previous = abortRef.current;
    const token = ++jobIdRef.current;
    const controller = new AbortController();
    abortRef.current = controller;
    previous?.abort();

    setJob({
      phase: "running",
      stage: "preparing",
      message: "Sending media to the local render engine…",
      progress: 0,
      error: null,
      render: null,
    });

    void (async () => {
      try {
        const form = new FormData();
        if (file) form.append("file", file);
        for (const [assetId, uploaded] of fileEntries) {
          form.append(`file:${assetId}`, uploaded, uploaded.name);
        }
        form.append("project", JSON.stringify(project));

        let response: Response;
        try {
          response = await fetch("/api/render", {
            method: "POST",
            body: form,
            signal: controller.signal,
          });
        } catch (error) {
          if (token !== jobIdRef.current || isAbortError(error)) return;
          throw new Error("Could not reach the local render engine.");
        }
        if (token !== jobIdRef.current) return;

        if (!response.ok) {
          let message = `Local render failed (${response.status}).`;
          try {
            const body = (await response.json()) as { error?: { message?: string } };
            if (body.error?.message) message = body.error.message;
          } catch {
            // Keep status-based fallback.
          }
          if (token !== jobIdRef.current) return;
          setJob({
            phase: "error",
            stage: null,
            message: null,
            progress: null,
            error: message,
            render: null,
          });
          return;
        }
        if (!response.body) throw new Error("The local render engine returned no stream.");

        let terminal = false;
        for await (const event of readNdjson<RenderStreamEvent>(response.body, controller.signal)) {
          if (token !== jobIdRef.current) return;
          if (event.type === "stage") {
            setJob((current) => ({
              ...current,
              phase: "running",
              stage: event.stage,
              message: event.message,
            }));
            continue;
          }
          if (event.type === "progress") {
            setJob((current) => ({ ...current, progress: event.progress }));
            continue;
          }
          if (event.type === "complete") {
            terminal = true;
            setRenders((current) => [
              event.render,
              ...current.filter((item) => item.id !== event.render.id),
            ]);
            setJob({
              phase: "complete",
              stage: "finalizing",
              message: "Finished MP4 saved locally.",
              progress: 1,
              error: null,
              render: event.render,
            });
            onCompleteRef.current?.(event.render);
            return;
          }
          if (event.type === "error") {
            terminal = true;
            setJob({
              phase: "error",
              stage: null,
              message: null,
              progress: null,
              error: event.message,
              render: null,
            });
            return;
          }
        }
        if (token !== jobIdRef.current) return;
        if (!terminal) {
          setJob({
            phase: "error",
            stage: null,
            message: null,
            progress: null,
            error: "The local render stream ended before finishing.",
            render: null,
          });
        }
      } catch (error) {
        if (token !== jobIdRef.current || isAbortError(error) || controller.signal.aborted) return;
        setJob({
          phase: "error",
          stage: null,
          message: null,
          progress: null,
          error:
            error instanceof TypeError
              ? "Could not reach the local render engine."
              : error instanceof Error
                ? error.message
                : "The local render failed.",
          render: null,
        });
      } finally {
        if (abortRef.current === controller) abortRef.current = null;
      }
    })();
  }, []);

  const startAutoReel = useCallback(({ source, music, supporting, brief, projectName, transcript }: AutoReelStartInput) => {
    if (!source) {
      setJob({
        phase: "error",
        stage: null,
        message: null,
        progress: null,
        error: "Add a raw talking-head video before making a Reel.",
        render: null,
      });
      return;
    }
    const previous = abortRef.current;
    const token = ++jobIdRef.current;
    const controller = new AbortController();
    abortRef.current = controller;
    previous?.abort();

    setJob({
      phase: "running",
      stage: "preparing",
      message: "Making your Reel locally…",
      progress: 0,
      error: null,
      render: null,
    });

    void (async () => {
      try {
        const form = new FormData();
        form.append("source", source, source.name);
        if (music) form.append("music", music, music.name);
        for (const file of supporting ?? []) form.append("supporting", file, file.name);
        if (brief?.trim()) form.append("brief", brief.trim().slice(0, 600));
        if (projectName?.trim()) form.append("projectName", projectName.trim().slice(0, 64));
        if (transcript) form.append("transcript", JSON.stringify(transcript));

        let response: Response;
        try {
          response = await fetch("/api/auto-reel", {
            method: "POST",
            body: form,
            signal: controller.signal,
          });
        } catch (error) {
          if (token !== jobIdRef.current || isAbortError(error)) return;
          throw new Error("Could not reach the local Auto Reel engine.");
        }
        if (token !== jobIdRef.current) return;

        if (!response.ok) {
          let message = `Auto Reel failed (${response.status}).`;
          try {
            const body = (await response.json()) as { error?: { message?: string } };
            if (body.error?.message) message = body.error.message;
          } catch {
            // Keep status-based fallback.
          }
          if (token !== jobIdRef.current) return;
          setJob({
            phase: "error",
            stage: null,
            message: null,
            progress: null,
            error: message,
            render: null,
          });
          return;
        }
        if (!response.body) throw new Error("The local Auto Reel engine returned no stream.");

        let terminal = false;
        for await (const event of readNdjson<RenderStreamEvent>(response.body, controller.signal)) {
          if (token !== jobIdRef.current) return;
          if (event.type === "stage") {
            setJob((current) => ({
              ...current,
              phase: "running",
              stage: event.stage,
              message: event.message,
            }));
            continue;
          }
          if (event.type === "progress") {
            setJob((current) => ({ ...current, progress: event.progress }));
            continue;
          }
          if (event.type === "complete") {
            terminal = true;
            setRenders((current) => [
              event.render,
              ...current.filter((item) => item.id !== event.render.id),
            ]);
            setJob({
              phase: "complete",
              stage: "finalizing",
              message: "Finished Reel saved locally.",
              progress: 1,
              error: null,
              render: event.render,
            });
            onCompleteRef.current?.(event.render);
            return;
          }
          if (event.type === "error") {
            terminal = true;
            setJob({
              phase: "error",
              stage: null,
              message: null,
              progress: null,
              error: event.message,
              render: null,
            });
            return;
          }
        }
        if (token !== jobIdRef.current) return;
        if (!terminal) {
          setJob({
            phase: "error",
            stage: null,
            message: null,
            progress: null,
            error: "The local Auto Reel stream ended before finishing.",
            render: null,
          });
        }
      } catch (error) {
        if (token !== jobIdRef.current || isAbortError(error) || controller.signal.aborted) return;
        setJob({
          phase: "error",
          stage: null,
          message: null,
          progress: null,
          error:
            error instanceof TypeError
              ? "Could not reach the local Auto Reel engine."
              : error instanceof Error
                ? error.message
                : "The Auto Reel render failed.",
          render: null,
        });
      } finally {
        if (abortRef.current === controller) abortRef.current = null;
      }
    })();
  }, []);

  const cancelRender = useCallback(() => {
    jobIdRef.current += 1;
    abortRef.current?.abort();
    abortRef.current = null;
    setJob((current) =>
      current.phase === "running"
        ? {
            phase: "idle",
            stage: null,
            message: "Render cancelled. Nothing was saved.",
            progress: null,
            error: null,
            render: null,
          }
        : current,
    );
  }, []);

  const deleteRender = useCallback(
    async (id: string): Promise<boolean> => {
      try {
        const response = await fetch(`/api/renders/${encodeURIComponent(id)}`, {
          method: "DELETE",
        });
        if (!response.ok && response.status !== 404) {
          throw new Error(`Could not delete render (${response.status}).`);
        }
        setRenders((current) => current.filter((item) => item.id !== id));
        setLibraryError(null);
        return true;
      } catch (error) {
        setLibraryError(
          error instanceof Error ? error.message : "Could not delete the render.",
        );
        return false;
      }
    },
    [],
  );

  return {
    renders,
    rendersLoading,
    libraryError,
    job,
    startRender,
    startAutoReel,
    cancelRender,
    refreshRenders,
    deleteRender,
  };
}

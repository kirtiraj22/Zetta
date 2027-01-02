/**
 * Async render job manager for MCP/host clients.
 *
 * Jobs wrap the same shared workspace render service and local FFmpeg engine
 * as Studio renders, exposing progress, status, cancellation and the finished
 * file/record. No simulated work is performed here: every job is a real engine
 * run or a real, persisted engine error.
 */

import { randomUUID } from "node:crypto";
import type { RenderStreamEvent } from "@/features/rendering/contracts";
import type { RenderRecord } from "@/features/studio/types";
import { getRenderFilePath } from "@/server/local-processing/render/library";
import { RenderEngineError } from "@/server/local-processing/render/engine";
import { AutoReelRenderError } from "@/server/local-processing/render/auto-reel/engine";
import { EditingServiceError } from "./errors";
import { requireFfmpegPath, runWorkspaceProjectRender } from "./render-service";

export type RenderJobStatus =
  | "queued"
  | "running"
  | "cancelling"
  | "cancelled"
  | "succeeded"
  | "failed";

export interface RenderJobEvent {
  at: string;
  type: RenderStreamEvent["type"];
  stage?: string;
  progress?: number;
  message?: string;
  code?: string;
}

export interface RenderJobSnapshot {
  id: string;
  projectId: string;
  status: RenderJobStatus;
  progress: number;
  stage: string | null;
  message: string | null;
  createdAt: string;
  startedAt: string | null;
  finishedAt: string | null;
  error: { code: string; message: string } | null;
  render: RenderRecord | null;
  outputPath: string | null;
  events: RenderJobEvent[];
}

interface RenderJobInternal {
  snapshot: RenderJobSnapshot;
  controller: AbortController;
  promise: Promise<void>;
}

const TERMINAL: readonly RenderJobStatus[] = ["succeeded", "failed", "cancelled"];

function publicSnapshot(job: RenderJobInternal): RenderJobSnapshot {
  return {
    ...job.snapshot,
    events: job.snapshot.events.slice(-60),
  };
}

export class RenderJobManager {
  private readonly jobs = new Map<string, RenderJobInternal>();
  private readonly roots: readonly string[];
  private readonly maxJobs: number;
  private readonly ffmpegPath?: string;
  private readonly fontsDir?: string;

  constructor(options: {
    roots: readonly string[];
    ffmpegPath?: string;
    fontsDir?: string;
    maxJobs?: number;
  }) {
    this.roots = [...options.roots];
    this.ffmpegPath = options.ffmpegPath;
    this.fontsDir = options.fontsDir;
    this.maxJobs = Math.max(4, options.maxJobs ?? 50);
  }

  private prune(): void {
    if (this.jobs.size <= this.maxJobs) return;
    const finished = [...this.jobs.values()]
      .filter((job) => TERMINAL.includes(job.snapshot.status))
      .sort((a, b) => (a.snapshot.createdAt > b.snapshot.createdAt ? 1 : -1));
    while (this.jobs.size > this.maxJobs && finished.length > 0) {
      const oldest = finished.shift();
      if (oldest) this.jobs.delete(oldest.snapshot.id);
    }
  }

  private recordEvent(job: RenderJobInternal, event: RenderStreamEvent): void {
    const at = new Date().toISOString();
    const entry: RenderJobEvent = { at, type: event.type };
    if (event.type === "stage") {
      job.snapshot.stage = event.stage;
      job.snapshot.message = event.message;
      entry.stage = event.stage;
      entry.message = event.message;
    } else if (event.type === "progress") {
      job.snapshot.progress = Math.min(1, Math.max(0, event.progress));
      if (event.message) {
        job.snapshot.message = event.message;
        entry.message = event.message;
      }
      entry.progress = job.snapshot.progress;
    } else if (event.type === "complete") {
      job.snapshot.progress = 1;
      job.snapshot.render = event.render;
      job.snapshot.outputPath = getRenderFilePath(event.render.id);
      entry.progress = 1;
    } else if (event.type === "error") {
      job.snapshot.error = { code: event.code, message: event.message };
      entry.code = event.code;
      entry.message = event.message;
    }
    job.snapshot.events.push(entry);
  }

  async startRender(projectId: string): Promise<RenderJobSnapshot> {
    if (!projectId) {
      throw new EditingServiceError("invalid-request", "A projectId is required to start a render.");
    }
    // Validate ffmpeg availability and project existence before creating a job.
    requireFfmpegPath();
    const now = new Date().toISOString();
    const id = `job-${randomUUID()}`;
    const controller = new AbortController();
    const snapshot: RenderJobSnapshot = {
      id,
      projectId,
      status: "queued",
      progress: 0,
      stage: null,
      message: "Queued for local rendering.",
      createdAt: now,
      startedAt: null,
      finishedAt: null,
      error: null,
      render: null,
      outputPath: null,
      events: [],
    };
    const job: RenderJobInternal = {
      snapshot,
      controller,
      promise: Promise.resolve(),
    };
    this.jobs.set(id, job);
    this.prune();

    job.promise = (async () => {
      if (controller.signal.aborted) {
        job.snapshot.status = "cancelled";
        job.snapshot.finishedAt = new Date().toISOString();
        return;
      }
      job.snapshot.status = "running";
      job.snapshot.startedAt = new Date().toISOString();
      job.snapshot.message = "Starting local render…";
      try {
        const render = await runWorkspaceProjectRender({
          projectId,
          roots: this.roots,
          ffmpegPath: this.ffmpegPath,
          fontsDir: this.fontsDir,
          signal: controller.signal,
          emit: (event) => this.recordEvent(job, event),
        });
        job.snapshot.status = "succeeded";
        job.snapshot.render = render;
        job.snapshot.outputPath = getRenderFilePath(render.id);
        job.snapshot.progress = 1;
        job.snapshot.error = null;
      } catch (error) {
        if (
          controller.signal.aborted ||
          ((error instanceof RenderEngineError || error instanceof AutoReelRenderError) &&
            error.code === "cancelled")
        ) {
          job.snapshot.status = "cancelled";
          job.snapshot.message = "Render cancelled.";
          job.snapshot.error = null;
        } else {
          job.snapshot.status = "failed";
          const code =
            error instanceof RenderEngineError || error instanceof AutoReelRenderError
              ? error.code
              : "render-failed";
          const message = error instanceof Error ? error.message : "The local render failed.";
          job.snapshot.error = { code, message };
          job.snapshot.message = message;
        }
      } finally {
        job.snapshot.finishedAt = new Date().toISOString();
      }
    })();
    // Jobs clean themselves up in the background; startRender returns at once.
    void job.promise.catch(() => undefined);
    return publicSnapshot(job);
  }

  getRenderStatus(jobId: string): RenderJobSnapshot {
    const job = this.jobs.get(jobId);
    if (!job) {
      throw new EditingServiceError("not-found", `Render job ${jobId} was not found.`);
    }
    return publicSnapshot(job);
  }

  async waitForRender(jobId: string, timeoutMs = 600_000): Promise<RenderJobSnapshot> {
    const job = this.jobs.get(jobId);
    if (!job) throw new EditingServiceError("not-found", `Render job ${jobId} was not found.`);
    await Promise.race([
      job.promise,
      new Promise<void>((_, reject) =>
        setTimeout(() => reject(new Error("Timed out waiting for render job completion.")), timeoutMs),
      ),
    ]);
    return publicSnapshot(job);
  }

  cancelRender(jobId: string): RenderJobSnapshot {
    const job = this.jobs.get(jobId);
    if (!job) {
      throw new EditingServiceError("not-found", `Render job ${jobId} was not found.`);
    }
    if (TERMINAL.includes(job.snapshot.status)) {
      return publicSnapshot(job);
    }
    job.snapshot.status = "cancelling";
    job.snapshot.message = "Cancelling the local render…";
    job.controller.abort();
    return publicSnapshot(job);
  }

  listRenders(projectId?: string): RenderJobSnapshot[] {
    return [...this.jobs.values()]
      .filter((job) => !projectId || job.snapshot.projectId === projectId)
      .sort((a, b) => b.snapshot.createdAt.localeCompare(a.snapshot.createdAt))
      .map(publicSnapshot);
  }

  getRender(jobId: string): { job: RenderJobSnapshot; outputPath: string | null; record: RenderRecord | null } {
    const job = this.getRenderStatus(jobId);
    if (job.status !== "succeeded" || !job.render) {
      throw new EditingServiceError(
        "conflict",
        `Render job ${jobId} has not completed successfully (status: ${job.status}).`,
      );
    }
    return {
      job,
      outputPath: job.outputPath ?? getRenderFilePath(job.render.id),
      record: job.render,
    };
  }

  activeCount(): number {
    return [...this.jobs.values()].filter((job) => !TERMINAL.includes(job.snapshot.status)).length;
  }
}

"use client";

import {
  Check,
  Download,
  LoaderCircle,
  RotateCcw,
  TriangleAlert,
  X,
} from "lucide-react";
import { cn, formatBytes } from "@/lib/utils";
import type { TranscriptionUiModel } from "../transcription-model";

interface TranscriptionStatusProps {
  model: TranscriptionUiModel;
  onSetup: () => void;
  onRetry: () => void;
  onCancel: () => void;
  onRefresh: () => void;
  compact?: boolean;
}

const ACTION_BUTTON =
  "inline-flex min-h-8 items-center justify-center gap-1.5 rounded-[9px] bg-ink px-2.5 py-1.5 text-center text-[11.5px] font-medium leading-[1.15] text-paper transition-colors hover:bg-ink-soft disabled:cursor-not-allowed disabled:opacity-50";
const QUIET_BUTTON =
  "inline-flex h-8 items-center justify-center gap-1.5 rounded-[9px] border border-line-strong bg-white/75 px-2.5 text-[11.5px] font-medium text-ink-soft transition-colors hover:border-ink/30 hover:text-ink disabled:cursor-not-allowed disabled:opacity-50";

function ProgressBar({ progress }: { progress: number | null }) {
  return (
    <div
      className="h-1.5 overflow-hidden rounded-full bg-line"
      role="progressbar"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={progress === null ? undefined : Math.round(progress * 100)}
    >
      <div
        className={cn(
          "h-full rounded-full bg-accent transition-[width] duration-300",
          progress === null && "w-1/3 animate-pulse",
        )}
        style={progress === null ? undefined : { width: `${Math.round(progress * 100)}%` }}
      />
    </div>
  );
}

export function TranscriptionStatus({
  model,
  onSetup,
  onRetry,
  onCancel,
  onRefresh,
  compact = false,
}: TranscriptionStatusProps) {
  const runtime = model.runtime;
  const setup = model.setup;

  if (model.status === "checking") {
    return (
      <div className="rounded-[14px] border border-line bg-white/60 px-3 py-2.5">
        <div className="flex items-center gap-2 text-[12px] font-medium text-ink-soft">
          <LoaderCircle className="size-3.5 shrink-0 animate-spin text-muted" />
          <span>{model.stageMessage ?? "Checking local speech tools…"}</span>
        </div>
      </div>
    );
  }

  if (model.status === "processing") {
    const percent = model.progress === null ? null : Math.round(model.progress * 100);
    return (
      <div className="rounded-[14px] border border-line bg-white/75 px-3 py-2.5">
        <div className="flex items-start justify-between gap-2">
          <div className="flex min-w-0 items-start gap-2">
            <LoaderCircle className="mt-0.5 size-3.5 shrink-0 animate-spin text-accent" />
            <div className="min-w-0">
              <p className="text-[12px] font-medium leading-snug text-ink">Transcribing locally…</p>
              <p className="mt-0.5 text-[11.5px] leading-snug text-muted">
                {model.stageMessage ?? "Running local speech recognition"}
                {percent !== null ? ` · ${percent}%` : ""}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onCancel}
            aria-label="Cancel local transcription"
            title="Cancel transcription"
            className="-mr-1 -mt-1 inline-flex size-7 shrink-0 items-center justify-center rounded-full text-muted transition-colors hover:bg-ink/5 hover:text-ink"
          >
            <X className="size-3.5" />
          </button>
        </div>
        <div className="mt-2">
          <ProgressBar progress={model.progress} />
        </div>
        <p className="mt-1.5 text-[10.5px] leading-relaxed text-faint">
          whisper.cpp on this CPU · no cloud service
        </p>
      </div>
    );
  }

  if (model.status === "complete") {
    return (
      <div className="rounded-[14px] border border-positive/20 bg-positive-soft/45 px-3 py-2.5">
        <div className="flex items-center gap-2">
          <span className="flex size-5 shrink-0 items-center justify-center rounded-full bg-positive text-white">
            <Check className="size-3" strokeWidth={3} />
          </span>
          <div className="min-w-0">
            <p className="text-[12px] font-medium leading-tight text-ink">Transcript generated</p>
            <p className="mt-0.5 truncate font-mono text-[10.5px] text-ink-soft/75">
              {model.wordCount} words · {model.transcript?.model ?? runtime?.whisper.model.id}
            </p>
          </div>
        </div>
      </div>
    );
  }

  if (model.status === "saved") {
    return (
      <div className="rounded-[14px] border border-line bg-white/60 px-3 py-2.5">
        <p className="text-[12px] font-medium leading-snug text-ink-soft">
          Saved transcript · {model.transcriptSource?.fileName ?? "previous clip"}
        </p>
        <p className="mt-1 text-[11px] leading-relaxed text-muted">
          Import the same clip again to reuse it with real timing.
        </p>
      </div>
    );
  }

  if (model.status === "idle") {
    return (
      <div className="rounded-[14px] border border-line bg-white/55 px-3 py-2.5">
        <div className="flex items-center gap-2">
          <span className="size-1.5 shrink-0 rounded-full bg-positive" aria-hidden="true" />
          <p className="text-[11.5px] font-medium leading-snug text-ink-soft">
            Local transcription ready
          </p>
        </div>
        <p className="mt-1 pl-3.5 text-[11px] leading-relaxed text-muted">
          {compact
            ? "Import a clip to transcribe automatically on this machine."
            : `${runtime?.whisper.model.label ?? "Whisper"} runs on this machine with CPU whisper.cpp. Import a clip to transcribe automatically.`}
        </p>
      </div>
    );
  }

  if (model.status === "error") {
    return (
      <div className="rounded-[14px] border border-accent/25 bg-accent-soft/50 px-3 py-2.5">
        <div className="flex items-start gap-2">
          <TriangleAlert className="mt-0.5 size-3.5 shrink-0 text-accent-deep" />
          <div className="min-w-0 flex-1">
            <p className="text-[12px] font-medium leading-snug text-ink">
              {model.errorCode === "network"
                ? "Local processor unavailable"
                : "Transcription didn’t finish"}
            </p>
            <p className="mt-1 text-[11.5px] leading-relaxed text-ink-soft/85">
              {model.errorMessage ?? "Local transcription failed."}
            </p>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {model.hasClip && model.errorCode !== "network" ? (
                <button type="button" onClick={onRetry} className={ACTION_BUTTON}>
                  <RotateCcw className="size-3.5" />
                  Try again
                </button>
              ) : null}
              <button type="button" onClick={onRefresh} className={QUIET_BUTTON}>
                Check local tools
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // needs-setup
  const engineNeeded =
    Boolean(runtime?.downloads.engine.needed) && Boolean(runtime?.downloads.engine.supported);
  const modelNeeded =
    Boolean(runtime?.downloads.model.needed) && Boolean(runtime?.downloads.model.supported);
  const blockingIssue = runtime?.issues.find((issue) => issue.actionable !== "download") ?? null;
  const downloadable =
    Boolean(runtime) && !blockingIssue && (engineNeeded || modelNeeded);
  const downloadBytes =
    (engineNeeded && runtime ? runtime.downloads.engine.sizeBytes : 0) +
    (modelNeeded && runtime ? runtime.downloads.model.sizeBytes : 0);
  const downloadParts = [
    engineNeeded && runtime ? runtime.downloads.engine.label : null,
    modelNeeded && runtime ? runtime.downloads.model.label : null,
  ].filter((part): part is string => Boolean(part));
  const issues = runtime?.issues ?? [];

  return (
    <div className="rounded-[14px] border border-warning/25 bg-warning-soft/65 px-3 py-2.5">
      <div className="flex items-start gap-2">
        <TriangleAlert className="mt-0.5 size-3.5 shrink-0 text-warning" />
        <div className="min-w-0 flex-1">
          <p className="text-[12px] font-medium leading-snug text-ink">
            Local transcription needs setup
          </p>
          <p className="mt-1 text-[11.5px] leading-relaxed text-ink-soft/85">
            {downloadable
              ? "Nothing has been downloaded yet. Zetta runs whisper.cpp on this machine only after you choose to install it."
              : "Automatic transcription is not ready on this machine. Import still works for the manual phrase sheet."}
          </p>

          {setup.active ? (
            <div className="mt-2.5 rounded-[10px] border border-white/60 bg-white/60 px-2.5 py-2">
              <div className="flex items-center gap-2 text-[11.5px] font-medium text-ink">
                <LoaderCircle className="size-3.5 shrink-0 animate-spin text-accent" />
                <span className="min-w-0 flex-1 truncate">{setup.message ?? "Setting up…"}</span>
                {setup.progress !== null ? (
                  <span className="font-mono text-[10px] tabular-nums text-muted">
                    {Math.round(setup.progress * 100)}%
                  </span>
                ) : null}
              </div>
              <div className="mt-2">
                <ProgressBar progress={setup.progress} />
              </div>
            </div>
          ) : null}

          {setup.error ? (
            <p
              role="alert"
              className="mt-2 rounded-[10px] border border-accent/20 bg-white/70 px-2.5 py-2 text-[11px] leading-relaxed text-accent-deep"
            >
              {setup.error}
            </p>
          ) : null}

          {!compact && issues.length > 0 ? (
            <ul className="mt-2 space-y-1 text-[11px] leading-relaxed text-ink-soft/80">
              {issues.map((issue) => (
                <li key={`${issue.component}-${issue.code}`}>{issue.message}</li>
              ))}
            </ul>
          ) : compact && blockingIssue ? (
            <p className="mt-2 text-[11px] leading-relaxed text-ink-soft/80">
              {blockingIssue.message}
            </p>
          ) : null}

          {downloadable ? (
            <div className="mt-2.5">
              <button
                type="button"
                onClick={onSetup}
                disabled={setup.active}
                className={cn(ACTION_BUTTON, "w-full")}
              >
                {setup.active ? (
                  <LoaderCircle className="size-3.5 animate-spin" />
                ) : (
                  <Download className="size-3.5" />
                )}
                {setup.active
                  ? "Installing local speech tools…"
                  : `Download speech tools · ${formatBytes(downloadBytes)}`}
              </button>
              {!compact ? (
                <p className="mt-1.5 text-[10.5px] leading-relaxed text-muted">
                  {downloadParts.join(" + ")}. One-time download from GitHub and Hugging Face to
                  ./.zetta on this machine.
                </p>
              ) : null}
            </div>
          ) : !setup.active ? (
            <div className="mt-2.5 flex flex-wrap gap-1.5">
              <button
                type="button"
                onClick={onRefresh}
                disabled={model.runtimeLoading}
                className={QUIET_BUTTON}
              >
                <RotateCcw className="size-3.5" />
                Check again
              </button>
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}

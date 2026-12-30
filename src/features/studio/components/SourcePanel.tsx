"use client";

import { useRef, useState } from "react";
import {
  Check,
  Film,
  LoaderCircle,
  ShieldCheck,
  TriangleAlert,
  Upload,
  X,
} from "lucide-react";
import { cn, formatBytes, formatDuration } from "@/lib/utils";
import { Badge } from "@/components/ui/primitives";
import { UPCOMING_STYLES } from "../constants";
import type { VideoMeta } from "../types";
import type { LocalVideo } from "../hooks/useLocalVideo";
import type { TranscriptionUiModel } from "../transcription-model";
import { TranscriptionStatus } from "./TranscriptionStatus";

interface SourcePanelProps {
  video: LocalVideo | null;
  meta: VideoMeta | null;
  error: string | null;
  isLoading: boolean;
  onSelectFile: (file: File | null | undefined) => void;
  onClear: () => void;
  transcription: TranscriptionUiModel;
  onSetupTranscription: () => void;
  onRetryTranscription: () => void;
  onCancelTranscription: () => void;
  onRefreshTranscription: () => void;
}

function SectionHeader({ index, title }: { index: string; title: string }) {
  return (
    <div className="mb-3 flex items-center gap-2">
      <span className="font-mono text-[10.5px] font-medium tracking-[0.14em] text-faint">{index}</span>
      <h2 className="text-[13px] font-semibold tracking-[-0.01em] text-ink">{title}</h2>
    </div>
  );
}

export function SourcePanel({
  video,
  meta,
  error,
  isLoading,
  onSelectFile,
  onClear,
  transcription,
  onSetupTranscription,
  onRetryTranscription,
  onCancelTranscription,
  onRefreshTranscription,
}: SourcePanelProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [isDragging, setIsDragging] = useState(false);

  function openPicker() {
    inputRef.current?.click();
  }

  function handleDrop(event: React.DragEvent<HTMLDivElement>) {
    event.preventDefault();
    setIsDragging(false);
    onSelectFile(event.dataTransfer.files?.[0]);
  }

  function handleDragOver(event: React.DragEvent<HTMLDivElement>) {
    event.preventDefault();
    event.dataTransfer.dropEffect = "copy";
    if (!isDragging) setIsDragging(true);
  }

  function handleDragLeave(event: React.DragEvent<HTMLDivElement>) {
    if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
      setIsDragging(false);
    }
  }

  const metaLine = video
    ? [
        formatBytes(video.file.size),
        meta && meta.duration > 0 ? formatDuration(meta.duration) : null,
        meta && meta.width > 0 ? `${meta.width}×${meta.height}` : null,
      ]
        .filter(Boolean)
        .join(" · ")
    : "";

  return (
    <div className="flex flex-col">
      {/* ---------------------------------------------------------- */}
      {/*  Source                                                     */}
      {/* ---------------------------------------------------------- */}
      <section className="border-b border-line p-4 sm:p-5">
        <SectionHeader index="01" title="Source" />

        <input
          ref={inputRef}
          type="file"
          accept="video/*"
          className="sr-only"
          tabIndex={-1}
          aria-hidden="true"
          onChange={(event) => {
            onSelectFile(event.target.files?.[0]);
            event.target.value = "";
          }}
        />

        {video ? (
          <div
            onDragOver={handleDragOver}
            onDragLeave={handleDragLeave}
            onDrop={handleDrop}
            className={cn(
              "rounded-[16px] border border-line bg-white/80 p-3 transition-colors",
              isDragging && "border-accent bg-accent-soft/50",
            )}
          >
            <div className="flex items-start gap-3">
              <span className="flex size-11 shrink-0 items-center justify-center rounded-[12px] bg-night text-paper">
                {isLoading ? (
                  <LoaderCircle className="size-4 animate-spin" />
                ) : (
                  <Film className="size-4" />
                )}
              </span>
              <div className="min-w-0 flex-1">
                <p className="truncate text-[13px] font-medium text-ink" title={video.file.name}>
                  {video.file.name}
                </p>
                <p className="mt-1 font-mono text-[10.5px] leading-relaxed text-muted">
                  {metaLine || (isLoading ? "Reading clip…" : "Preparing preview…")}
                </p>
              </div>
              <button
                type="button"
                onClick={onClear}
                aria-label="Remove clip"
                title="Remove clip"
                className="-mr-1 -mt-1 inline-flex size-7 shrink-0 items-center justify-center rounded-full text-muted transition-colors hover:bg-ink/5 hover:text-ink"
              >
                <X className="size-4" />
              </button>
            </div>

            <div className="mt-3 flex items-center justify-between gap-2">
              <span className="font-mono text-[10px] uppercase tracking-[0.14em] text-faint">
                {isDragging ? "Drop to replace" : "Local file only"}
              </span>
              <button
                type="button"
                onClick={openPicker}
                className="rounded-lg px-2 py-1 text-[12px] font-medium text-ink underline decoration-line-strong underline-offset-4 transition-colors hover:decoration-ink"
              >
                Replace clip
              </button>
            </div>
          </div>
        ) : (
          <div
            onDragOver={handleDragOver}
            onDragLeave={handleDragLeave}
            onDrop={handleDrop}
          >
            <button
              type="button"
              onClick={openPicker}
              className={cn(
                "group flex w-full flex-col items-center justify-center rounded-[16px] border border-dashed px-4 py-7 text-center transition-colors",
                isDragging
                  ? "border-accent bg-accent-soft/60"
                  : "border-line-strong bg-white/55 hover:border-ink/35 hover:bg-white",
              )}
            >
              <span className="flex size-10 items-center justify-center rounded-full bg-ink text-paper transition-transform group-hover:-translate-y-0.5">
                <Upload className="size-4" />
              </span>
              <span className="mt-3 text-[13.5px] font-medium text-ink">
                {isDragging ? "Drop your clip" : "Import a clip"}
              </span>
              <span className="mt-1 text-[12px] leading-snug text-muted">
                Drop an MP4, MOV or WebM here, or click to browse
              </span>
            </button>
          </div>
        )}

        {error ? (
          <p
            role="alert"
            className="mt-3 flex items-start gap-2 rounded-[12px] border border-accent/20 bg-accent-soft/60 px-3 py-2.5 text-[12px] leading-snug text-accent-deep"
          >
            <TriangleAlert className="mt-0.5 size-3.5 shrink-0" />
            <span>{error}</span>
          </p>
        ) : null}

        <p className="mt-3 flex items-start gap-1.5 text-[11.5px] leading-snug text-muted">
          <ShieldCheck className="mt-0.5 size-3.5 shrink-0 text-positive" />
          Previewed in your browser. Transcription runs locally on this machine — nothing goes to
          a cloud service.
        </p>

        <div className="mt-3">
          <TranscriptionStatus
            model={transcription}
            onSetup={onSetupTranscription}
            onRetry={onRetryTranscription}
            onCancel={onCancelTranscription}
            onRefresh={onRefreshTranscription}
            compact
          />
        </div>
      </section>

      {/* ---------------------------------------------------------- */}
      {/*  Style                                                      */}
      {/* ---------------------------------------------------------- */}
      <section className="p-4 sm:p-5">
        <SectionHeader index="02" title="Editing style" />

        <div
          role="radio"
          aria-checked="true"
          aria-label="Billboard style, selected"
          className="rounded-[16px] border border-ink bg-white p-3.5 shadow-[0_1px_0_rgba(12,12,13,0.05)]"
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className="font-billboard text-[20px] uppercase leading-none tracking-[-0.01em] text-ink">
                Billboard
              </span>
              <Badge tone="live">Selected</Badge>
            </div>
            <span className="flex size-6 items-center justify-center rounded-full bg-ink text-paper">
              <Check className="size-3.5" strokeWidth={2.5} />
            </span>
          </div>
          <p className="mt-2 text-[12.5px] leading-relaxed text-muted">
            Oversized words behind the speaker, kinetic lead captions and a slow camera push on
            every phrase.
          </p>
        </div>

        <div className="mt-5">
          <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-faint">
            Next on the bench
          </p>
          <ul className="mt-2.5 space-y-2.5">
            {UPCOMING_STYLES.map((style) => (
              <li key={style.id} className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-[12.5px] font-medium leading-tight text-ink-soft">{style.name}</p>
                  <p className="mt-0.5 line-clamp-2 text-[11.5px] leading-snug text-muted">{style.idea}</p>
                </div>
                <Badge tone="planned" className="mt-0.5 shrink-0">
                  {style.status}
                </Badge>
              </li>
            ))}
          </ul>
          <p className="mt-4 rounded-[12px] bg-paper-deep/60 px-3 py-2.5 text-[11.5px] leading-relaxed text-muted">
            Billboard owns its default type, palette, placement and motion. Type, colour and
            output controls are optional tweaks; the other styles are still sketches.
          </p>
        </div>
      </section>
    </div>
  );
}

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
import { STYLE_CATALOG } from "@/features/styles/catalog";
import type { StyleId, VideoMeta } from "../types";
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
  styleId: StyleId;
  onSelectStyle: (styleId: StyleId) => void;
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
  styleId,
  onSelectStyle,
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
        <p className="-mt-1 mb-3 text-[11.5px] leading-relaxed text-muted">
          Pick a designed recipe. Each style owns its type, palette, motion, cuts and sound;
          every step is editable afterwards.
        </p>

        <div role="radiogroup" aria-label="Editing style" className="space-y-2">
          {STYLE_CATALOG.map((style) => {
            const selected = style.id === styleId;
            const colors = style.defaults.palette;
            return (
              <button
                key={style.id}
                type="button"
                role="radio"
                aria-checked={selected}
                aria-label={`${style.name} style${selected ? ", selected" : ""}`}
                onClick={() => onSelectStyle(style.id as StyleId)}
                className={cn(
                  "group flex w-full items-start gap-3 rounded-[14px] border p-3 text-left transition-[border-color,background-color,box-shadow]",
                  selected
                    ? "border-ink bg-white shadow-[0_1px_0_rgba(12,12,13,0.06)]"
                    : "border-line bg-white/45 hover:border-line-strong hover:bg-white/80",
                )}
              >
                <span
                  className="relative mt-0.5 flex h-11 w-9 shrink-0 flex-col items-center justify-center gap-1 overflow-hidden rounded-[8px] border border-black/10"
                  style={{ backgroundColor: colors.background, color: colors.foreground }}
                  aria-hidden="true"
                >
                  <span
                    className="h-[3px] w-4 rounded-full"
                    style={{ backgroundColor: colors.accent }}
                  />
                  <span
                    className="h-1.5 w-5 rounded-full"
                    style={{ backgroundColor: colors.foreground }}
                  />
                  <span
                    className="h-[2px] w-3 rounded-full opacity-70"
                    style={{ backgroundColor: colors.foreground }}
                  />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="flex items-center justify-between gap-2">
                    <span className="text-[13px] font-semibold leading-tight tracking-[-0.01em] text-ink">
                      {style.name}
                    </span>
                    {selected ? (
                      <span className="flex size-5 shrink-0 items-center justify-center rounded-full bg-ink text-paper">
                        <Check className="size-3" strokeWidth={2.6} />
                      </span>
                    ) : (
                      <span className="rounded-full border border-line px-1.5 py-0.5 font-mono text-[8.5px] uppercase tracking-[0.1em] text-faint">
                        Live
                      </span>
                    )}
                  </span>
                  <span className="mt-1 block text-[11.5px] leading-snug text-muted">
                    {style.tagline}
                  </span>
                  <span className="mt-1.5 block font-mono text-[9.5px] uppercase tracking-[0.1em] text-faint">
                    {style.bestFor.slice(0, 2).join(" · ")}
                  </span>
                </span>
              </button>
            );
          })}
        </div>

        <p className="mt-3 rounded-[12px] bg-paper-deep/60 px-3 py-2.5 text-[11px] leading-relaxed text-muted">
          Switching styles applies that recipe&apos;s typography and palette defaults. Type,
          colour, phrases and output stay available as optional fine-tunes in the inspector.
        </p>
      </section>
    </div>
  );
}

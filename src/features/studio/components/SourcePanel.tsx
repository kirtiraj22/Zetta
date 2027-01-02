"use client";

import { useRef, useState } from "react";
import {
  Check,
  Film,
  Image as ImageIcon,
  LoaderCircle,
  Music2,
  Plus,
  ShieldCheck,
  TriangleAlert,
  Upload,
  X,
} from "lucide-react";
import { cn, formatBytes, formatDuration } from "@/lib/utils";
import { STYLE_CATALOG } from "@/features/styles/catalog";
import type { MediaAsset } from "@/features/editing/contracts";
import type { StyleId, VideoMeta } from "../types";
import type { LocalVideo } from "../hooks/useLocalVideo";
import type { TranscriptionUiModel } from "../transcription-model";
import { mediaBadgeLabel } from "../media";
import { TranscriptionStatus } from "./TranscriptionStatus";

interface SourcePanelProps {
  video: LocalVideo | null;
  meta: VideoMeta | null;
  error: string | null;
  mediaError?: string | null;
  isLoading: boolean;
  media: MediaAsset[];
  hasRuntimeFile: (assetId: string) => boolean;
  onSelectFiles: (files: File[]) => void;
  onReattachMedia: (assetId: string, file: File) => void;
  onRemoveMedia: (assetId: string) => void;
  onClear: () => void;
  transcription: TranscriptionUiModel;
  onSetupTranscription: () => void;
  onRetryTranscription: () => void;
  onCancelTranscription: () => void;
  onRefreshTranscription: () => void;
  styleId: StyleId;
  onSelectStyle: (styleId: StyleId) => void;
  autoReelBrief?: string;
  onAutoReelBriefChange?: (value: string) => void;
}

function SectionHeader({ index, title }: { index: string; title: string }) {
  return (
    <div className="mb-3 flex items-center gap-2">
      <span className="font-mono text-[10.5px] font-medium tracking-[0.14em] text-faint">{index}</span>
      <h2 className="text-[13px] font-semibold tracking-[-0.01em] text-ink">{title}</h2>
    </div>
  );
}

function KindIcon({ kind }: { kind: MediaAsset["kind"] }) {
  if (kind === "image") return <ImageIcon className="size-4" />;
  if (kind === "audio") return <Music2 className="size-4" />;
  return <Film className="size-4" />;
}

export function SourcePanel({
  video,
  meta,
  error,
  mediaError,
  isLoading,
  media,
  hasRuntimeFile,
  onSelectFiles,
  onReattachMedia,
  onRemoveMedia,
  onClear,
  transcription,
  onSetupTranscription,
  onRetryTranscription,
  onCancelTranscription,
  onRefreshTranscription,
  styleId,
  onSelectStyle,
  autoReelBrief,
  onAutoReelBriefChange,
}: SourcePanelProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [pendingReattachId, setPendingReattachId] = useState<string | null>(null);

  function openPicker() {
    setPendingReattachId(null);
    inputRef.current?.click();
  }

  function openReattach(assetId: string) {
    setPendingReattachId(assetId);
    inputRef.current?.click();
  }

  function handleFiles(fileList: FileList | null | undefined) {
    const files = Array.from(fileList ?? []);
    if (files.length === 0) return;
    if (pendingReattachId) {
      onReattachMedia(pendingReattachId, files[0]);
    } else {
      onSelectFiles(files);
    }
  }

  function handleDrop(event: React.DragEvent<HTMLDivElement>) {
    event.preventDefault();
    setIsDragging(false);
    setPendingReattachId(null);
    const files = Array.from(event.dataTransfer.files ?? []);
    if (files.length > 0) onSelectFiles(files);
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

  const hasVisual = media.some((asset) => asset.kind === "video" || asset.kind === "image");
  const hasPrimaryVideo = video !== null;

  return (
    <div className="flex flex-col">
      <section className="border-b border-line p-4 sm:p-5">
        <SectionHeader index="01" title="Source" />

        <input
          ref={inputRef}
          type="file"
          accept="video/*,image/*,audio/*"
          multiple
          className="sr-only"
          tabIndex={-1}
          aria-hidden="true"
          onChange={(event) => {
            handleFiles(event.target.files);
            event.target.value = "";
            setPendingReattachId(null);
          }}
        />

        <div
          onDragOver={handleDragOver}
          onDragLeave={handleDragLeave}
          onDrop={handleDrop}
          className={cn(
            "rounded-[16px] transition-colors",
            media.length > 0 && "border border-line bg-white/55 p-2",
            media.length > 0 && isDragging && "border-accent bg-accent-soft/50",
          )}
        >
          {media.length > 0 ? (
            <ul className="space-y-1.5" aria-label="Media library">
              {media.map((asset, index) => {
                const attached = hasRuntimeFile(asset.id);
                const isPrimary = asset.kind === "video" && hasPrimaryVideo && index === 0;
                const metaParts = [
                  mediaBadgeLabel(asset.kind),
                  asset.sizeBytes ? formatBytes(asset.sizeBytes) : null,
                  asset.durationMs && asset.durationMs > 0
                    ? formatDuration(asset.durationMs / 1000)
                    : null,
                  asset.width && asset.height ? `${asset.width}×${asset.height}` : null,
                ].filter(Boolean);
                return (
                  <li
                    key={asset.id}
                    className={cn(
                      "rounded-[12px] border px-2.5 py-2",
                      attached ? "border-line bg-white/85" : "border-accent/45 bg-accent-soft/35",
                    )}
                  >
                    <div className="flex items-start gap-2.5">
                      <span
                        className={cn(
                          "mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-[10px]",
                          asset.kind === "audio"
                            ? "bg-accent-soft text-accent-deep"
                            : asset.kind === "image"
                              ? "bg-paper-deep text-ink-soft"
                              : "bg-night text-paper",
                        )}
                        aria-hidden="true"
                      >
                        {asset.id === (index === 0 ? media[0]?.id : undefined) &&
                        isLoading &&
                        asset.kind === "video" ? (
                          <LoaderCircle className="size-4 animate-spin" />
                        ) : (
                          <KindIcon kind={asset.kind} />
                        )}
                      </span>
                      <div className="min-w-0 flex-1">
                        <p
                          className="truncate text-[12.5px] font-medium text-ink"
                          title={asset.fileName}
                        >
                          {asset.fileName}
                        </p>
                        <p className="mt-0.5 font-mono text-[10px] leading-relaxed text-muted">
                          {metaParts.join(" · ")}
                          {isPrimary && meta?.width ? ` · preview ${meta.width}×${meta.height}` : ""}
                        </p>
                        {!attached ? (
                          <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                            <span className="text-[10.5px] leading-snug text-accent-deep">
                              File handle missing after reload.
                            </span>
                            <button
                              type="button"
                              onClick={() => openReattach(asset.id)}
                              className="rounded-md bg-accent px-1.5 py-0.5 text-[10px] font-semibold text-white transition-colors hover:bg-accent-deep"
                            >
                              Re-attach
                            </button>
                          </div>
                        ) : null}
                      </div>
                      <button
                        type="button"
                        onClick={() => onRemoveMedia(asset.id)}
                        aria-label={`Remove ${asset.fileName}`}
                        title="Remove from library"
                        className="-mr-1 -mt-1 inline-flex size-6 shrink-0 items-center justify-center rounded-full text-muted transition-colors hover:bg-ink/5 hover:text-ink"
                      >
                        <X className="size-3.5" />
                      </button>
                    </div>
                  </li>
                );
              })}
            </ul>
          ) : null}

          {media.length === 0 ? (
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
                {isDragging ? "Drop your media" : "Import media"}
              </span>
              <span className="mt-1 text-[12px] leading-snug text-muted">
                Drop video, images or audio, or click to browse. Add more than one file to build a
                timeline automatically.
              </span>
            </button>
          ) : (
            <div className="mt-2 flex items-center justify-between gap-2 px-0.5">
              <button
                type="button"
                onClick={openPicker}
                className="inline-flex items-center gap-1 rounded-lg px-1.5 py-1 text-[11.5px] font-medium text-ink underline decoration-line-strong underline-offset-4 transition-colors hover:decoration-ink"
              >
                <Plus className="size-3.5" />
                {isDragging ? "Drop to add" : "Add media"}
              </button>
              <button
                type="button"
                onClick={onClear}
                className="rounded-lg px-2 py-1 text-[11px] font-medium text-muted transition-colors hover:bg-ink/5 hover:text-ink"
              >
                Remove all
              </button>
            </div>
          )}
        </div>

        {error || mediaError ? (
          <p
            role="alert"
            className="mt-3 flex items-start gap-2 rounded-[12px] border border-accent/20 bg-accent-soft/60 px-3 py-2.5 text-[12px] leading-snug text-accent-deep"
          >
            <TriangleAlert className="mt-0.5 size-3.5 shrink-0" />
            <span>{error || mediaError}</span>
          </p>
        ) : null}

        <p className="mt-3 flex items-start gap-1.5 text-[11.5px] leading-snug text-muted">
          <ShieldCheck className="mt-0.5 size-3.5 shrink-0 text-positive" />
          Files stay on this machine. Multi-source compositions are composed by the local FFmpeg
          engine; browser preview is approximate.
        </p>

        {hasVisual && onAutoReelBriefChange ? (
          <div className="mt-3 rounded-[12px] border border-line bg-white/60 p-2.5">
            <label htmlFor="auto-reel-brief" className="block text-[11.5px] font-medium text-ink">
              Reel direction <span className="font-normal text-muted">(optional)</span>
            </label>
            <textarea
              id="auto-reel-brief"
              value={autoReelBrief ?? ""}
              onChange={(event) => onAutoReelBriefChange(event.target.value.slice(0, 600))}
              rows={2}
              maxLength={600}
              placeholder="e.g. Lead with the result, keep it warm and punchy."
              className="mt-1.5 w-full resize-none rounded-[9px] border border-line bg-paper px-2.5 py-2 text-[11.5px] leading-snug text-ink outline-none transition-colors placeholder:text-faint focus:border-ink/40"
            />
            <p className="mt-1.5 text-[10.5px] leading-snug text-muted">
              Make my Reel uses your first video as the talking head, your first audio file as optional
              music, and extra images or videos as supporting media.
            </p>
          </div>
        ) : null}

        {hasVisual ? (
          <div className="mt-3">
            <TranscriptionStatus
              model={transcription}
              onSetup={onSetupTranscription}
              onRetry={onRetryTranscription}
              onCancel={onCancelTranscription}
              onRefresh={onRefreshTranscription}
              compact
            />
            {hasPrimaryVideo ? null : (
              <p className="mt-2 text-[11px] leading-snug text-muted">
                Transcription runs on the first video clip. Images and audio can still be composed
                with typed captions or timeline captions.
              </p>
            )}
          </div>
        ) : null}
      </section>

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
          colour, timeline, phrases and output stay available as optional fine-tunes in the
          inspector.
        </p>
      </section>
    </div>
  );
}

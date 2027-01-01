"use client";

import { useMemo, useState } from "react";
import {
  ArrowDown,
  ArrowUp,
  Captions,
  Layers,
  Music2,
  Plus,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  Type as TypeIcon,
  Volume2,
} from "lucide-react";
import { cn } from "@/lib/utils";
import type {
  GraphicKind,
  MediaAsset,
  TimelineAudioLayer,
  TimelineCaption,
  TimelineGraphic,
  TimelinePlan,
  TimelineSegment,
  TimelineTitle,
  TransitionType,
} from "@/features/editing/contracts";
import {
  GRAPHIC_KINDS,
  TRANSITION_TYPES,
  estimateTimelineDuration,
  getEffectiveTimeline,
  validateProject,
} from "@/features/editing/validation";
import type { StudioProject } from "../../types";

const fieldClass =
  "h-8 w-full rounded-[8px] border border-line bg-white px-2 text-[11.5px] text-ink outline-none transition-colors focus:border-ink/45 focus:ring-2 focus:ring-accent/20 disabled:cursor-not-allowed disabled:opacity-50";

const smallButtonClass =
  "inline-flex size-7 shrink-0 items-center justify-center rounded-[8px] border border-line bg-white text-muted transition-colors hover:border-line-strong hover:text-ink disabled:cursor-not-allowed disabled:opacity-35";

const TRANSITION_LABELS: Record<TransitionType, string> = {
  cut: "Hard cut",
  fade: "Crossfade",
  "dip-black": "Dip to black",
  "slide-left": "Slide left",
  "slide-up": "Slide up",
  zoom: "Zoom",
  flash: "Flash",
  wipe: "Wipe",
};

const GRAPHIC_LABELS: Record<GraphicKind, string> = {
  "lower-third": "Lower third",
  "stat-card": "Stat card",
  callout: "Callout",
  checklist: "Checklist",
  chapter: "Chapter card",
};

let localCounter = 0;
function newCueId(prefix: "cap" | "title" | "gfx" | "seg" | "audio"): string {
  localCounter += 1;
  const random = Math.random().toString(36).slice(2, 7);
  return `${prefix}-${Date.now().toString(36)}-${random}${localCounter}`;
}

function seconds(ms: number | undefined, fallback = 0): string {
  if (ms === undefined) return fallback === 0 ? "0" : "";
  const value = ms / 1000;
  return Number.isInteger(value) ? String(value) : String(Math.round(value * 100) / 100);
}

function CommitText({
  value,
  onCommit,
  placeholder,
  multiline = false,
  ariaLabel,
  maxLength,
}: {
  value: string;
  onCommit: (value: string) => void;
  placeholder?: string;
  multiline?: boolean;
  ariaLabel?: string;
  maxLength?: number;
}) {
  function commit(element: HTMLInputElement | HTMLTextAreaElement) {
    const next = element.value.trim();
    if (!next) {
      element.value = value;
      return;
    }
    if (next !== value) onCommit(next);
    else element.value = value;
  }
  if (multiline) {
    return (
      <textarea
        key={value}
        aria-label={ariaLabel}
        defaultValue={value}
        placeholder={placeholder}
        maxLength={maxLength}
        rows={2}
        onBlur={(event) => commit(event.currentTarget)}
        onKeyDown={(event) => {
          if (event.key === "Enter" && !event.shiftKey) {
            event.preventDefault();
            event.currentTarget.blur();
          }
        }}
        className={cn(fieldClass, "h-auto resize-y py-1.5 leading-snug")}
      />
    );
  }
  return (
    <input
      key={value}
      type="text"
      aria-label={ariaLabel}
      defaultValue={value}
      placeholder={placeholder}
      maxLength={maxLength}
      onBlur={(event) => commit(event.currentTarget)}
      onKeyDown={(event) => {
        if (event.key === "Enter") event.currentTarget.blur();
      }}
      className={fieldClass}
    />
  );
}

function CommitNumber({
  value,
  onCommit,
  min = 0,
  max,
  step = 0.1,
  allowEmpty = false,
  ariaLabel,
  suffix,
}: {
  value: number | undefined;
  onCommit: (value: number | undefined) => void;
  min?: number;
  max?: number;
  step?: number;
  allowEmpty?: boolean;
  ariaLabel?: string;
  suffix?: string;
}) {
  const formatted = value === undefined ? "" : seconds(value, 1);
  function commit(element: HTMLInputElement) {
    const raw = element.value;
    if (raw.trim() === "") {
      if (allowEmpty) {
        onCommit(undefined);
        return;
      }
      element.value = formatted;
      return;
    }
    const parsed = Number(raw);
    if (!Number.isFinite(parsed)) {
      element.value = formatted;
      return;
    }
    let next = parsed;
    if (min !== undefined) next = Math.max(min, next);
    if (max !== undefined) next = Math.min(max, next);
    const display = seconds(next * 1000, 1);
    element.value = display;
    if (value === undefined || Math.abs(next - value / 1000) > 0.0001) onCommit(next);
  }
  return (
    <div className="relative">
      <input
        key={formatted}
        type="number"
        aria-label={ariaLabel}
        min={min}
        max={max}
        step={step}
        defaultValue={formatted}
        onBlur={(event) => commit(event.currentTarget)}
        onKeyDown={(event) => {
          if (event.key === "Enter") event.currentTarget.blur();
        }}
        className={cn(fieldClass, suffix ? "pr-7" : "")}
      />
      {suffix ? (
        <span className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 font-mono text-[9px] text-faint">
          {suffix}
        </span>
      ) : null}
    </div>
  );
}

function SectionLabel({
  icon: Icon,
  title,
  count,
}: {
  icon: typeof Layers;
  title: string;
  count?: number;
}) {
  return (
    <div className="flex items-center gap-1.5">
      <Icon className="size-3.5 text-muted" />
      <h3 className="text-[11.5px] font-semibold tracking-[-0.01em] text-ink">{title}</h3>
      {typeof count === "number" && count > 0 ? (
        <span className="rounded-full bg-paper-deep px-1.5 py-0.5 font-mono text-[9px] text-muted">
          {count}
        </span>
      ) : null}
    </div>
  );
}

interface TimelineControlsProps {
  project: StudioProject;
  hasRuntimeFile: (assetId: string) => boolean;
  onActivateTimeline: () => void;
  onAppendSegment: (mediaId: string) => void;
  onUpdateSegment: (segmentId: string, patch: Partial<Omit<TimelineSegment, "id">>) => void;
  onMoveSegment: (segmentId: string, direction: -1 | 1) => void;
  onRemoveSegment: (segmentId: string) => void;
  onAddAudioLayer: (mediaId: string) => void;
  onUpdateAudioLayer: (layerId: string, patch: Partial<Omit<TimelineAudioLayer, "id" | "mediaId">>) => void;
  onRemoveAudioLayer: (layerId: string) => void;
  onSetCaptions: (captions: TimelineCaption[]) => void;
  onSetTitles: (titles: TimelineTitle[]) => void;
  onSetGraphics: (graphics: TimelineGraphic[]) => void;
  onSetSoundBed: (enabled: boolean) => void;
  onUpdateRecipeParams: (patch: { intensity?: number }) => void;
}

export function TimelineControls({
  project,
  hasRuntimeFile,
  onActivateTimeline,
  onAppendSegment,
  onUpdateSegment,
  onMoveSegment,
  onRemoveSegment,
  onAddAudioLayer,
  onUpdateAudioLayer,
  onRemoveAudioLayer,
  onSetCaptions,
  onSetTitles,
  onSetGraphics,
  onSetSoundBed,
  onUpdateRecipeParams,
}: TimelineControlsProps) {
  const [segmentToAdd, setSegmentToAdd] = useState("");
  const [audioToAdd, setAudioToAdd] = useState("");

  const media = useMemo(() => project.media ?? [], [project.media]);
  const visualAssets = media.filter((asset) => asset.kind !== "audio");
  const audioAssets = media.filter((asset) => asset.kind === "audio");
  const mediaById = useMemo(() => new Map(media.map((asset) => [asset.id, asset])), [media]);
  const timeline: TimelinePlan | null = project.timeline ?? getEffectiveTimeline(project);
  const estimate = useMemo(() => {
    if (!timeline) return { durationMs: 0, hasUnknown: false, segmentDurations: new Map<string, number>() };
    return estimateTimelineDuration(timeline, mediaById);
  }, [timeline, mediaById]);
  const totalMs = Math.max(1000, estimate.durationMs || 0);
  const timelineActive = Boolean(project.timeline);
  const validation = useMemo(
    () => validateProject(project, { requireRenderable: false }),
    [project],
  );
  const errors = validation.issues.filter((issue) => issue.severity === "error");
  const intensity = project.recipeParams?.intensity ?? 1;

  const segments = timeline?.segments ?? [];
  const audioLayers = timeline?.audio ?? [];
  const captions = timeline?.captions ?? [];
  const titles = timeline?.titles ?? [];
  const graphics = timeline?.graphics ?? [];

  const selectedSegmentId =
    visualAssets.some((asset) => asset.id === segmentToAdd) ? segmentToAdd : (visualAssets[0]?.id ?? "");
  const selectedAudioId =
    audioAssets.some((asset) => asset.id === audioToAdd) ? audioToAdd : (audioAssets[0]?.id ?? "");

  function addCaption() {
    onSetCaptions([
      ...captions,
      {
        id: newCueId("cap"),
        text: "New caption",
        startMs: 0,
        endMs: Math.min(totalMs, 2000),
        emphasis: [],
      },
    ]);
  }

  function addTitle() {
    onSetTitles([
      ...titles,
      {
        id: newCueId("title"),
        text: "New title",
        kicker: "",
        startMs: 0,
        endMs: Math.min(totalMs, 1800),
        position: "center",
      },
    ]);
  }

  function addGraphic() {
    onSetGraphics([
      ...graphics,
      {
        id: newCueId("gfx"),
        kind: "lower-third",
        text: "Key point",
        subtitle: "",
        startMs: 0,
        endMs: Math.min(totalMs, 2200),
      },
    ]);
  }

  function assetLabel(asset: MediaAsset | undefined, fallback: string): string {
    if (!asset) return fallback;
    return `${asset.fileName} · ${asset.kind}`;
  }

  return (
    <div className="space-y-4">
      {/* Recipe intensity */}
      <section className="rounded-[14px] border border-line bg-white/70 p-3">
        <SectionLabel icon={SlidersHorizontal} title="Recipe intensity" />
        <div className="mt-2.5 flex items-center gap-3">
          <input
            type="range"
            min={0.5}
            max={1.5}
            step={0.05}
            value={intensity}
            aria-label="Recipe intensity"
            onChange={(event) => onUpdateRecipeParams({ intensity: Number(event.target.value) })}
            className="h-1.5 flex-1 accent-ink"
          />
          <span className="w-10 text-right font-mono text-[10.5px] text-muted">
            {intensity.toFixed(2)}×
          </span>
        </div>
        <p className="mt-2 text-[11px] leading-snug text-muted">
          Scale camera moves, motion energy and procedural sound presence for this recipe.
        </p>
      </section>

      {/* Sequence */}
      <section className="rounded-[14px] border border-line bg-white/70 p-3">
        <div className="flex items-center justify-between gap-2">
          <SectionLabel icon={Layers} title="Sequence" count={segments.length} />
          <span className="font-mono text-[9.5px] uppercase tracking-[0.1em] text-faint">
            {estimate.durationMs > 0 ? `${(estimate.durationMs / 1000).toFixed(1)}s` : "auto"}
          </span>
        </div>

        {!timelineActive ? (
          <div className="mt-2.5 rounded-[10px] border border-dashed border-line-strong bg-paper-deep/40 px-3 py-2.5">
            <p className="text-[11px] leading-relaxed text-muted">
              {visualAssets.length > 0
                ? "Single-clip auto mode is active. Build the timeline to edit cuts, transitions and audio layers. Adding a caption, title or graphic also activates it automatically."
                : "Import visual media in Source, then build a timeline here."}
            </p>
            {visualAssets.length > 0 ? (
              <button
                type="button"
                onClick={onActivateTimeline}
                className="mt-2 inline-flex h-7 items-center rounded-[8px] bg-ink px-2.5 text-[11px] font-medium text-paper transition-colors hover:bg-ink-soft"
              >
                Build editable timeline
              </button>
            ) : null}
          </div>
        ) : null}

        {segments.length > 0 ? (
          <ol className="mt-2.5 space-y-2">
            {segments.map((segment, index) => {
              const asset = mediaById.get(segment.mediaId);
              const attached = hasRuntimeFile(segment.mediaId);
              const isImage = asset?.kind === "image";
              return (
                <li
                  key={segment.id}
                  className={cn(
                    "rounded-[10px] border bg-white/85 p-2.5",
                    attached ? "border-line" : "border-accent/40 bg-accent-soft/25",
                  )}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="truncate text-[11.5px] font-medium text-ink" title={asset?.fileName}>
                        <span className="mr-1.5 font-mono text-[9.5px] text-faint">
                          {String(index + 1).padStart(2, "0")}
                        </span>
                        {assetLabel(asset, segment.mediaId)}
                      </p>
                      {!attached ? (
                        <p className="mt-0.5 text-[10px] text-accent-deep">
                          Local file missing — re-attach in Source before rendering.
                        </p>
                      ) : null}
                    </div>
                    <div className="flex shrink-0 items-center gap-1">
                      <button
                        type="button"
                        aria-label="Move segment earlier"
                        disabled={index === 0}
                        onClick={() => onMoveSegment(segment.id, -1)}
                        className={smallButtonClass}
                      >
                        <ArrowUp className="size-3.5" />
                      </button>
                      <button
                        type="button"
                        aria-label="Move segment later"
                        disabled={index === segments.length - 1}
                        onClick={() => onMoveSegment(segment.id, 1)}
                        className={smallButtonClass}
                      >
                        <ArrowDown className="size-3.5" />
                      </button>
                      <button
                        type="button"
                        aria-label="Remove segment"
                        onClick={() => onRemoveSegment(segment.id)}
                        className={cn(smallButtonClass, "hover:text-accent-deep")}
                      >
                        <Trash2 className="size-3.5" />
                      </button>
                    </div>
                  </div>

                  <div className="mt-2 grid grid-cols-2 gap-1.5">
                    {isImage ? (
                      <label className="col-span-2 block">
                        <span className="mb-0.5 block font-mono text-[9px] uppercase tracking-[0.1em] text-faint">
                          Still duration
                        </span>
                        <CommitNumber
                          ariaLabel="Still duration seconds"
                          value={segment.durationMs ?? 3000}
                          min={0.1}
                          max={600}
                          suffix="s"
                          onCommit={(value) =>
                            onUpdateSegment(segment.id, {
                              durationMs: Math.round((value ?? 3) * 1000),
                            })
                          }
                        />
                      </label>
                    ) : (
                      <>
                        <label className="block">
                          <span className="mb-0.5 block font-mono text-[9px] uppercase tracking-[0.1em] text-faint">
                            Source in
                          </span>
                          <CommitNumber
                            ariaLabel="Source start seconds"
                            value={segment.sourceStartMs ?? 0}
                            min={0}
                            suffix="s"
                            onCommit={(value) =>
                              onUpdateSegment(segment.id, {
                                sourceStartMs: Math.round((value ?? 0) * 1000),
                              })
                            }
                          />
                        </label>
                        <label className="block">
                          <span className="mb-0.5 block font-mono text-[9px] uppercase tracking-[0.1em] text-faint">
                            Source out
                          </span>
                          <CommitNumber
                            ariaLabel="Source end seconds"
                            value={segment.sourceEndMs}
                            min={0}
                            allowEmpty
                            suffix="s"
                            onCommit={(value) =>
                              onUpdateSegment(segment.id, {
                                sourceEndMs: value === undefined ? undefined : Math.round(value * 1000),
                              })
                            }
                          />
                        </label>
                      </>
                    )}

                    <label className="block">
                      <span className="mb-0.5 block font-mono text-[9px] uppercase tracking-[0.1em] text-faint">
                        Transition in
                      </span>
                      <select
                        aria-label="Transition in"
                        value={segment.transition ?? "cut"}
                        onChange={(event) =>
                          onUpdateSegment(segment.id, {
                            transition: event.target.value as TransitionType,
                          })
                        }
                        className={fieldClass}
                      >
                        {TRANSITION_TYPES.map((type) => (
                          <option key={type} value={type}>
                            {TRANSITION_LABELS[type]}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="block">
                      <span className="mb-0.5 block font-mono text-[9px] uppercase tracking-[0.1em] text-faint">
                        Transition length
                      </span>
                      <CommitNumber
                        ariaLabel="Transition duration seconds"
                        value={segment.transitionDurationMs ?? 400}
                        min={0}
                        max={3}
                        step={0.05}
                        suffix="s"
                        onCommit={(value) =>
                          onUpdateSegment(segment.id, {
                            transitionDurationMs: Math.round((value ?? 0.4) * 1000),
                          })
                        }
                      />
                    </label>
                    <label className="block">
                      <span className="mb-0.5 block font-mono text-[9px] uppercase tracking-[0.1em] text-faint">
                        Frame fit
                      </span>
                      <select
                        aria-label="Frame fit"
                        value={segment.fit ?? "cover"}
                        onChange={(event) =>
                          onUpdateSegment(segment.id, {
                            fit: event.target.value === "contain" ? "contain" : "cover",
                          })
                        }
                        className={fieldClass}
                      >
                        <option value="cover">Fill frame</option>
                        <option value="contain">Fit with bars</option>
                      </select>
                    </label>
                    <label className="block">
                      <span className="mb-0.5 block font-mono text-[9px] uppercase tracking-[0.1em] text-faint">
                        Clip volume
                      </span>
                      <CommitNumber
                        ariaLabel="Clip volume"
                        value={segment.volume ?? 1}
                        min={0}
                        max={2}
                        step={0.05}
                        onCommit={(value) =>
                          onUpdateSegment(segment.id, { volume: value ?? 1 })
                        }
                      />
                    </label>
                  </div>
                </li>
              );
            })}
          </ol>
        ) : timelineActive ? (
          <p className="mt-2 text-[11px] leading-snug text-muted">
            No visual segments yet. Add a video or image from the library below.
          </p>
        ) : null}

        {visualAssets.length > 0 ? (
          <div className="mt-2.5 flex items-center gap-1.5">
            <select
              aria-label="Visual media to append"
              value={selectedSegmentId}
              onChange={(event) => setSegmentToAdd(event.target.value)}
              className={fieldClass}
            >
              {visualAssets.map((asset) => (
                <option key={asset.id} value={asset.id}>
                  {asset.fileName} · {asset.kind}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={() => onAppendSegment(selectedSegmentId)}
              className="inline-flex h-8 shrink-0 items-center gap-1 rounded-[8px] border border-line-strong bg-white px-2 text-[11px] font-medium text-ink transition-colors hover:border-ink/35"
            >
              <Plus className="size-3.5" />
              Append
            </button>
          </div>
        ) : null}
      </section>

      {/* Audio layers */}
      <section className="rounded-[14px] border border-line bg-white/70 p-3">
        <div className="flex items-center justify-between gap-2">
          <SectionLabel icon={Music2} title="Audio" count={audioLayers.length} />
          <label className="flex items-center gap-1.5 text-[10.5px] text-muted">
            <input
              type="checkbox"
              checked={timeline?.soundBed ?? true}
              onChange={(event) => onSetSoundBed(event.target.checked)}
              className="size-3.5 accent-ink"
            />
            Procedural bed
          </label>
        </div>

        {audioLayers.length > 0 ? (
          <ul className="mt-2.5 space-y-2">
            {audioLayers.map((layer) => {
              const asset = mediaById.get(layer.mediaId);
              const attached = hasRuntimeFile(layer.mediaId);
              return (
                <li key={layer.id} className="rounded-[10px] border border-line bg-white/85 p-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <p className="min-w-0 truncate text-[11.5px] font-medium text-ink" title={asset?.fileName}>
                      <Volume2 className="mr-1 inline size-3.5 text-muted" />
                      {assetLabel(asset, layer.mediaId)}
                    </p>
                    <button
                      type="button"
                      aria-label="Remove audio layer"
                      onClick={() => onRemoveAudioLayer(layer.id)}
                      className={cn(smallButtonClass, "hover:text-accent-deep")}
                    >
                      <Trash2 className="size-3.5" />
                    </button>
                  </div>
                  {!attached ? (
                    <p className="mt-0.5 text-[10px] text-accent-deep">
                      Local audio file missing — re-attach in Source before rendering.
                    </p>
                  ) : null}
                  <div className="mt-2 grid grid-cols-2 gap-1.5">
                    <label className="block">
                      <span className="mb-0.5 block font-mono text-[9px] uppercase tracking-[0.1em] text-faint">
                        Start on timeline
                      </span>
                      <CommitNumber
                        ariaLabel="Audio layer start seconds"
                        value={layer.startMs}
                        min={0}
                        suffix="s"
                        onCommit={(value) =>
                          onUpdateAudioLayer(layer.id, {
                            startMs: Math.round((value ?? 0) * 1000),
                          })
                        }
                      />
                    </label>
                    <label className="block">
                      <span className="mb-0.5 block font-mono text-[9px] uppercase tracking-[0.1em] text-faint">
                        End on timeline
                      </span>
                      <CommitNumber
                        ariaLabel="Audio layer end seconds"
                        value={layer.endMs}
                        min={0}
                        allowEmpty
                        suffix="s"
                        onCommit={(value) =>
                          onUpdateAudioLayer(layer.id, {
                            endMs: value === undefined ? undefined : Math.round(value * 1000),
                          })
                        }
                      />
                    </label>
                    <label className="block">
                      <span className="mb-0.5 block font-mono text-[9px] uppercase tracking-[0.1em] text-faint">
                        Volume (0–2)
                      </span>
                      <CommitNumber
                        ariaLabel="Audio layer volume"
                        value={layer.volume ?? 0.35}
                        min={0}
                        max={2}
                        step={0.05}
                        onCommit={(value) =>
                          onUpdateAudioLayer(layer.id, { volume: value ?? 0.35 })
                        }
                      />
                    </label>
                    <label className="block">
                      <span className="mb-0.5 block font-mono text-[9px] uppercase tracking-[0.1em] text-faint">
                        Fade out
                      </span>
                      <CommitNumber
                        ariaLabel="Audio fade out seconds"
                        value={layer.fadeOutMs ?? 0}
                        min={0}
                        max={10}
                        step={0.1}
                        suffix="s"
                        onCommit={(value) =>
                          onUpdateAudioLayer(layer.id, {
                            fadeOutMs: Math.round((value ?? 0) * 1000),
                          })
                        }
                      />
                    </label>
                    <label className="col-span-2 flex items-center gap-1.5 text-[10.5px] text-muted">
                      <input
                        type="checkbox"
                        checked={Boolean(layer.loop)}
                        onChange={(event) =>
                          onUpdateAudioLayer(layer.id, { loop: event.target.checked })
                        }
                        className="size-3.5 accent-ink"
                      />
                      Loop source to fill its slot
                    </label>
                  </div>
                </li>
              );
            })}
          </ul>
        ) : null}

        {audioAssets.length > 0 ? (
          <div className="mt-2.5 flex items-center gap-1.5">
            <select
              aria-label="Audio media to add"
              value={selectedAudioId}
              onChange={(event) => setAudioToAdd(event.target.value)}
              className={fieldClass}
            >
              {audioAssets.map((asset) => (
                <option key={asset.id} value={asset.id}>
                  {asset.fileName}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={() => onAddAudioLayer(selectedAudioId)}
              className="inline-flex h-8 shrink-0 items-center gap-1 rounded-[8px] border border-line-strong bg-white px-2 text-[11px] font-medium text-ink transition-colors hover:border-ink/35"
            >
              <Plus className="size-3.5" />
              Add layer
            </button>
          </div>
        ) : (
          <p className="mt-2 text-[11px] leading-snug text-muted">
            Import an audio file (MP3, WAV, M4A…) in Source to add music or voiceover layers. The
            procedural bed is synthesized locally and ships with no stock audio.
          </p>
        )}
      </section>

      {/* Captions */}
      <section className="rounded-[14px] border border-line bg-white/70 p-3">
        <div className="flex items-center justify-between gap-2">
          <SectionLabel icon={Captions} title="Timeline captions" count={captions.length} />
          <button
            type="button"
            onClick={addCaption}
            disabled={captions.length >= 500}
            className="inline-flex h-7 items-center gap-1 rounded-[8px] border border-line-strong bg-white px-2 text-[10.5px] font-medium text-ink transition-colors hover:border-ink/35 disabled:opacity-40"
          >
            <Plus className="size-3" />
            Add
          </button>
        </div>
        {captions.length > 0 ? (
          <ul className="mt-2 space-y-2">
            {captions.map((caption, index) => (
              <li
                key={caption.id ?? `caption-${index}`}
                className="rounded-[10px] border border-line bg-white/85 p-2"
              >
                <div className="flex items-start gap-1.5">
                  <div className="min-w-0 flex-1">
                    <CommitText
                      ariaLabel="Caption text"
                      value={caption.text}
                      maxLength={240}
                      onCommit={(text) =>
                        onSetCaptions(
                          captions.map((item, itemIndex) =>
                            itemIndex === index ? { ...item, text } : item,
                          ),
                        )
                      }
                    />
                  </div>
                  <button
                    type="button"
                    aria-label="Remove caption"
                    onClick={() =>
                      onSetCaptions(captions.filter((_, itemIndex) => itemIndex !== index))
                    }
                    className={cn(smallButtonClass, "hover:text-accent-deep")}
                  >
                    <Trash2 className="size-3.5" />
                  </button>
                </div>
                <div className="mt-1.5 grid grid-cols-2 gap-1.5">
                  <CommitNumber
                    ariaLabel="Caption start seconds"
                    value={caption.startMs}
                    min={0}
                    suffix="s"
                    onCommit={(value) =>
                      onSetCaptions(
                        captions.map((item, itemIndex) =>
                          itemIndex === index
                            ? { ...item, startMs: Math.round((value ?? 0) * 1000) }
                            : item,
                        ),
                      )
                    }
                  />
                  <CommitNumber
                    ariaLabel="Caption end seconds"
                    value={caption.endMs}
                    min={0}
                    suffix="s"
                    onCommit={(value) =>
                      onSetCaptions(
                        captions.map((item, itemIndex) =>
                          itemIndex === index
                            ? { ...item, endMs: Math.round((value ?? 0) * 1000) }
                            : item,
                        ),
                      )
                    }
                  />
                </div>
                <CommitText
                  ariaLabel="Emphasis words"
                  value={(caption.emphasis ?? []).join(", ")}
                  placeholder="Emphasis words, comma separated"
                  maxLength={120}
                  onCommit={(raw) => {
                    const emphasis = raw
                      .split(",")
                      .map((token) => token.trim())
                      .filter(Boolean)
                      .slice(0, 4);
                    onSetCaptions(
                      captions.map((item, itemIndex) =>
                        itemIndex === index ? { ...item, emphasis } : item,
                      ),
                    );
                  }}
                />
              </li>
            ))}
          </ul>
        ) : null}
      </section>

      <details className="rounded-[14px] border border-line bg-white/70 p-3">
        <summary className="flex cursor-pointer list-none items-center justify-between gap-2">
          <SectionLabel icon={TypeIcon} title="Titles & graphics" count={titles.length + graphics.length} />
          <span className="font-mono text-[9.5px] uppercase tracking-[0.1em] text-faint">
            open
          </span>
        </summary>
        <div className="mt-3 space-y-4">
          <div>
            <div className="flex items-center justify-between gap-2">
              <p className="text-[10.5px] font-semibold uppercase tracking-[0.08em] text-muted">
                Titles
              </p>
              <button
                type="button"
                onClick={(event) => {
                  event.stopPropagation();
                  addTitle();
                }}
                disabled={titles.length >= 80}
                className="inline-flex h-7 items-center gap-1 rounded-[8px] border border-line-strong bg-white px-2 text-[10.5px] font-medium text-ink transition-colors hover:border-ink/35 disabled:opacity-40"
              >
                <Plus className="size-3" />
                Add title
              </button>
            </div>
            {titles.length > 0 ? (
              <ul className="mt-2 space-y-2">
                {titles.map((title, index) => (
                  <li
                    key={title.id ?? `title-${index}`}
                    className="rounded-[10px] border border-line bg-white/85 p-2"
                  >
                    <div className="flex items-start gap-1.5">
                      <div className="grid min-w-0 flex-1 gap-1.5">
                        <CommitText
                          ariaLabel="Title text"
                          value={title.text}
                          maxLength={180}
                          placeholder="Title text"
                          onCommit={(text) =>
                            onSetTitles(
                              titles.map((item, itemIndex) =>
                                itemIndex === index ? { ...item, text } : item,
                              ),
                            )
                          }
                        />
                        <CommitText
                          ariaLabel="Title kicker"
                          value={title.kicker ?? ""}
                          maxLength={80}
                          placeholder="Kicker (optional)"
                          onCommit={(raw) =>
                            onSetTitles(
                              titles.map((item, itemIndex) =>
                                itemIndex === index
                                  ? { ...item, kicker: raw || undefined }
                                  : item,
                              ),
                            )
                          }
                        />
                      </div>
                      <button
                        type="button"
                        aria-label="Remove title"
                        onClick={() =>
                          onSetTitles(titles.filter((_, itemIndex) => itemIndex !== index))
                        }
                        className={cn(smallButtonClass, "hover:text-accent-deep")}
                      >
                        <Trash2 className="size-3.5" />
                      </button>
                    </div>
                    <div className="mt-1.5 grid grid-cols-3 gap-1.5">
                      <CommitNumber
                        ariaLabel="Title start seconds"
                        value={title.startMs}
                        min={0}
                        suffix="s"
                        onCommit={(value) =>
                          onSetTitles(
                            titles.map((item, itemIndex) =>
                              itemIndex === index
                                ? { ...item, startMs: Math.round((value ?? 0) * 1000) }
                                : item,
                            ),
                          )
                        }
                      />
                      <CommitNumber
                        ariaLabel="Title end seconds"
                        value={title.endMs}
                        min={0}
                        suffix="s"
                        onCommit={(value) =>
                          onSetTitles(
                            titles.map((item, itemIndex) =>
                              itemIndex === index
                                ? { ...item, endMs: Math.round((value ?? 0) * 1000) }
                                : item,
                            ),
                          )
                        }
                      />
                      <select
                        aria-label="Title position"
                        value={title.position ?? "lower"}
                        onChange={(event) =>
                          onSetTitles(
                            titles.map((item, itemIndex) =>
                              itemIndex === index
                                ? {
                                    ...item,
                                    position: event.target.value as
                                      | "center"
                                      | "lower"
                                      | "upper"
                                      | "full",
                                  }
                                : item,
                            ),
                          )
                        }
                        className={fieldClass}
                      >
                        <option value="center">Center</option>
                        <option value="lower">Lower</option>
                        <option value="upper">Upper</option>
                        <option value="full">Full card</option>
                      </select>
                    </div>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mt-1.5 text-[11px] text-muted">No titles yet.</p>
            )}
          </div>

          <div>
            <div className="flex items-center justify-between gap-2">
              <p className="text-[10.5px] font-semibold uppercase tracking-[0.08em] text-muted">
                Graphics & cards
              </p>
              <button
                type="button"
                onClick={(event) => {
                  event.stopPropagation();
                  addGraphic();
                }}
                disabled={graphics.length >= 80}
                className="inline-flex h-7 items-center gap-1 rounded-[8px] border border-line-strong bg-white px-2 text-[10.5px] font-medium text-ink transition-colors hover:border-ink/35 disabled:opacity-40"
              >
                <Plus className="size-3" />
                Add graphic
              </button>
            </div>
            {graphics.length > 0 ? (
              <ul className="mt-2 space-y-2">
                {graphics.map((graphic, index) => (
                  <li
                    key={graphic.id ?? `graphic-${index}`}
                    className="rounded-[10px] border border-line bg-white/85 p-2"
                  >
                    <div className="flex items-start gap-1.5">
                      <div className="grid min-w-0 flex-1 gap-1.5">
                        <div className="grid grid-cols-[1fr_auto] gap-1.5">
                          <CommitText
                            ariaLabel="Graphic text"
                            value={graphic.text}
                            maxLength={160}
                            placeholder="Graphic text"
                            onCommit={(raw) =>
                              onSetGraphics(
                                graphics.map((item, itemIndex) =>
                                  itemIndex === index ? { ...item, text: raw } : item,
                                ),
                              )
                            }
                          />
                          <select
                            aria-label="Graphic kind"
                            value={graphic.kind}
                            onChange={(event) =>
                              onSetGraphics(
                                graphics.map((item, itemIndex) =>
                                  itemIndex === index
                                    ? { ...item, kind: event.target.value as GraphicKind }
                                    : item,
                                ),
                              )
                            }
                            className={fieldClass}
                          >
                            {GRAPHIC_KINDS.map((kind) => (
                              <option key={kind} value={kind}>
                                {GRAPHIC_LABELS[kind]}
                              </option>
                            ))}
                          </select>
                        </div>
                        <CommitText
                          ariaLabel="Graphic subtitle"
                          value={graphic.subtitle ?? ""}
                          maxLength={120}
                          placeholder="Subtitle (optional)"
                          onCommit={(raw) =>
                            onSetGraphics(
                              graphics.map((item, itemIndex) =>
                                itemIndex === index
                                  ? { ...item, subtitle: raw || undefined }
                                  : item,
                              ),
                            )
                          }
                        />
                        <div className="grid grid-cols-2 gap-1.5">
                          <CommitText
                            ariaLabel="Graphic value"
                            value={graphic.value ?? ""}
                            maxLength={40}
                            placeholder="Stat value (optional)"
                            onCommit={(raw) =>
                              onSetGraphics(
                                graphics.map((item, itemIndex) =>
                                  itemIndex === index
                                    ? { ...item, value: raw || undefined }
                                    : item,
                                ),
                              )
                            }
                          />
                          <CommitText
                            ariaLabel="Graphic checklist items"
                            value={(graphic.items ?? []).join(", ")}
                            maxLength={200}
                            placeholder="Checklist items, comma separated"
                            onCommit={(raw) => {
                              const items = raw
                                .split(",")
                                .map((entry) => entry.trim())
                                .filter(Boolean)
                                .slice(0, 6);
                              onSetGraphics(
                                graphics.map((item, itemIndex) =>
                                  itemIndex === index
                                    ? { ...item, items: items.length > 0 ? items : undefined }
                                    : item,
                                ),
                              );
                            }}
                          />
                        </div>
                      </div>
                      <button
                        type="button"
                        aria-label="Remove graphic"
                        onClick={() =>
                          onSetGraphics(graphics.filter((_, itemIndex) => itemIndex !== index))
                        }
                        className={cn(smallButtonClass, "hover:text-accent-deep")}
                      >
                        <Trash2 className="size-3.5" />
                      </button>
                    </div>
                    <div className="mt-1.5 grid grid-cols-2 gap-1.5">
                      <CommitNumber
                        ariaLabel="Graphic start seconds"
                        value={graphic.startMs}
                        min={0}
                        suffix="s"
                        onCommit={(value) =>
                          onSetGraphics(
                            graphics.map((item, itemIndex) =>
                              itemIndex === index
                                ? { ...item, startMs: Math.round((value ?? 0) * 1000) }
                                : item,
                            ),
                          )
                        }
                      />
                      <CommitNumber
                        ariaLabel="Graphic end seconds"
                        value={graphic.endMs}
                        min={0}
                        suffix="s"
                        onCommit={(value) =>
                          onSetGraphics(
                            graphics.map((item, itemIndex) =>
                              itemIndex === index
                                ? { ...item, endMs: Math.round((value ?? 0) * 1000) }
                                : item,
                            ),
                          )
                        }
                      />
                    </div>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mt-1.5 text-[11px] text-muted">
                No graphics yet. Add lower thirds, stat cards, callouts, checklists or chapter cards.
              </p>
            )}
          </div>
        </div>
      </details>

      {errors.length > 0 ? (
        <div className="rounded-[12px] border border-accent/25 bg-accent-soft/45 p-2.5">
          <p className="flex items-center gap-1.5 text-[11px] font-medium text-accent-deep">
            <Sparkles className="size-3.5" />
            Fix before rendering
          </p>
          <ul className="mt-1 space-y-0.5 text-[10.5px] leading-snug text-accent-deep/90">
            {errors.slice(0, 4).map((issue, index) => (
              <li key={`${issue.path}-${issue.code}-${index}`}>• {issue.message}</li>
            ))}
            {errors.length > 4 ? <li>• +{errors.length - 4} more</li> : null}
          </ul>
        </div>
      ) : null}
    </div>
  );
}

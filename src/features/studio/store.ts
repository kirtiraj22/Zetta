"use client";

import { useCallback, useSyncExternalStore } from "react";
import type {
  Transcript,
  TranscriptSegment,
  TranscriptWord,
} from "@/features/rendering/contracts";
import type {
  MediaAsset,
  RecipeParams,
  TimelineAudioLayer,
  TimelineCaption,
  TimelineGraphic,
  TimelinePlan,
  TimelineSegment,
  TimelineTitle,
} from "@/features/editing/contracts";
import {
  estimateTimelineDuration,
  getEffectiveTimeline,
  normalizeAutoReelConfig,
  normalizeMediaAssets,
  normalizeRecipeParams,
  normalizeTimelinePlan,
} from "@/features/editing/validation";
import type { AutoReelProjectConfig, AutoReelSummary } from "@/features/auto-reel/contracts";
import {
  MAX_CAPTION_CHARS,
  MAX_EMPHASIS_WORDS,
} from "@/features/styles/billboard";
import { getStyleDefaults, getStyleManifest, isStyleId } from "@/features/styles/catalog";
import { clamp, isRecord } from "@/lib/utils";
import {
  ASPECT_OPTIONS,
  DEFAULT_PROJECT,
  FONT_OPTIONS,
  MAX_SCRIPT_CHARS,
  PALETTE_PRESETS,
  PROJECT_STORAGE_KEY,
  findPresetByColors,
  paletteFromPreset,
} from "./constants";
import type {
  AspectRatioId,
  FontId,
  FrameRate,
  OutputSettings,
  PalettePresetId,
  PaletteSettings,
  PhraseEdit,
  PhraseMode,
  RenderRecord,
  ResolutionId,
  StudioProject,
  StyleId,
  TranscriptSource,
  TypographySettings,
} from "./types";

/* ------------------------------------------------------------------ */
/*  Tiny external store                                                */
/*  The draft lives outside React so the Studio reads it through       */
/*  useSyncExternalStore with a server snapshot for clean hydration.   */
/* ------------------------------------------------------------------ */

export type SaveStatus = "saved" | "unavailable";

let cachedProject: StudioProject | null = null;
let cachedSaveStatus: SaveStatus = "saved";
const listeners = new Set<() => void>();
const noopSubscribe = () => () => {};

function emit() {
  for (const listener of listeners) listener();
}

function isHexColor(value: unknown): value is string {
  return typeof value === "string" && /^#[0-9a-fA-F]{6}$/.test(value);
}

/** Normalise newlines and cap length so persisted drafts stay predictable. */
export function normalizeScript(value: string): string {
  return value.replace(/\r\n?/g, "\n").slice(0, MAX_SCRIPT_CHARS);
}

function nonNegativeNumber(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) && value >= 0
    ? Math.round(value)
    : null;
}

function normalizeWord(raw: unknown): TranscriptWord | null {
  if (!isRecord(raw) || typeof raw.text !== "string") return null;
  const text = raw.text.trim().slice(0, 80);
  if (!text) return null;
  const startMs = nonNegativeNumber(raw.startMs);
  const rawEnd = nonNegativeNumber(raw.endMs);
  if (startMs === null || rawEnd === null) return null;
  const endMs = Math.max(startMs, rawEnd);
  const confidence =
    typeof raw.confidence === "number" &&
    Number.isFinite(raw.confidence) &&
    raw.confidence >= 0 &&
    raw.confidence <= 1
      ? Math.round(raw.confidence * 10000) / 10000
      : undefined;
  return {
    text,
    startMs,
    endMs,
    ...(confidence !== undefined ? { confidence } : {}),
  };
}

/** Validate a persisted transcript so malformed localStorage cannot break planning. */
export function normalizeTranscript(raw: unknown): Transcript | null {
  if (!isRecord(raw)) return null;
  const language =
    typeof raw.language === "string" && raw.language.trim()
      ? raw.language.trim().slice(0, 24)
      : "en";
  const model =
    typeof raw.model === "string" && raw.model.trim()
      ? raw.model.trim().slice(0, 80)
      : "unknown";
  if (!Array.isArray(raw.segments)) return null;

  const segments: TranscriptSegment[] = [];
  let wordCount = 0;
  const MAX_SEGMENTS = 800;
  const MAX_WORDS = 4000;

  for (const rawSegment of raw.segments) {
    if (segments.length >= MAX_SEGMENTS || wordCount >= MAX_WORDS) break;
    if (!isRecord(rawSegment) || typeof rawSegment.text !== "string") continue;
    const text = rawSegment.text.trim().slice(0, 500);
    if (!text) continue;
    const startMs = nonNegativeNumber(rawSegment.startMs);
    const rawEnd = nonNegativeNumber(rawSegment.endMs);
    if (startMs === null || rawEnd === null) continue;
    const endMs = Math.max(startMs, rawEnd);

    const words: TranscriptWord[] = [];
    if (Array.isArray(rawSegment.words)) {
      for (const rawWord of rawSegment.words) {
        if (wordCount + words.length >= MAX_WORDS) break;
        const word = normalizeWord(rawWord);
        if (word) words.push(word);
      }
    }
    wordCount += words.length;
    const id =
      typeof rawSegment.id === "string" && rawSegment.id.trim()
        ? rawSegment.id.trim().slice(0, 64)
        : `segment-${String(segments.length + 1).padStart(2, "0")}`;
    segments.push({ id, text, startMs, endMs, words });
  }

  if (segments.length === 0) return null;
  return { language, model, segments };
}

export function normalizeTranscriptSource(raw: unknown): TranscriptSource | null {
  if (!isRecord(raw)) return null;
  if (typeof raw.key !== "string" || typeof raw.fileName !== "string") return null;
  const key = raw.key.trim().slice(0, 512);
  const fileName = raw.fileName.trim().slice(0, 200);
  if (!key || !fileName) return null;
  return { key, fileName };
}

export function normalizePhraseEdit(raw: unknown): PhraseEdit | null {
  if (!isRecord(raw)) return null;
  const edit: PhraseEdit = {};

  if (typeof raw.text === "string") {
    const text = raw.text.replace(/\s+/g, " ").trim().slice(0, MAX_CAPTION_CHARS);
    if (text) edit.text = text;
  }

  if (Array.isArray(raw.emphasis)) {
    const seen = new Set<string>();
    const emphasis: string[] = [];
    for (const value of raw.emphasis) {
      if (typeof value !== "string") continue;
      const token = value.trim().replace(/^\*+|\*+$/g, "").slice(0, 48);
      if (!token) continue;
      const key = token.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      emphasis.push(token);
      if (emphasis.length >= MAX_EMPHASIS_WORDS) break;
    }
    if (emphasis.length > 0) edit.emphasis = emphasis;
  }

  return edit.text !== undefined || edit.emphasis !== undefined ? edit : null;
}

export function normalizePhraseEdits(raw: unknown): Record<string, PhraseEdit> {
  if (!isRecord(raw)) return {};
  const result: Record<string, PhraseEdit> = {};
  let count = 0;
  for (const [phraseId, value] of Object.entries(raw)) {
    if (count >= 600) break;
    if (!/^phrase-\d+$/.test(phraseId)) continue;
    const edit = normalizePhraseEdit(value);
    if (!edit) continue;
    result[phraseId] = edit;
    count += 1;
  }
  return result;
}

function normalizePhraseMode(raw: unknown): PhraseMode {
  return raw === "manual" ? "manual" : "auto";
}

/** Apply a style's recipe defaults while keeping source, phrases and output settings. */
export function applyStyleSelection(current: StudioProject, styleId: StyleId): StudioProject {
  if (!isStyleId(styleId) || current.styleId === styleId) return current;
  const defaults = getStyleDefaults(styleId);
  return {
    ...current,
    styleId,
    typography: { ...defaults.typography },
    palette: { ...defaults.palette },
    phraseEdits: {},
  };
}

/** Validate a persisted render record before trusting it in the UI. */
export function normalizeRenderRecord(raw: unknown): RenderRecord | null {
  if (!isRecord(raw)) return null;
  if (typeof raw.id !== "string" || !/^r-[a-z0-9-]{6,64}$/.test(raw.id)) return null;
  if (typeof raw.fileName !== "string" || !raw.fileName.trim()) return null;
  if (typeof raw.url !== "string" || !raw.url.startsWith("/api/renders/")) return null;
  if (!isStyleId(raw.styleId)) return null;
  if (typeof raw.createdAt !== "string" || Number.isNaN(Date.parse(raw.createdAt))) return null;
  const numeric: Array<keyof RenderRecord> = [
    "durationMs",
    "sourceDurationMs",
    "width",
    "height",
    "fps",
    "sizeBytes",
  ];
  for (const key of numeric) {
    const value = raw[key];
    if (typeof value !== "number" || !Number.isFinite(value) || value < 0) return null;
  }
  const autoReel =
    isRecord(raw.autoReel) &&
    raw.autoReel.engine === "auto-reel" &&
    isRecord(raw.autoReel.inspection)
      ? (raw.autoReel as unknown as AutoReelSummary)
      : null;
  return {
    id: raw.id,
    fileName: raw.fileName.slice(0, 200),
    url: raw.url,
    styleId: raw.styleId,
    styleName:
      typeof raw.styleName === "string" && raw.styleName.trim()
        ? raw.styleName.trim().slice(0, 40)
        : getStyleManifest(raw.styleId).name,
    createdAt: raw.createdAt,
    durationMs: Math.round(raw.durationMs as number),
    sourceDurationMs: Math.round(raw.sourceDurationMs as number),
    width: Math.round(raw.width as number),
    height: Math.round(raw.height as number),
    fps: Math.round(raw.fps as number),
    sizeBytes: Math.round(raw.sizeBytes as number),
    specHash: typeof raw.specHash === "string" ? raw.specHash.slice(0, 64) : raw.id.slice(2),
    sourceName: typeof raw.sourceName === "string" ? raw.sourceName.slice(0, 200) : "",
    projectName:
      typeof raw.projectName === "string" && raw.projectName.trim()
        ? raw.projectName.trim().slice(0, 64)
        : "Untitled short",
    ...(autoReel ? { autoReel } : {}),
  };
}

/** Validate anything read from storage and merge it over safe defaults. */
export function normalizeProject(raw: unknown): StudioProject {
  if (!isRecord(raw)) return DEFAULT_PROJECT;
  const base = DEFAULT_PROJECT;

  const name =
    typeof raw.name === "string" && raw.name.trim().length > 0
      ? raw.name.trim().slice(0, 64)
      : base.name;

  const styleId: StyleId = isStyleId(raw.styleId) ? raw.styleId : base.styleId;
  const styleDefaults = getStyleDefaults(styleId);

  const typographyRaw = isRecord(raw.typography) ? raw.typography : {};
  const fontId = FONT_OPTIONS.some((font) => font.id === typographyRaw.fontId)
    ? (typographyRaw.fontId as FontId)
    : styleDefaults.typography.fontId;
  const typography: TypographySettings = {
    fontId,
    uppercase:
      typeof typographyRaw.uppercase === "boolean"
        ? typographyRaw.uppercase
        : styleDefaults.typography.uppercase,
    scale:
      typeof typographyRaw.scale === "number" && Number.isFinite(typographyRaw.scale)
        ? clamp(typographyRaw.scale, 0.8, 1.2)
        : styleDefaults.typography.scale,
  };

  const paletteRaw = isRecord(raw.palette) ? raw.palette : {};
  const colors = {
    background: isHexColor(paletteRaw.background)
      ? paletteRaw.background
      : styleDefaults.palette.background,
    foreground: isHexColor(paletteRaw.foreground)
      ? paletteRaw.foreground
      : styleDefaults.palette.foreground,
    accent: isHexColor(paletteRaw.accent) ? paletteRaw.accent : styleDefaults.palette.accent,
  };
  const matchedPreset = findPresetByColors(colors);
  const palette: PaletteSettings = {
    ...colors,
    presetId: matchedPreset ? matchedPreset.id : "custom",
  };

  const outputRaw = isRecord(raw.output) ? raw.output : {};
  const aspect = ASPECT_OPTIONS.some((option) => option.id === outputRaw.aspect)
    ? (outputRaw.aspect as AspectRatioId)
    : styleDefaults.output.aspect;
  const resolution: ResolutionId =
    outputRaw.resolution === "1080p" || outputRaw.resolution === "720p"
      ? outputRaw.resolution
      : styleDefaults.output.resolution;
  const fps: FrameRate = outputRaw.fps === 60 ? 60 : styleDefaults.output.fps;

  const output: OutputSettings = {
    aspect,
    resolution,
    fps,
    container: "mp4",
  };

  const script = typeof raw.script === "string" ? normalizeScript(raw.script) : base.script;
  const transcript = normalizeTranscript(raw.transcript);
  const transcriptSource = transcript ? normalizeTranscriptSource(raw.transcriptSource) : null;
  const phraseEdits = transcript ? normalizePhraseEdits(raw.phraseEdits) : {};
  const lastRender = normalizeRenderRecord(raw.lastRender);
  const media = normalizeMediaAssets(raw.media);
  const timeline = normalizeTimelinePlan(raw.timeline) ?? null;
  const recipeParams =
    normalizeRecipeParams(raw.recipeParams) ?? { ...(base.recipeParams ?? { intensity: 1 }) };
  const autoReel = normalizeAutoReelConfig(raw.autoReel);

  return {
    version: 1,
    name,
    styleId,
    typography,
    palette,
    output,
    overlayEnabled: typeof raw.overlayEnabled === "boolean" ? raw.overlayEnabled : base.overlayEnabled,
    script,
    transcript,
    transcriptSource,
    phraseEdits,
    phraseMode: normalizePhraseMode(raw.phraseMode),
    lastRender,
    media,
    timeline,
    recipeParams,
    ...(autoReel ? { autoReel } : {}),
  };
}

function emptyTimeline(): TimelinePlan {
  return {
    segments: [],
    audio: [],
    captions: [],
    titles: [],
    graphics: [],
    soundBed: true,
  };
}

function nextUniqueId(existing: { id?: string }[], prefix: "seg" | "audio", pad = 2): string {
  const taken = new Set(existing.map((item) => item.id).filter(Boolean));
  let index = existing.length + 1;
  let candidate = `${prefix}-${String(index).padStart(pad, "0")}`;
  while (taken.has(candidate)) {
    index += 1;
    candidate = `${prefix}-${String(index).padStart(pad, "0")}`;
  }
  return candidate;
}

function defaultSegmentForAsset(asset: MediaAsset, id: string): TimelineSegment {
  return {
    id,
    mediaId: asset.id,
    transition: "cut",
    fit: "cover",
    ...(asset.kind === "image"
      ? { durationMs: 3000 }
      : {
          sourceStartMs: 0,
          ...(asset.durationMs ? { sourceEndMs: asset.durationMs } : {}),
        }),
  };
}

function loadProject(): StudioProject {
  if (cachedProject) return cachedProject;
  if (typeof window === "undefined") return DEFAULT_PROJECT;

  try {
    const stored = window.localStorage.getItem(PROJECT_STORAGE_KEY);
    cachedProject = stored ? normalizeProject(JSON.parse(stored) as unknown) : DEFAULT_PROJECT;
  } catch {
    cachedProject = DEFAULT_PROJECT;
    cachedSaveStatus = "unavailable";
  }
  return cachedProject;
}

function persistProject(project: StudioProject) {
  try {
    window.localStorage.setItem(PROJECT_STORAGE_KEY, JSON.stringify(project));
    cachedSaveStatus = "saved";
  } catch {
    cachedSaveStatus = "unavailable";
  }
}

function updateProject(updater: (project: StudioProject) => StudioProject) {
  cachedProject = updater(loadProject());
  if (typeof window !== "undefined") persistProject(cachedProject);
  emit();
}

function subscribe(listener: () => void) {
  listeners.add(listener);

  const onStorage = (event: StorageEvent) => {
    if (event.key !== PROJECT_STORAGE_KEY) return;
    cachedProject = null;
    loadProject();
    listener();
  };

  if (typeof window !== "undefined") window.addEventListener("storage", onStorage);

  return () => {
    listeners.delete(listener);
    if (typeof window !== "undefined") window.removeEventListener("storage", onStorage);
  };
}

const getProjectSnapshot = () => loadProject();
const getProjectServerSnapshot = () => DEFAULT_PROJECT;
const getSaveStatusSnapshot = () => {
  // Ensures the project has been read and any storage failure recorded.
  if (typeof window !== "undefined") loadProject();
  return cachedSaveStatus;
};
const getSaveStatusServerSnapshot = (): SaveStatus => "saved";
const getHydratedSnapshot = () => true;
const getHydratedServerSnapshot = () => false;

/* ------------------------------------------------------------------ */
/*  Public hook                                                        */
/* ------------------------------------------------------------------ */

export function useStudioProject() {
  const project = useSyncExternalStore(subscribe, getProjectSnapshot, getProjectServerSnapshot);
  const saveStatus = useSyncExternalStore(subscribe, getSaveStatusSnapshot, getSaveStatusServerSnapshot);
  const hydrated = useSyncExternalStore(noopSubscribe, getHydratedSnapshot, getHydratedServerSnapshot);

  const setName = useCallback((name: string) => {
    updateProject((current) => ({ ...current, name: name.slice(0, 64) }));
  }, []);

  const updateTypography = useCallback((patch: Partial<TypographySettings>) => {
    updateProject((current) => {
      const next = { ...current.typography, ...patch };
      next.scale = clamp(next.scale, 0.8, 1.2);
      return { ...current, typography: next };
    });
  }, []);

  const updatePalette = useCallback((patch: Partial<Omit<PaletteSettings, "presetId">>) => {
    updateProject((current) => {
      const merged = { ...current.palette, ...patch };
      const preset = findPresetByColors(merged);
      const presetId: PalettePresetId = preset ? preset.id : "custom";
      return { ...current, palette: { ...merged, presetId } };
    });
  }, []);

  const applyPalettePreset = useCallback((presetId: PalettePresetId) => {
    const preset = PALETTE_PRESETS.find((item) => item.id === presetId);
    if (!preset) return;
    updateProject((current) => ({ ...current, palette: paletteFromPreset(preset) }));
  }, []);

  const updateOutput = useCallback((patch: Partial<OutputSettings>) => {
    updateProject((current) => ({ ...current, output: { ...current.output, ...patch, container: "mp4" } }));
  }, []);

  const setOverlayEnabled = useCallback((overlayEnabled: boolean) => {
    updateProject((current) => ({ ...current, overlayEnabled }));
  }, []);

  const setScript = useCallback((script: string) => {
    updateProject((current) => ({ ...current, script: normalizeScript(script) }));
  }, []);

  const applyTranscript = useCallback(
    (transcript: Transcript, source: TranscriptSource) => {
      updateProject((current) => ({
        ...current,
        transcript,
        transcriptSource: source,
        phraseEdits: {},
        phraseMode: "auto",
      }));
    },
    [],
  );

  const clearTranscript = useCallback(() => {
    updateProject((current) => {
      if (
        current.transcript === null &&
        current.transcriptSource === null &&
        Object.keys(current.phraseEdits).length === 0
      ) {
        return current;
      }
      return { ...current, transcript: null, transcriptSource: null, phraseEdits: {} };
    });
  }, []);

  const setPhraseEdit = useCallback((phraseId: string, edit: PhraseEdit | null) => {
    if (!/^phrase-\d+$/.test(phraseId)) return;
    updateProject((current) => {
      const next = { ...current.phraseEdits };
      if (edit === null) {
        if (!(phraseId in next)) return current;
        delete next[phraseId];
        return { ...current, phraseEdits: next };
      }
      const normalized = normalizePhraseEdit(edit);
      if (!normalized) {
        if (!(phraseId in next)) return current;
        delete next[phraseId];
      } else {
        next[phraseId] = normalized;
      }
      return { ...current, phraseEdits: next };
    });
  }, []);

  const clearPhraseEdits = useCallback(() => {
    updateProject((current) =>
      Object.keys(current.phraseEdits).length === 0
        ? current
        : { ...current, phraseEdits: {} },
    );
  }, []);

  const setPhraseMode = useCallback((phraseMode: PhraseMode) => {
    updateProject((current) =>
      current.phraseMode === phraseMode ? current : { ...current, phraseMode },
    );
  }, []);

  const selectStyle = useCallback((styleId: StyleId) => {
    if (!isStyleId(styleId)) return;
    updateProject((current) => applyStyleSelection(current, styleId));
  }, []);

  const setLastRender = useCallback((render: RenderRecord | null) => {
    updateProject((current) => {
      const normalized = normalizeRenderRecord(render);
      if (!normalized && current.lastRender === null) return current;
      return { ...current, lastRender: normalized };
    });
  }, []);

  const setSingleMedia = useCallback((asset: MediaAsset) => {
    updateProject((current) => ({
      ...current,
      media: normalizeMediaAssets([asset]),
      timeline: null,
    }));
  }, []);

  const addMediaAssets = useCallback(
    (assets: MediaAsset[], options?: { activateTimeline?: boolean }) => {
      if (assets.length === 0) return;
      updateProject((current) => {
        const normalized = normalizeMediaAssets(assets);
        if (normalized.length === 0) return current;
        const merged = new Map<string, MediaAsset>();
        for (const asset of current.media ?? []) merged.set(asset.id, asset);
        for (const asset of normalized) merged.set(asset.id, asset);
        const media = normalizeMediaAssets([...merged.values()]);

        let timeline = current.timeline ?? null;
        if (options?.activateTimeline) {
          if (timeline) {
            const existingIds = new Set(timeline.segments.map((segment) => segment.mediaId));
            const additions = normalized
              .filter(
                (asset) =>
                  (asset.kind === "video" || asset.kind === "image") &&
                  !existingIds.has(asset.id),
              )
              .map((asset) => defaultSegmentForAsset(asset, ""));
            if (additions.length > 0) {
              const segments = [...timeline.segments];
              for (const addition of additions) {
                const id = nextUniqueId(segments, "seg");
                segments.push({ ...addition, id });
              }
              timeline =
                normalizeTimelinePlan({ ...timeline, segments }) ?? timeline;
            }
          } else {
            timeline = getEffectiveTimeline({ ...current, media, timeline: null });
          }
        }
        return { ...current, media, timeline };
      });
    },
    [],
  );

  const updateMediaAsset = useCallback((id: string, patch: Partial<MediaAsset>) => {
    updateProject((current) => {
      const existing = (current.media ?? []).find((asset) => asset.id === id);
      if (!existing) return current;
      const normalized = normalizeMediaAssets([{ ...existing, ...patch, id }])[0];
      if (!normalized) return current;
      return {
        ...current,
        media: (current.media ?? []).map((asset) => (asset.id === id ? normalized : asset)),
      };
    });
  }, []);

  const removeMediaAsset = useCallback((id: string) => {
    updateProject((current) => {
      const media = (current.media ?? []).filter((asset) => asset.id !== id);
      let timeline = current.timeline ?? null;
      if (timeline) {
        const next = normalizeTimelinePlan({
          ...timeline,
          segments: timeline.segments.filter((segment) => segment.mediaId !== id),
          audio: (timeline.audio ?? []).filter((layer) => layer.mediaId !== id),
        });
        timeline = next ?? null;
      }
      return { ...current, media, timeline };
    });
  }, []);

  const clearMedia = useCallback(() => {
    updateProject((current) => ({ ...current, media: [], timeline: null }));
  }, []);
  const activateTimeline = useCallback(() => {
    updateProject((current) => {
      if (current.timeline) return current;
      const timeline = getEffectiveTimeline(current);
      return timeline ? { ...current, timeline } : current;
    });
  }, []);


  const appendSegment = useCallback((mediaId: string) => {
    updateProject((current) => {
      const asset = (current.media ?? []).find((item) => item.id === mediaId);
      if (!asset || asset.kind === "audio") return current;
      const base = current.timeline ?? getEffectiveTimeline(current) ?? emptyTimeline();
      const id = nextUniqueId(base.segments, "seg");
      const segment = defaultSegmentForAsset(asset, id);
      const timeline = normalizeTimelinePlan({
        ...base,
        segments: [...base.segments, segment],
      });
      return timeline ? { ...current, timeline } : current;
    });
  }, []);

  const updateSegment = useCallback(
    (segmentId: string, patch: Partial<Omit<TimelineSegment, "id">>) => {
      updateProject((current) => {
        const base = current.timeline ?? getEffectiveTimeline(current);
        if (!base) return current;
        const timeline = normalizeTimelinePlan({
          ...base,
          segments: base.segments.map((segment) =>
            segment.id === segmentId ? { ...segment, ...patch, id: segment.id } : segment,
          ),
        });
        return timeline ? { ...current, timeline } : current;
      });
    },
    [],
  );

  const moveSegment = useCallback((segmentId: string, direction: -1 | 1) => {
    updateProject((current) => {
      const base = current.timeline ?? getEffectiveTimeline(current);
      if (!base) return current;
      const index = base.segments.findIndex((segment) => segment.id === segmentId);
      const target = index + direction;
      if (index < 0 || target < 0 || target >= base.segments.length) return current;
      const segments = [...base.segments];
      [segments[index], segments[target]] = [segments[target], segments[index]];
      if (segments[0]?.transition && segments[0].transition !== "cut") {
        segments[0] = { ...segments[0], transition: "cut" };
      }
      const timeline = normalizeTimelinePlan({ ...base, segments });
      return timeline ? { ...current, timeline } : current;
    });
  }, []);

  const removeSegment = useCallback((segmentId: string) => {
    updateProject((current) => {
      const base = current.timeline ?? getEffectiveTimeline(current);
      if (!base) return current;
      const segments = base.segments.filter((segment) => segment.id !== segmentId);
      if (segments[0]?.transition && segments[0].transition !== "cut") {
        segments[0] = { ...segments[0], transition: "cut" };
      }
      const timeline = normalizeTimelinePlan({ ...base, segments });
      return timeline ? { ...current, timeline } : current;
    });
  }, []);

  const withTimeline = useCallback(
    (mutator: (timeline: TimelinePlan, current: StudioProject) => TimelinePlan) => {
      updateProject((current) => {
        const base = current.timeline ?? getEffectiveTimeline(current) ?? emptyTimeline();
        const timeline = normalizeTimelinePlan(mutator(base, current));
        return timeline ? { ...current, timeline } : current;
      });
    },
    [],
  );

  const setCaptions = useCallback(
    (captions: TimelineCaption[]) => {
      withTimeline((timeline) => ({ ...timeline, captions }));
    },
    [withTimeline],
  );

  const setTitles = useCallback(
    (titles: TimelineTitle[]) => {
      withTimeline((timeline) => ({ ...timeline, titles }));
    },
    [withTimeline],
  );

  const setGraphics = useCallback(
    (graphics: TimelineGraphic[]) => {
      withTimeline((timeline) => ({ ...timeline, graphics }));
    },
    [withTimeline],
  );

  const setSoundBed = useCallback(
    (soundBed: boolean) => {
      withTimeline((timeline) => ({ ...timeline, soundBed }));
    },
    [withTimeline],
  );

  const addAudioLayer = useCallback(
    (mediaId: string) => {
      updateProject((current) => {
        const asset = (current.media ?? []).find((item) => item.id === mediaId);
        if (!asset || asset.kind !== "audio") return current;
        const base = current.timeline ?? getEffectiveTimeline(current) ?? emptyTimeline();
        const mediaMap = new Map((current.media ?? []).map((item) => [item.id, item]));
        const estimate = estimateTimelineDuration(base, mediaMap);
        const total = Math.max(
          1000,
          estimate.durationMs > 0 ? estimate.durationMs : (asset.durationMs ?? 5000),
        );
        const id = nextUniqueId(base.audio ?? [], "audio");
        const layer: TimelineAudioLayer = {
          id,
          mediaId,
          startMs: 0,
          sourceStartMs: 0,
          volume: 0.35,
          fadeInMs: 200,
          fadeOutMs: 400,
          loop: asset.durationMs ? asset.durationMs < total : true,
        };
        const timeline = normalizeTimelinePlan({
          ...base,
          audio: [...(base.audio ?? []), layer],
        });
        return timeline ? { ...current, timeline } : current;
      });
    },
    [],
  );

  const updateAudioLayer = useCallback(
    (layerId: string, patch: Partial<Omit<TimelineAudioLayer, "id" | "mediaId">>) => {
      updateProject((current) => {
        const base = current.timeline ?? getEffectiveTimeline(current);
        if (!base) return current;
        const timeline = normalizeTimelinePlan({
          ...base,
          audio: (base.audio ?? []).map((layer) =>
            layer.id === layerId ? { ...layer, ...patch, id: layer.id } : layer,
          ),
        });
        return timeline ? { ...current, timeline } : current;
      });
    },
    [],
  );

  const removeAudioLayer = useCallback((layerId: string) => {
    updateProject((current) => {
      const base = current.timeline ?? getEffectiveTimeline(current);
      if (!base) return current;
      const timeline = normalizeTimelinePlan({
        ...base,
        audio: (base.audio ?? []).filter((layer) => layer.id !== layerId),
      });
      return timeline ? { ...current, timeline } : current;
    });
  }, []);

  const updateRecipeParams = useCallback((patch: Partial<RecipeParams>) => {
    updateProject((current) => {
      const merged = normalizeRecipeParams({
        ...(current.recipeParams ?? { intensity: 1 }),
        ...patch,
      });
      const recipeParams = merged ?? { ...(current.recipeParams ?? { intensity: 1 }) };
      return { ...current, recipeParams };
    });
  }, []);

  const setAutoReelConfig = useCallback((patch: Partial<AutoReelProjectConfig>) => {
    updateProject((current) => {
      const autoReel = normalizeAutoReelConfig(
        { ...(current.autoReel ?? { enabled: false }), ...patch },
        current.autoReel,
      );
      return autoReel ? { ...current, autoReel } : current;
    });
  }, []);

  const resetProject = useCallback(() => {
    cachedProject = {
      ...DEFAULT_PROJECT,
      typography: { ...DEFAULT_PROJECT.typography },
      palette: { ...DEFAULT_PROJECT.palette },
      output: { ...DEFAULT_PROJECT.output },
      phraseEdits: {},
      media: [],
      timeline: null,
      recipeParams: { ...(DEFAULT_PROJECT.recipeParams ?? { intensity: 1 }) },
    };
    if (typeof window !== "undefined") persistProject(cachedProject);
    emit();
  }, []);

  return {
    project,
    hydrated,
    saveStatus,
    setName,
    updateTypography,
    updatePalette,
    applyPalettePreset,
    updateOutput,
    setOverlayEnabled,
    setScript,
    applyTranscript,
    clearTranscript,
    setPhraseEdit,
    clearPhraseEdits,
    setPhraseMode,
    selectStyle,
    setLastRender,
    resetProject,
    setSingleMedia,
    addMediaAssets,
    updateMediaAsset,
    removeMediaAsset,
    clearMedia,
    activateTimeline,
    appendSegment,
    updateSegment,
    moveSegment,
    removeSegment,
    setCaptions,
    setTitles,
    setGraphics,
    setSoundBed,
    addAudioLayer,
    updateAudioLayer,
    removeAudioLayer,
    updateRecipeParams,
    setAutoReelConfig,
  };
}

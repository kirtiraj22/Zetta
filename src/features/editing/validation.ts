/**
 * Pure editing model normalisation + validation.
 *
 * Shared by browser drafts, the render API and the MCP project service so
 * every interface accepts the same schema and produces the same errors.
 */

import type { StudioProject, StyleId } from "@/features/studio/types";
import type { AutoReelProjectConfig } from "@/features/auto-reel/contracts";
import { getStyleDefaults, isStyleId } from "@/features/styles/catalog";
import type {
  EditingPlan,
  GraphicKind,
  MediaAsset,
  MediaKind,
  RecipeParams,
  TimelineAudioLayer,
  TimelineCaption,
  TimelineGraphic,
  TimelinePlan,
  TimelineSegment,
  TimelineTitle,
  TransitionType,
  ValidationIssue,
  ValidationResult,
} from "./contracts";

export const MAX_MEDIA_ASSETS = 64;
export const MAX_SEGMENTS = 80;
export const MAX_AUDIO_LAYERS = 24;
export const MAX_CAPTIONS = 500;
export const MAX_TITLES = 80;
export const MAX_GRAPHICS = 80;
export const MAX_PROJECT_DURATION_MS = 10 * 60 * 1000;

export const TRANSITION_TYPES: readonly TransitionType[] = [
  "cut",
  "fade",
  "dip-black",
  "slide-left",
  "slide-up",
  "zoom",
  "flash",
  "wipe",
];

export const GRAPHIC_KINDS: readonly GraphicKind[] = [
  "lower-third",
  "stat-card",
  "callout",
  "checklist",
  "chapter",
];

const MEDIA_ID_PATTERN = /^[a-zA-Z0-9][a-zA-Z0-9_-]{0,63}$/;
const SEGMENT_ID_PATTERN = /^[a-zA-Z0-9][a-zA-Z0-9_-]{0,63}$/;
export const PROJECT_ID_PATTERN = /^p-[a-z0-9-]{6,64}$/;
export const JOB_ID_PATTERN = /^job-[a-z0-9-]{6,64}$/;

const VIDEO_EXTENSIONS = new Set(["mp4", "mov", "m4v", "webm", "mkv", "avi"]);
const IMAGE_EXTENSIONS = new Set(["jpg", "jpeg", "png", "webp", "bmp", "gif"]);
const AUDIO_EXTENSIONS = new Set(["mp3", "wav", "m4a", "aac", "flac", "ogg", "opus", "aiff"]);

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function isValidMediaId(value: unknown): value is string {
  return typeof value === "string" && MEDIA_ID_PATTERN.test(value);
}

function clampNumber(value: unknown, min: number, max: number, fallback?: number): number | undefined {
  if (typeof value !== "number" || !Number.isFinite(value)) return fallback;
  return Math.min(max, Math.max(min, value));
}

function cleanText(value: unknown, max: number): string | undefined {
  if (typeof value !== "string") return undefined;
  const clean = value.replace(/\s+/g, " ").trim().slice(0, max);
  return clean || undefined;
}

function fileExtension(fileName: string): string {
  const match = /\.([a-zA-Z0-9]{1,5})$/.exec(fileName.trim());
  return match ? match[1].toLowerCase() : "";
}

export function inferMediaKind(input: {
  kind?: unknown;
  mimeType?: unknown;
  fileName?: unknown;
}): MediaKind {
  if (input.kind === "video" || input.kind === "image" || input.kind === "audio") {
    return input.kind;
  }
  const mime = typeof input.mimeType === "string" ? input.mimeType.toLowerCase() : "";
  if (mime.startsWith("video/")) return "video";
  if (mime.startsWith("image/")) return "image";
  if (mime.startsWith("audio/")) return "audio";
  const ext = fileExtension(typeof input.fileName === "string" ? input.fileName : "");
  if (IMAGE_EXTENSIONS.has(ext)) return "image";
  if (AUDIO_EXTENSIONS.has(ext)) return "audio";
  return "video";
}

export function mediaKindFromPath(filePath: string): MediaKind | null {
  const ext = fileExtension(filePath);
  if (VIDEO_EXTENSIONS.has(ext)) return "video";
  if (IMAGE_EXTENSIONS.has(ext)) return "image";
  if (AUDIO_EXTENSIONS.has(ext)) return "audio";
  return null;
}

export function isSafeRelativeMediaPath(value: string): boolean {
  if (!value || value.length > 360) return false;
  if (value.includes("\0") || value.includes("\\") || value.startsWith("/")) return false;
  if (/^[a-zA-Z]:/.test(value)) return false;
  const parts = value.split("/");
  if (parts.some((part) => part === "" || part === "." || part === "..")) return false;
  return true;
}

export function normalizeMediaAssets(raw: unknown): MediaAsset[] {
  if (!Array.isArray(raw)) return [];
  const result: MediaAsset[] = [];
  const seen = new Set<string>();
  for (const item of raw.slice(0, MAX_MEDIA_ASSETS + 8)) {
    if (!isRecord(item) || result.length >= MAX_MEDIA_ASSETS) continue;
    const id = typeof item.id === "string" ? item.id.trim() : "";
    if (!isValidMediaId(id) || seen.has(id)) continue;
    const rawFileName = cleanText(item.fileName, 200);
    const path =
      typeof item.path === "string" && isSafeRelativeMediaPath(item.path.trim())
        ? item.path.trim()
        : undefined;
    const fileName =
      rawFileName || (path ? path.split("/").pop()?.slice(0, 200) : undefined) || id;
    const kind = inferMediaKind({
      kind: item.kind,
      mimeType: item.mimeType,
      fileName,
    });
    const durationMs = clampNumber(item.durationMs, 0, 24 * 3600 * 1000);
    const width = clampNumber(item.width, 0, 16384);
    const height = clampNumber(item.height, 0, 16384);
    const sizeBytes = clampNumber(item.sizeBytes, 0, 4 * 1024 * 1024 * 1024);
    seen.add(id);
    result.push({
      id,
      kind,
      fileName,
      ...(typeof item.mimeType === "string" && item.mimeType.trim()
        ? { mimeType: item.mimeType.trim().slice(0, 100) }
        : {}),
      ...(sizeBytes !== undefined ? { sizeBytes: Math.round(sizeBytes) } : {}),
      ...(path ? { path } : {}),
      ...(durationMs !== undefined && durationMs > 0 ? { durationMs: Math.round(durationMs) } : {}),
      ...(width !== undefined && width > 0 ? { width: Math.round(width) } : {}),
      ...(height !== undefined && height > 0 ? { height: Math.round(height) } : {}),
      ...(typeof item.hasAudio === "boolean" ? { hasAudio: item.hasAudio } : {}),
    });
  }
  return result;
}

function normalizeTransition(value: unknown): TransitionType {
  return typeof value === "string" && (TRANSITION_TYPES as readonly string[]).includes(value)
    ? (value as TransitionType)
    : "cut";
}

function normalizeSegments(raw: unknown): TimelineSegment[] {
  if (!Array.isArray(raw)) return [];
  const result: TimelineSegment[] = [];
  const seen = new Set<string>();
  for (const item of raw.slice(0, MAX_SEGMENTS + 8)) {
    if (!isRecord(item) || result.length >= MAX_SEGMENTS) continue;
    const rawId = typeof item.id === "string" ? item.id.trim() : "";
    let id = SEGMENT_ID_PATTERN.test(rawId) ? rawId : `seg-${String(result.length + 1).padStart(2, "0")}`;
    if (seen.has(id)) id = `${id}-${result.length + 1}`;
    const mediaId = typeof item.mediaId === "string" ? item.mediaId.trim().slice(0, 64) : "";
    if (!mediaId) continue;
    const sourceStartMs = clampNumber(item.sourceStartMs, 0, 24 * 3600 * 1000);
    const sourceEndMs = clampNumber(item.sourceEndMs, 0, 24 * 3600 * 1000);
    const durationMs = clampNumber(item.durationMs, 100, 600_000);
    const transitionDurationMs = clampNumber(item.transitionDurationMs, 0, 3000);
    const volume = clampNumber(item.volume, 0, 2);
    const fit = item.fit === "contain" ? "contain" : "cover";
    seen.add(id);
    result.push({
      id,
      mediaId,
      ...(sourceStartMs !== undefined ? { sourceStartMs: Math.round(sourceStartMs) } : {}),
      ...(sourceEndMs !== undefined ? { sourceEndMs: Math.round(sourceEndMs) } : {}),
      ...(durationMs !== undefined ? { durationMs: Math.round(durationMs) } : {}),
      transition: normalizeTransition(item.transition),
      ...(transitionDurationMs !== undefined
        ? { transitionDurationMs: Math.round(transitionDurationMs) }
        : {}),
      fit,
      ...(volume !== undefined ? { volume } : {}),
      ...(cleanText(item.label, 80) ? { label: cleanText(item.label, 80) } : {}),
    });
  }
  return result;
}

function normalizeAudioLayers(raw: unknown): TimelineAudioLayer[] {
  if (!Array.isArray(raw)) return [];
  const result: TimelineAudioLayer[] = [];
  const seen = new Set<string>();
  for (const item of raw.slice(0, MAX_AUDIO_LAYERS + 8)) {
    if (!isRecord(item) || result.length >= MAX_AUDIO_LAYERS) continue;
    const mediaId = typeof item.mediaId === "string" ? item.mediaId.trim().slice(0, 64) : "";
    if (!mediaId) continue;
    const rawId = typeof item.id === "string" ? item.id.trim() : "";
    let id = SEGMENT_ID_PATTERN.test(rawId) ? rawId : `audio-${String(result.length + 1).padStart(2, "0")}`;
    if (seen.has(id)) id = `${id}-${result.length + 1}`;
    const startMs = clampNumber(item.startMs, 0, 24 * 3600 * 1000, 0) as number;
    const endMs = clampNumber(item.endMs, 0, 24 * 3600 * 1000);
    const sourceStartMs = clampNumber(item.sourceStartMs, 0, 24 * 3600 * 1000);
    const volume = clampNumber(item.volume, 0, 2);
    const fadeInMs = clampNumber(item.fadeInMs, 0, 10_000);
    const fadeOutMs = clampNumber(item.fadeOutMs, 0, 10_000);
    seen.add(id);
    result.push({
      id,
      mediaId,
      startMs: Math.round(startMs),
      ...(endMs !== undefined ? { endMs: Math.round(endMs) } : {}),
      ...(sourceStartMs !== undefined ? { sourceStartMs: Math.round(sourceStartMs) } : {}),
      ...(volume !== undefined ? { volume } : {}),
      ...(fadeInMs !== undefined ? { fadeInMs: Math.round(fadeInMs) } : {}),
      ...(fadeOutMs !== undefined ? { fadeOutMs: Math.round(fadeOutMs) } : {}),
      ...(typeof item.loop === "boolean" ? { loop: item.loop } : {}),
    });
  }
  return result;
}

function normalizeCaptions(raw: unknown): TimelineCaption[] {
  if (!Array.isArray(raw)) return [];
  const result: TimelineCaption[] = [];
  for (const item of raw.slice(0, MAX_CAPTIONS + 8)) {
    if (!isRecord(item) || result.length >= MAX_CAPTIONS) continue;
    const text = cleanText(item.text, 240);
    const startMs = clampNumber(item.startMs, 0, 24 * 3600 * 1000);
    const endMs = clampNumber(item.endMs, 0, 24 * 3600 * 1000);
    if (!text || startMs === undefined || endMs === undefined || endMs <= startMs) continue;
    const emphasis = Array.isArray(item.emphasis)
      ? item.emphasis
          .filter((token): token is string => typeof token === "string")
          .map((token) => token.trim().replace(/^\*+|\*+$/g, "").slice(0, 40))
          .filter(Boolean)
          .slice(0, 4)
      : [];
    const id = cleanText(item.id, 64);
    result.push({
      ...(id ? { id } : {}),
      text,
      startMs: Math.round(startMs),
      endMs: Math.round(endMs),
      ...(emphasis.length > 0 ? { emphasis } : {}),
    });
  }
  return result;
}

function normalizeTitles(raw: unknown): TimelineTitle[] {
  if (!Array.isArray(raw)) return [];
  const result: TimelineTitle[] = [];
  for (const item of raw.slice(0, MAX_TITLES + 8)) {
    if (!isRecord(item) || result.length >= MAX_TITLES) continue;
    const text = cleanText(item.text, 180);
    const startMs = clampNumber(item.startMs, 0, 24 * 3600 * 1000);
    const endMs = clampNumber(item.endMs, 0, 24 * 3600 * 1000);
    if (!text || startMs === undefined || endMs === undefined || endMs <= startMs) continue;
    const position =
      item.position === "lower" ||
      item.position === "upper" ||
      item.position === "full" ||
      item.position === "center"
        ? item.position
        : "lower";
    const id = cleanText(item.id, 64);
    const kicker = cleanText(item.kicker, 80);
    result.push({
      ...(id ? { id } : {}),
      text,
      startMs: Math.round(startMs),
      endMs: Math.round(endMs),
      ...(kicker ? { kicker } : {}),
      position,
    });
  }
  return result;
}

function normalizeGraphics(raw: unknown): TimelineGraphic[] {
  if (!Array.isArray(raw)) return [];
  const result: TimelineGraphic[] = [];
  for (const item of raw.slice(0, MAX_GRAPHICS + 8)) {
    if (!isRecord(item) || result.length >= MAX_GRAPHICS) continue;
    const text = cleanText(item.text, 160);
    const startMs = clampNumber(item.startMs, 0, 24 * 3600 * 1000);
    const endMs = clampNumber(item.endMs, 0, 24 * 3600 * 1000);
    if (!text || startMs === undefined || endMs === undefined || endMs <= startMs) continue;
    const kind: GraphicKind =
      typeof item.kind === "string" && (GRAPHIC_KINDS as readonly string[]).includes(item.kind)
        ? (item.kind as GraphicKind)
        : "lower-third";
    const items = Array.isArray(item.items)
      ? item.items
          .filter((entry): entry is string => typeof entry === "string")
          .map((entry) => entry.trim().slice(0, 120))
          .filter(Boolean)
          .slice(0, 6)
      : undefined;
    const id = cleanText(item.id, 64);
    const subtitle = cleanText(item.subtitle, 120);
    const value = cleanText(item.value, 40);
    result.push({
      ...(id ? { id } : {}),
      kind,
      text,
      startMs: Math.round(startMs),
      endMs: Math.round(endMs),
      ...(subtitle ? { subtitle } : {}),
      ...(value ? { value } : {}),
      ...(items && items.length > 0 ? { items } : {}),
    });
  }
  return result;
}

export function normalizeTimelinePlan(raw: unknown): TimelinePlan | undefined {
  if (!isRecord(raw)) return undefined;
  const hasAnyField =
    "segments" in raw ||
    "audio" in raw ||
    "captions" in raw ||
    "titles" in raw ||
    "graphics" in raw ||
    "soundBed" in raw;
  if (!hasAnyField) return undefined;
  return {
    segments: normalizeSegments(raw.segments),
    audio: normalizeAudioLayers(raw.audio),
    captions: normalizeCaptions(raw.captions),
    titles: normalizeTitles(raw.titles),
    graphics: normalizeGraphics(raw.graphics),
    soundBed: typeof raw.soundBed === "boolean" ? raw.soundBed : true,
  };
}

export function normalizeRecipeParams(raw: unknown): RecipeParams | undefined {
  if (!isRecord(raw)) return undefined;
  const intensity = clampNumber(raw.intensity, 0.5, 1.5);
  if (intensity === undefined) return undefined;
  return { intensity: Math.round(intensity * 100) / 100 };
}

export function normalizeAutoReelConfig(
  raw: unknown,
  existing?: AutoReelProjectConfig,
): AutoReelProjectConfig | undefined {
  if (!isRecord(raw)) return existing;
  const next: AutoReelProjectConfig = { ...(existing ?? { enabled: false }) };
  if (typeof raw.enabled === "boolean") next.enabled = raw.enabled;
  if ("brief" in raw) {
    const brief = cleanText(raw.brief, 600);
    if (brief) next.brief = brief;
    else delete next.brief;
  }
  for (const key of ["mainMediaId", "musicMediaId"] as const) {
    if (!(key in raw)) continue;
    const value = raw[key];
    if (typeof value === "string" && isValidMediaId(value.trim())) next[key] = value.trim();
    else delete next[key];
  }
  if ("supportingMediaIds" in raw) {
    const ids: string[] = [];
    const seen = new Set<string>();
    if (Array.isArray(raw.supportingMediaIds)) {
      for (const item of raw.supportingMediaIds.slice(0, 24)) {
        if (typeof item !== "string") continue;
        const id = item.trim();
        if (!isValidMediaId(id) || seen.has(id)) continue;
        seen.add(id);
        ids.push(id);
      }
    }
    if (ids.length > 0) next.supportingMediaIds = ids;
    else delete next.supportingMediaIds;
  }
  return next;
}

function issue(
  issues: ValidationIssue[],
  path: string,
  code: string,
  message: string,
  severity: ValidationIssue["severity"] = "error",
): void {
  issues.push({ path, code, message, severity });
}

function mediaMapOf(project: StudioProject, options: ValidateProjectOptions) {
  const assets = options.media ?? project.media ?? [];
  const map = new Map<string, MediaAsset>();
  for (const asset of assets) map.set(asset.id, asset);
  return { assets, map };
}

export interface ValidateProjectOptions {
  /** When true there must be at least one usable visual segment / source. */
  requireRenderable?: boolean;
  /** When true every referenced media asset must have a workspace-relative path. */
  requireMediaPaths?: boolean;
  /** Overrides project.media (e.g. after uploads or workspace enrichment). */
  media?: MediaAsset[];
  /** Known media durations keyed by media id (from probing). */
  mediaDurations?: Record<string, number>;
}

export function getEffectiveTimeline(project: StudioProject): TimelinePlan | null {
  if (project.timeline) return project.timeline;
  const media = project.media ?? [];
  const visual = media.filter((asset) => asset.kind === "video" || asset.kind === "image");
  if (visual.length === 0) return null;
  return {
    segments: visual.map((asset, index) => ({
      id: `seg-${String(index + 1).padStart(2, "0")}`,
      mediaId: asset.id,
      sourceStartMs: 0,
      ...(asset.kind === "image"
        ? { durationMs: 3000 }
        : asset.durationMs
          ? { sourceEndMs: asset.durationMs }
          : {}),
      transition: "cut",
      fit: "cover",
    })),
    audio: [],
    soundBed: true,
  };
}

export function estimateTimelineDuration(
  timeline: TimelinePlan,
  mediaById: Map<string, MediaAsset>,
  mediaDurations: Record<string, number> = {},
): { durationMs: number; segmentDurations: Map<string, number>; hasUnknown: boolean } {
  const segmentDurations = new Map<string, number>();
  const groups: { durationMs: number; transitionRequestedMs?: number }[] = [];
  let hasUnknown = false;
  timeline.segments.forEach((segment, index) => {
    const asset = mediaById.get(segment.mediaId);
    const knownDuration = mediaDurations[segment.mediaId] ?? asset?.durationMs ?? 0;
    let duration = 0;
    if (asset?.kind === "image") {
      duration = segment.durationMs ?? 3000;
    } else {
      const start = segment.sourceStartMs ?? 0;
      const end = segment.sourceEndMs;
      if (end !== undefined && end > start) duration = end - start;
      else if (knownDuration > start) duration = knownDuration - start;
      else {
        hasUnknown = true;
        duration = 0;
      }
    }
    segmentDurations.set(segment.id, duration);
    if (index === 0) {
      groups.push({ durationMs: duration });
    } else if (!segment.transition || segment.transition === "cut") {
      // Hard cuts are concatenated into the current run, matching the
      // composition planner and engine graph.
      groups[groups.length - 1].durationMs += duration;
    } else {
      groups.push({
        durationMs: duration,
        transitionRequestedMs: segment.transitionDurationMs ?? 400,
      });
    }
  });

  let total = groups[0]?.durationMs ?? 0;
  for (let index = 1; index < groups.length; index += 1) {
    const group = groups[index];
    if (group.durationMs > 0 && total > 0) {
      // Non-cut transitions overlap only between the accumulated run and the
      // incoming run, mirroring compileCompositionPlan exactly.
      const overlap = Math.max(
        1,
        Math.floor(
          Math.min(group.transitionRequestedMs ?? 400, total * 0.5, group.durationMs * 0.5),
        ),
      );
      total = total + group.durationMs - overlap;
    } else {
      total += group.durationMs;
    }
  }
  return { durationMs: Math.max(0, Math.round(total)), segmentDurations, hasUnknown };
}

export function validateProject(
  project: StudioProject,
  options: ValidateProjectOptions = {},
): ValidationResult {
  const issues: ValidationIssue[] = [];
  const name = typeof project.name === "string" ? project.name.trim() : "";
  if (!name) issue(issues, "name", "name-required", "The project needs a name.");
  if (name.length > 64) issue(issues, "name", "name-too-long", "Project names are capped at 64 characters.");
  if (!isStyleId(project.styleId)) {
    issue(issues, "styleId", "unknown-style", `Unknown creative recipe "${String(project.styleId)}".`);
  }
  if (!project.output || project.output.container !== "mp4") {
    issue(issues, "output", "invalid-output", "Only local MP4 output is supported.");
  }

  const { assets, map } = mediaMapOf(project, options);
  if (assets.length > MAX_MEDIA_ASSETS) {
    issue(issues, "media", "too-many-media", `Projects support up to ${MAX_MEDIA_ASSETS} media assets.`);
  }
  const seen = new Set<string>();
  assets.forEach((asset, index) => {
    const base = `media[${index}]`;
    if (!isValidMediaId(asset.id)) {
      issue(issues, `${base}.id`, "invalid-media-id", "Media ids must be 1–64 letters, digits, dashes or underscores.");
    }
    if (seen.has(asset.id)) {
      issue(issues, `${base}.id`, "duplicate-media-id", `Media id "${asset.id}" is used more than once.`);
    }
    seen.add(asset.id);
    if (!asset.fileName?.trim()) {
      issue(issues, `${base}.fileName`, "file-name-required", "Every media asset needs a file name.");
    }
    if (asset.path !== undefined && !isSafeRelativeMediaPath(asset.path)) {
      issue(
        issues,
        `${base}.path`,
        "unsafe-media-path",
        "Media paths must be workspace-relative and cannot contain '..', backslashes or absolute roots.",
      );
    }
    if (options.requireMediaPaths && !asset.path) {
      issue(
        issues,
        `${base}.path`,
        "media-path-required",
        `Media "${asset.fileName}" is not backed by a workspace file. Import it into the project first.`,
      );
    }
  });

  const autoReel = project.autoReel;
  if (autoReel) {
    if (autoReel.enabled && !autoReel.mainMediaId && !assets.some((asset) => asset.kind === "video")) {
      issue(
        issues,
        "autoReel.mainMediaId",
        "no-auto-reel-source",
        "Auto Reel needs a talking-head video asset before it can render.",
      );
    }
    if (autoReel.mainMediaId) {
      const main = map.get(autoReel.mainMediaId);
      if (!main) {
        issue(issues, "autoReel.mainMediaId", "unknown-media", `Auto Reel main media "${autoReel.mainMediaId}" does not exist.`);
      } else if (main.kind !== "video") {
        issue(issues, "autoReel.mainMediaId", "invalid-auto-reel-main", "Auto Reel needs a video as its main talking-head source.");
      }
    }
    if (autoReel.musicMediaId) {
      const music = map.get(autoReel.musicMediaId);
      if (!music) {
        issue(issues, "autoReel.musicMediaId", "unknown-media", `Auto Reel music "${autoReel.musicMediaId}" does not exist.`);
      } else if (music.kind !== "audio") {
        issue(issues, "autoReel.musicMediaId", "invalid-auto-reel-music", "Auto Reel music must reference an audio asset.");
      }
    }
    (autoReel.supportingMediaIds ?? []).forEach((id, index) => {
      const asset = map.get(id);
      if (!asset) {
        issue(issues, `autoReel.supportingMediaIds[${index}]`, "unknown-media", `Auto Reel supporting media "${id}" does not exist.`);
      } else if (asset.kind === "audio") {
        issue(issues, `autoReel.supportingMediaIds[${index}]`, "invalid-auto-reel-supporting", "Supporting Auto Reel media must be video or image assets.");
      }
    });
  }

  const timeline = project.timeline ?? null;
  const knownDurations: Record<string, number> = { ...(options.mediaDurations ?? {}) };
  for (const asset of assets) {
    if (knownDurations[asset.id] === undefined && asset.durationMs && asset.durationMs > 0) {
      knownDurations[asset.id] = asset.durationMs;
    }
  }

  let totalDurationMs: number | null = null;
  if (timeline) {
    if (timeline.segments.length === 0) {
      issue(issues, "timeline.segments", "timeline-empty", "A timeline needs at least one visual segment.");
    }
    const ids = new Set<string>();
    timeline.segments.forEach((segment, index) => {
      const base = `timeline.segments[${index}]`;
      if (!isValidMediaId(segment.id)) {
        issue(issues, `${base}.id`, "invalid-segment-id", "Segment ids must be short letters/digits/dashes.");
      }
      if (ids.has(segment.id)) {
        issue(issues, `${base}.id`, "duplicate-segment-id", `Segment id "${segment.id}" is duplicated.`);
      }
      ids.add(segment.id);
      const asset = map.get(segment.mediaId);
      if (!asset) {
        issue(
          issues,
          `${base}.mediaId`,
          "unknown-media",
          `Segment references unknown media "${segment.mediaId}". Add the media asset first.`,
        );
        return;
      }
      if (asset.kind === "audio") {
        issue(issues, `${base}.mediaId`, "audio-in-visual-timeline", "Only video and image assets can be timeline segments.");
        return;
      }
      const start = segment.sourceStartMs ?? 0;
      const end = segment.sourceEndMs;
      if (start < 0) issue(issues, `${base}.sourceStartMs`, "negative-time", "Segment start cannot be negative.");
      if (end !== undefined && end <= start) {
        issue(issues, `${base}.sourceEndMs`, "invalid-range", "Segment sourceEndMs must be greater than sourceStartMs.");
      }
      const knownDuration = knownDurations[segment.mediaId];
      if (asset.kind === "image") {
        if (segment.durationMs !== undefined && segment.durationMs < 100) {
          issue(issues, `${base}.durationMs`, "image-duration-too-short", "Still images need at least 100 ms on screen.");
        }
      } else if (knownDuration && knownDuration > 0) {
        if (start >= knownDuration) {
          issue(issues, `${base}.sourceStartMs`, "start-past-media", `Segment starts after the end of "${asset.fileName}".`);
        }
        if (end !== undefined && end > knownDuration + 50) {
          issue(issues, `${base}.sourceEndMs`, "end-past-media", `Segment ends after "${asset.fileName}" (${knownDuration} ms).`);
        }
      }
      if (segment.transition && !(TRANSITION_TYPES as readonly string[]).includes(segment.transition)) {
        issue(issues, `${base}.transition`, "invalid-transition", `Unknown transition "${String(segment.transition)}".`);
      }
      if (
        segment.transition &&
        segment.transition !== "cut" &&
        segment.transitionDurationMs !== undefined &&
        (segment.transitionDurationMs < 80 || segment.transitionDurationMs > 3000)
      ) {
        issue(issues, `${base}.transitionDurationMs`, "invalid-transition-duration", "Transitions must be 80–3000 ms.");
      }
      if (segment.fit && segment.fit !== "cover" && segment.fit !== "contain") {
        issue(issues, `${base}.fit`, "invalid-fit", "Segment fit must be cover or contain.");
      }
    });

    const estimate = estimateTimelineDuration(
      { ...timeline, segments: timeline.segments },
      map,
      knownDurations,
    );
    if (!estimate.hasUnknown) {
      totalDurationMs = estimate.durationMs;
      if (totalDurationMs <= 0) {
        issue(issues, "timeline", "timeline-zero-duration", "The timeline has no renderable duration.");
      }
      if (totalDurationMs > MAX_PROJECT_DURATION_MS) {
        issue(
          issues,
          "timeline",
          "timeline-too-long",
          `Timelines are capped at ${Math.round(MAX_PROJECT_DURATION_MS / 60000)} minutes on this local engine.`,
        );
      }
    }

    (timeline.audio ?? []).forEach((layer, index) => {
      const base = `timeline.audio[${index}]`;
      const asset = map.get(layer.mediaId);
      if (!asset) {
        issue(issues, `${base}.mediaId`, "unknown-media", `Audio layer references unknown media "${layer.mediaId}".`);
        return;
      }
      if (asset.kind !== "audio") {
        issue(issues, `${base}.mediaId`, "non-audio-layer", "Audio layers must reference an audio asset.");
      }
      if (layer.startMs < 0) {
        issue(issues, `${base}.startMs`, "negative-time", "Audio layer start cannot be negative.");
      }
      if (layer.endMs !== undefined && layer.endMs <= layer.startMs) {
        issue(issues, `${base}.endMs`, "invalid-range", "Audio layer endMs must be greater than startMs.");
      }
      if (layer.startMs > 24 * 3600 * 1000 || (layer.endMs ?? 0) > 24 * 3600 * 1000) {
        issue(issues, `${base}`, "time-out-of-range", "Audio layer timestamps are out of range.");
      }
      if (totalDurationMs !== null && totalDurationMs > 0 && layer.startMs >= totalDurationMs) {
        issue(issues, `${base}.startMs`, "audio-starts-after-timeline", "Audio layer starts after the video ends.");
      }
      if (totalDurationMs !== null && layer.endMs !== undefined && layer.endMs > totalDurationMs + 50) {
        issue(issues, `${base}.endMs`, "audio-past-timeline", "Audio layer ends after the video ends.");
      }
    });

    const checkCue = (
      kind: "captions" | "titles" | "graphics",
      cue: { startMs: number; endMs: number },
      index: number,
    ) => {
      const base = `timeline.${kind}[${index}]`;
      if (!Number.isFinite(cue.startMs) || !Number.isFinite(cue.endMs) || cue.endMs <= cue.startMs) {
        issue(issues, base, "invalid-cue-time", "Cue endMs must be greater than startMs.");
      }
      if (totalDurationMs !== null && totalDurationMs > 0) {
        if (cue.startMs >= totalDurationMs) {
          issue(issues, `${base}.startMs`, "cue-after-timeline", "Cue starts after the video ends.");
        } else if (cue.endMs > totalDurationMs + 100) {
          issue(issues, `${base}.endMs`, "cue-past-timeline", "Cue ends after the video ends.");
        }
      }
    };
    (timeline.captions ?? []).forEach((caption, index) => {
      checkCue("captions", caption, index);
      if (!caption.text.trim()) issue(issues, `timeline.captions[${index}].text`, "empty-text", "Caption text is empty.");
    });
    (timeline.titles ?? []).forEach((title, index) => {
      checkCue("titles", title, index);
      if (!title.text.trim()) issue(issues, `timeline.titles[${index}].text`, "empty-text", "Title text is empty.");
    });
    (timeline.graphics ?? []).forEach((graphic, index) => {
      checkCue("graphics", graphic, index);
      if (!graphic.text.trim()) issue(issues, `timeline.graphics[${index}].text`, "empty-text", "Graphic text is empty.");
    });
  }

  if (options.requireRenderable) {
    const hasTimelineVisual = Boolean(
      timeline && timeline.segments.some((segment) => {
        const asset = map.get(segment.mediaId);
        return asset?.kind === "video" || asset?.kind === "image";
      }),
    );
    const hasMediaVisual = assets.some((asset) => asset.kind === "video" || asset.kind === "image");
    if (!hasTimelineVisual && !hasMediaVisual) {
      issue(
        issues,
        "timeline.segments",
        "no-visual-source",
        "Add at least one video or image before rendering.",
      );
    }
  }

  return { valid: issues.every((entry) => entry.severity !== "error"), issues };
}

/**
 * Apply a partial structured editing plan on top of a project without mutating
 * either input. Invalid fields are normalised defensively; call validateProject
 * after applying to surface exact references that need fixing.
 */
export function applyEditingPlan(project: StudioProject, rawPlan: EditingPlan): StudioProject {
  const plan = isRecord(rawPlan) ? rawPlan : {};
  let next: StudioProject = { ...project };

  if (isStyleId(plan.recipe)) {
    const defaults = getStyleDefaults(plan.recipe as StyleId);
    next = {
      ...next,
      styleId: plan.recipe as StyleId,
      typography: { ...defaults.typography },
      palette: { ...defaults.palette },
      output: { ...next.output },
    };
  }
  if (isRecord(plan.recipeParams)) {
    next.recipeParams = normalizeRecipeParams(plan.recipeParams) ?? next.recipeParams;
  }
  if (isRecord(plan.palette)) {
    const palette = isRecord(plan.palette) ? plan.palette : {};
    const merged = { ...next.palette };
    for (const key of ["background", "foreground", "accent"] as const) {
      if (typeof palette[key] === "string" && /^#[0-9a-fA-F]{6}$/.test(palette[key] as string)) {
        merged[key] = palette[key] as string;
      }
    }
    next.palette = { ...merged, presetId: "custom" };
  }
  if (isRecord(plan.typography)) {
    const typo = plan.typography as Record<string, unknown>;
    const merged = { ...next.typography };
    if (typo.fontId === "anton" || typo.fontId === "archivo" || typo.fontId === "serif") {
      merged.fontId = typo.fontId;
    }
    if (typeof typo.uppercase === "boolean") merged.uppercase = typo.uppercase;
    if (typeof typo.scale === "number" && Number.isFinite(typo.scale)) {
      merged.scale = Math.min(1.2, Math.max(0.8, typo.scale));
    }
    next.typography = merged;
  }
  if (isRecord(plan.output)) {
    const output = plan.output as Record<string, unknown>;
    const merged = { ...next.output };
    if (output.aspect === "9:16" || output.aspect === "4:5" || output.aspect === "1:1" || output.aspect === "16:9") {
      merged.aspect = output.aspect;
    }
    if (output.resolution === "1080p" || output.resolution === "720p") merged.resolution = output.resolution;
    if (output.fps === 30 || output.fps === 60) merged.fps = output.fps;
    next.output = { ...merged, container: "mp4" };
  }
  if (typeof plan.script === "string") {
    next.script = plan.script.replace(/\r\n?/g, "\n").slice(0, 1200);
  }
  if (isRecord(plan.autoReel)) {
    const autoReel = normalizeAutoReelConfig(plan.autoReel, next.autoReel);
    if (autoReel) next.autoReel = autoReel;
  }

  // If a project only has media and no explicit timeline yet, partial
  // timeline updates (captions, titles, graphics, audio) build on the same
  // effective timeline the renderer would use.
  const existingTimeline = next.timeline ?? getEffectiveTimeline(next) ?? undefined;
  const topLevelTimeline: Record<string, unknown> = {};
  if (Array.isArray(plan.segments)) topLevelTimeline.segments = plan.segments;
  if (Array.isArray(plan.audio)) topLevelTimeline.audio = plan.audio;
  if (Array.isArray(plan.captions)) topLevelTimeline.captions = plan.captions;
  if (Array.isArray(plan.titles)) topLevelTimeline.titles = plan.titles;
  if (Array.isArray(plan.graphics)) topLevelTimeline.graphics = plan.graphics;
  if (typeof plan.soundBed === "boolean") topLevelTimeline.soundBed = plan.soundBed;

  const incoming = isRecord(plan.timeline) ? plan.timeline : undefined;
  const hasTopLevel = Object.keys(topLevelTimeline).length > 0;
  if (incoming || hasTopLevel) {
    const sourceRaw: Record<string, unknown> = {
      ...(existingTimeline ? (existingTimeline as unknown as Record<string, unknown>) : {}),
    };
    // Top-level convenience fields update the existing timeline keys.
    for (const key of ["segments", "audio", "captions", "titles", "graphics", "soundBed"]) {
      if (topLevelTimeline[key] !== undefined) sourceRaw[key] = topLevelTimeline[key];
    }
    // Explicit plan.timeline keys take priority over top-level conveniences.
    if (incoming) {
      for (const [key, value] of Object.entries(incoming)) {
        if (value !== undefined) sourceRaw[key] = value;
      }
    }
    next.timeline = normalizeTimelinePlan(sourceRaw) ?? existingTimeline ?? null;
  }

  return next;
}

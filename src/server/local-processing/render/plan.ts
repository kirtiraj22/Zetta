/**
 * Deterministic render planning shared by the render engine and tests.
 * Computes dimensions, dead-air cut plan, retimed phrases and the content hash
 * used for cache keys.
 */

import { createHash } from "node:crypto";
import type {
  StyleRecipe,
  TimelinePhrase,
  Transcript,
} from "@/features/rendering/contracts";
import {
  getStyleDefaults,
  getStyleManifest,
  isStyleId,
} from "@/features/styles/catalog";
import type {
  FrameRate,
  OutputSettings,
  PaletteSettings,
  PhraseEdit,
  PhraseMode,
  ResolutionId,
  StudioProject,
  StyleId,
  TypographySettings,
} from "@/features/studio/types";
import { getOutputDimensions } from "@/features/studio/constants";
import { resolveStudioPhrases } from "@/features/studio/phrases";
import {
  normalizeAutoReelConfig,
  normalizeMediaAssets,
  normalizeRecipeParams,
  normalizeTimelinePlan,
  PROJECT_ID_PATTERN,
} from "@/features/editing/validation";
import type {
  MediaAsset,
  RecipeParams,
  TimelineGraphic,
  TimelinePlan,
  TimelineTitle,
} from "@/features/editing/contracts";
import {
  DEFAULT_CUT_OPTIONS,
  planCuts,
  retimePhrases,
  type CutPlan,
  type CutPlanOptions,
} from "./cut-plan";
import type { ProbedSource } from "./probe";

export interface RenderSourceInfo {
  fileName: string;
  sizeBytes: number;
  mimeType: string;
}

export interface RenderPlan {
  styleId: StyleId;
  styleName: string;
  recipeVersion: number;
  specHash: string;
  width: number;
  height: number;
  fps: FrameRate;
  sourceDurationMs: number;
  outputDurationMs: number;
  sourcePhrases: TimelinePhrase[];
  phrases: TimelinePhrase[];
  cutPlan: CutPlan;
  palette: PaletteSettings;
  typography: TypographySettings;
  output: OutputSettings;
  project: StudioProject;
  /** Optional timeline cues rendered on top of the recipe overlay. */
  titles: TimelineTitle[];
  graphics: TimelineGraphic[];
  intensity: number;
}

const CUT_STYLE_OVERRIDES: Record<StyleId, Partial<CutPlanOptions>> = {
  billboard: { gapThresholdMs: 460, leadPadMs: 80, tailPadMs: 140 },
  eclipse: { gapThresholdMs: 320, leadPadMs: 70, tailPadMs: 120 },
  layercut: { gapThresholdMs: 500, leadPadMs: 90, tailPadMs: 160 },
  afterglow: { gapThresholdMs: 760, leadPadMs: 120, tailPadMs: 220 },
  gridlock: { gapThresholdMs: 280, leadPadMs: 60, tailPadMs: 100 },
  documentary: { gapThresholdMs: 900, leadPadMs: 150, tailPadMs: 280 },
  newsprint: { gapThresholdMs: 380, leadPadMs: 70, tailPadMs: 120 },
  sketchbook: { gapThresholdMs: 700, leadPadMs: 120, tailPadMs: 200 },
  cinematic: { gapThresholdMs: 1000, leadPadMs: 160, tailPadMs: 300 },
  retro: { gapThresholdMs: 260, leadPadMs: 50, tailPadMs: 90 },
  explainer: { gapThresholdMs: 600, leadPadMs: 100, tailPadMs: 170 },
  minimal: { gapThresholdMs: 850, leadPadMs: 140, tailPadMs: 240 },
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isHex(value: unknown): value is string {
  return typeof value === "string" && /^#[0-9a-fA-F]{6}$/.test(value);
}

function normalizeTranscript(raw: unknown): Transcript | null {
  if (!isRecord(raw) || !Array.isArray(raw.segments)) return null;
  const segments: Transcript["segments"][number][] = [];
  for (const rawSegment of raw.segments.slice(0, 800)) {
    if (!isRecord(rawSegment) || typeof rawSegment.text !== "string") continue;
    const startMs = Number(rawSegment.startMs);
    const endMs = Number(rawSegment.endMs);
    if (!Number.isFinite(startMs) || !Number.isFinite(endMs) || endMs < startMs) continue;
    const words: Transcript["segments"][number]["words"][number][] = [];
    if (Array.isArray(rawSegment.words)) {
      for (const rawWord of rawSegment.words.slice(0, 4000)) {
        if (!isRecord(rawWord) || typeof rawWord.text !== "string") continue;
        const ws = Number(rawWord.startMs);
        const we = Number(rawWord.endMs);
        if (!Number.isFinite(ws) || !Number.isFinite(we)) continue;
        words.push({ text: rawWord.text.slice(0, 80), startMs: Math.max(0, ws), endMs: Math.max(ws, we) });
      }
    }
    segments.push({
      id: typeof rawSegment.id === "string" ? rawSegment.id : `segment-${segments.length + 1}`,
      text: rawSegment.text.slice(0, 500),
      startMs: Math.max(0, startMs),
      endMs: Math.max(startMs, endMs),
      words,
    });
  }
  if (segments.length === 0) return null;
  return {
    language: typeof raw.language === "string" ? raw.language.slice(0, 24) : "en",
    model: typeof raw.model === "string" ? raw.model.slice(0, 80) : "unknown",
    segments,
  };
}

/** Defensive coercion for the project JSON posted to /api/render. */
export function coerceRenderProject(raw: unknown): StudioProject {
  const source = isRecord(raw) ? raw : {};
  const styleId: StyleId = isStyleId(source.styleId) ? source.styleId : "billboard";
  const defaults = getStyleDefaults(styleId);

  const typographyRaw = isRecord(source.typography) ? source.typography : {};
  const fontId =
    typographyRaw.fontId === "anton" ||
    typographyRaw.fontId === "archivo" ||
    typographyRaw.fontId === "serif"
      ? typographyRaw.fontId
      : defaults.typography.fontId;
  const typography: TypographySettings = {
    fontId,
    uppercase:
      typeof typographyRaw.uppercase === "boolean"
        ? typographyRaw.uppercase
        : defaults.typography.uppercase,
    scale:
      typeof typographyRaw.scale === "number" && Number.isFinite(typographyRaw.scale)
        ? Math.min(1.2, Math.max(0.8, typographyRaw.scale))
        : defaults.typography.scale,
  };

  const paletteRaw = isRecord(source.palette) ? source.palette : {};
  const palette: PaletteSettings = {
    presetId: "custom",
    background: isHex(paletteRaw.background) ? paletteRaw.background : defaults.palette.background,
    foreground: isHex(paletteRaw.foreground) ? paletteRaw.foreground : defaults.palette.foreground,
    accent: isHex(paletteRaw.accent) ? paletteRaw.accent : defaults.palette.accent,
  };

  const outputRaw = isRecord(source.output) ? source.output : {};
  const aspect =
    outputRaw.aspect === "9:16" ||
    outputRaw.aspect === "4:5" ||
    outputRaw.aspect === "1:1" ||
    outputRaw.aspect === "16:9"
      ? outputRaw.aspect
      : defaults.output.aspect;
  const resolution: ResolutionId =
    outputRaw.resolution === "1080p" || outputRaw.resolution === "720p"
      ? outputRaw.resolution
      : defaults.output.resolution;
  const fps: FrameRate = outputRaw.fps === 60 ? 60 : 30;
  const output: OutputSettings = { aspect, resolution, fps, container: "mp4" };

  const transcript = normalizeTranscript(source.transcript);
  const phraseEdits: Record<string, PhraseEdit> = {};
  if (isRecord(source.phraseEdits) && transcript) {
    for (const [id, rawEdit] of Object.entries(source.phraseEdits).slice(0, 600)) {
      if (!/^phrase-\d+$/.test(id) || !isRecord(rawEdit)) continue;
      const edit: PhraseEdit = {};
      if (typeof rawEdit.text === "string") edit.text = rawEdit.text.replace(/\s+/g, " ").slice(0, 160);
      if (Array.isArray(rawEdit.emphasis)) {
        edit.emphasis = rawEdit.emphasis
          .filter((item): item is string => typeof item === "string")
          .map((item) => item.trim().slice(0, 48))
          .filter(Boolean)
          .slice(0, 4);
      }
      if (edit.text !== undefined || edit.emphasis !== undefined) phraseEdits[id] = edit;
    }
  }
  const phraseMode: PhraseMode = source.phraseMode === "manual" ? "manual" : "auto";
  const media: MediaAsset[] = normalizeMediaAssets(source.media);
  const timeline = normalizeTimelinePlan(source.timeline);
  const recipeParams = normalizeRecipeParams(source.recipeParams);
  const autoReel = normalizeAutoReelConfig(source.autoReel);
  const id =
    typeof source.id === "string" && PROJECT_ID_PATTERN.test(source.id) ? source.id : undefined;
  const createdAt =
    typeof source.createdAt === "string" && !Number.isNaN(Date.parse(source.createdAt))
      ? source.createdAt
      : undefined;
  const updatedAt =
    typeof source.updatedAt === "string" && !Number.isNaN(Date.parse(source.updatedAt))
      ? source.updatedAt
      : undefined;

  return {
    version: 1,
    ...(id ? { id } : {}),
    name:
      typeof source.name === "string" && source.name.trim()
        ? source.name.trim().slice(0, 64)
        : `${getStyleManifest(styleId).name} cut`,
    styleId,
    typography,
    palette,
    output,
    overlayEnabled: true,
    script: typeof source.script === "string" ? source.script.slice(0, 1200) : "",
    transcript,
    transcriptSource: null,
    phraseEdits,
    phraseMode,
    lastRender: null,
    media,
    ...(timeline ? { timeline } : {}),
    ...(recipeParams ? { recipeParams } : {}),
    ...(autoReel ? { autoReel } : {}),
    ...(createdAt ? { createdAt } : {}),
    ...(updatedAt ? { updatedAt } : {}),
  };
}

export function compileRenderPlan({
  project,
  source,
}: {
  project: StudioProject;
  source: ProbedSource & RenderSourceInfo;
}): RenderPlan {
  const styleId = project.styleId;
  const manifest = getStyleManifest(styleId);
  const dimensions = getOutputDimensions(project.output.aspect, project.output.resolution);
  const fps = project.output.fps;

  const cutOptions: CutPlanOptions = {
    ...DEFAULT_CUT_OPTIONS,
    ...CUT_STYLE_OVERRIDES[styleId],
    maxSegments: 50,
  };
  const shouldAutoCut = project.phraseMode === "auto" && project.transcript !== null;
  const cutPlan = shouldAutoCut
    ? planCuts(project.transcript, source.durationMs, cutOptions)
    : planCuts(null, source.durationMs, cutOptions);

  const resolved = resolveStudioPhrases(project, { durationMs: source.durationMs, hasClip: true });
  const sourcePhrases = resolved.phrases;
  const phrases = retimePhrases(sourcePhrases, cutPlan);
  const outputDurationMs = Math.max(800, cutPlan.outputDurationMs);

  let finalPhrases = phrases;
  if (finalPhrases.length === 0) {
    const startMs = 0;
    const endMs = outputDurationMs;
    finalPhrases = [
      {
        id: "phrase-01",
        startMs,
        endMs,
        word: manifest.name,
        lead: manifest.tagline,
        caption: "",
        words: [{ text: manifest.name, startMs, endMs }],
      },
    ];
  }

  const hashInput = {
    version: 2,
    styleId,
    recipeVersion: manifest.version,
    projectName: project.name,
    typography: project.typography,
    palette: project.palette,
    output: { ...project.output, width: dimensions.width, height: dimensions.height },
    source: {
      fileName: source.fileName,
      sizeBytes: source.sizeBytes,
      durationMs: source.durationMs,
      width: source.width,
      height: source.height,
      fps: source.fps,
    },
    cut: cutPlan.segments,
    phrases: finalPhrases,
    titles: project.timeline?.titles ?? [],
    graphics: project.timeline?.graphics ?? [],
    recipeParams: project.recipeParams ?? null,
  };
  const specHash = createHash("sha256")
    .update(JSON.stringify(hashInput))
    .digest("hex")
    .slice(0, 20);

  return {
    styleId,
    styleName: manifest.name,
    recipeVersion: manifest.version,
    specHash,
    width: dimensions.width,
    height: dimensions.height,
    fps,
    sourceDurationMs: source.durationMs,
    outputDurationMs,
    sourcePhrases,
    phrases: finalPhrases,
    cutPlan,
    palette: project.palette,
    typography: project.typography,
    output: project.output,
    project,
    titles: project.timeline?.titles ?? [],
    graphics: project.timeline?.graphics ?? [],
    intensity: Math.min(1.5, Math.max(0.5, project.recipeParams?.intensity ?? 1)),
  };
}

export type { MediaAsset, RecipeParams, TimelineGraphic, TimelinePlan, TimelineTitle };

export type { StyleRecipe };

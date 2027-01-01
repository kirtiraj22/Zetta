import { BILLBOARD_RECIPE } from "@/features/styles/billboard";
import type {
  AspectRatioId,
  FontId,
  FrameRate,
  ResolutionId,
  StudioProject,
} from "./types";

export const PROJECT_STORAGE_KEY = "zetta.studio.project.v1";

/* ------------------------------------------------------------------ */
/*  Palette presets (re-exported from the style layer)                  */
/* ------------------------------------------------------------------ */

export {
  DEFAULT_PRESET,
  PALETTE_PRESETS,
  findPresetByColors,
  paletteFromPreset,
} from "@/features/styles/palettes";
export type { PalettePreset } from "@/features/styles/palettes";

/* ------------------------------------------------------------------ */
/*  Typefaces available in the Billboard study                         */
/* ------------------------------------------------------------------ */

export interface FontOption {
  id: FontId;
  name: string;
  note: string;
  /** CSS font-family stack used inside the composition. */
  stack: string;
  /** Approximate average glyph advance (em) — used to fit a word to the frame. */
  advance: number;
  /** Tailwind class for the specimen tile. */
  specimenClass: string;
}

export const FONT_OPTIONS: readonly FontOption[] = [
  {
    id: "anton",
    name: "Anton",
    note: "Condensed poster",
    stack: "var(--font-anton), Impact, sans-serif",
    advance: 0.47,
    specimenClass: "font-billboard tracking-[-0.01em]",
  },
  {
    id: "archivo",
    name: "Archivo Black",
    note: "Heavy grotesk",
    stack: "var(--font-archivo-black), Impact, sans-serif",
    advance: 0.68,
    specimenClass: "font-black tracking-[-0.03em]",
  },
  {
    id: "serif",
    name: "Instrument Serif",
    note: "Editorial italic",
    stack: "var(--font-instrument-serif), Georgia, serif",
    advance: 0.43,
    specimenClass: "font-serif italic tracking-[-0.02em]",
  },
] as const;

export function getFontOption(id: FontId): FontOption {
  return FONT_OPTIONS.find((font) => font.id === id) ?? FONT_OPTIONS[0];
}

/* ------------------------------------------------------------------ */
/*  Aspect ratios & output                                             */
/* ------------------------------------------------------------------ */

export interface AspectOption {
  id: AspectRatioId;
  label: string;
  hint: string;
  ratio: number;
  width: number;
  height: number;
}

export const ASPECT_OPTIONS: readonly AspectOption[] = [
  { id: "9:16", label: "9:16", hint: "Reels · Shorts · TikTok", ratio: 9 / 16, width: 9, height: 16 },
  { id: "4:5", label: "4:5", hint: "Feed portrait", ratio: 4 / 5, width: 4, height: 5 },
  { id: "1:1", label: "1:1", hint: "Square", ratio: 1, width: 1, height: 1 },
  { id: "16:9", label: "16:9", hint: "Landscape", ratio: 16 / 9, width: 16, height: 9 },
] as const;

export function getAspectOption(id: AspectRatioId): AspectOption {
  return ASPECT_OPTIONS.find((aspect) => aspect.id === id) ?? ASPECT_OPTIONS[0];
}

export const RESOLUTION_OPTIONS: readonly { id: ResolutionId; label: string; shortEdge: number }[] = [
  { id: "1080p", label: "Full HD · 1080p", shortEdge: 1080 },
  { id: "720p", label: "HD · 720p", shortEdge: 720 },
] as const;

export const FRAME_RATE_OPTIONS: readonly FrameRate[] = [30, 60] as const;

/**
 * Output dimensions for a given aspect and resolution tier.
 * The short edge is 1080 (or 720) and the long edge follows the ratio,
 * rounded to the nearest even number for H.264 compatibility.
 */
export function getOutputDimensions(aspect: AspectRatioId, resolution: ResolutionId) {
  const { width, height } = getAspectOption(aspect);
  const tier = RESOLUTION_OPTIONS.find((option) => option.id === resolution) ?? RESOLUTION_OPTIONS[0];
  const shortEdge = tier.shortEdge;
  const longEdge = Math.round((shortEdge * Math.max(width, height)) / Math.min(width, height) / 2) * 2;
  if (width >= height) return { width: longEdge, height: shortEdge };
  return { width: shortEdge, height: longEdge };
}

/* ------------------------------------------------------------------ */
/*  Study phrases (Billboard style study)                              */
/* ------------------------------------------------------------------ */

export interface StudyPhrase {
  word: string;
  lead: string;
}

export const STUDY_PHRASES: readonly StudyPhrase[] = [
  { word: "Loud", lead: "Say it" },
  { word: "Clear", lead: "Make it" },
  { word: "Yours", lead: "Keep it" },
  { word: "Zetta", lead: "Cut with" },
] as const;

export const PHRASE_DURATION_MS = 2800;

/**
 * Phrase sheet limits are owned by the Billboard recipe and re-exported here
 * for existing Studio imports.
 */
export {
  BILLBOARD_SCRIPT_EXAMPLE,
  MAX_SCRIPT_CHARS,
  MAX_SCRIPT_PHRASES,
} from "@/features/styles/billboard";

/* ------------------------------------------------------------------ */
/*  Defaults                                                           */
/* ------------------------------------------------------------------ */

const recipeDefaults = BILLBOARD_RECIPE.manifest.defaults;

export const DEFAULT_PROJECT: StudioProject = {
  version: 1,
  name: "Untitled short",
  styleId: "billboard",
  typography: { ...recipeDefaults.typography },
  palette: { ...recipeDefaults.palette },
  output: { ...recipeDefaults.output },
  overlayEnabled: false,
  script: "",
  transcript: null,
  transcriptSource: null,
  phraseEdits: {},
  phraseMode: "auto",
  lastRender: null,
  media: [],
  timeline: null,
  recipeParams: { intensity: 1 },
};

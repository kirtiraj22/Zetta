/**
 * Billboard — Zetta's first signature editing style.
 *
 * The phrase planner lives in `planning.ts`; this file owns the Billboard
 * recipe manifest, defaults and phrase plan. Pure, deterministic planning.
 */

import type { StyleRecipe, TimelinePhrase } from "@/features/rendering/contracts";
import type { OutputSettings, PaletteSettings, TypographySettings } from "@/features/studio/types";
import { PALETTE_PRESETS, paletteFromPreset } from "./palettes";
import {
  applyPhraseEdits,
  chooseLeadWord,
  extractCaptionTokens,
  parseScriptLines,
  planScriptPhrases,
  planTranscriptPhrases,
} from "./planning";

export const BILLBOARD_RECIPE_VERSION = 2;

export {
  BILLBOARD_SCRIPT_EXAMPLE,
  MAX_CAPTION_CHARS,
  MAX_EMPHASIS_WORDS,
  MAX_SCRIPT_CHARS,
  MAX_SCRIPT_PHRASES,
  applyPhraseEdits,
  chooseLeadWord,
  extractCaptionTokens,
  parseScriptLines,
  planScriptPhrases,
  planTranscriptPhrases,
} from "./planning";
export type { ParsedScriptLine, PhrasePlanOptions } from "./planning";

export const BILLBOARD_EMPHASIS = PALETTE_PRESETS.find((preset) => preset.id === "ember") ?? PALETTE_PRESETS[0];

export const BILLBOARD_DEFAULTS: {
  typography: TypographySettings;
  palette: PaletteSettings;
  output: OutputSettings;
} = {
  typography: { fontId: "anton", uppercase: true, scale: 1 },
  palette: paletteFromPreset(BILLBOARD_EMPHASIS),
  output: { aspect: "9:16", resolution: "1080p", fps: 30, container: "mp4" },
};

export const BILLBOARD_RECIPE: StyleRecipe = {
  manifest: {
    id: "billboard",
    version: BILLBOARD_RECIPE_VERSION,
    name: "Billboard",
    status: "live",
    tagline: "One giant word. One clean line. The whole frame working.",
    description:
      "Ember-warm studio treatment with stacked condensed display type, an outline echo, a caption plate that lands on every phrase and a slow breathing push. Built for talking heads, podcasts and founder updates.",
    bestFor: ["Talking heads", "Podcasts", "Product updates"],
    highlights: [
      "Display word fitted to the frame with an offset outline echo",
      "Caption plate timed to the phrase clock",
      "Ember studio grade, accent glow and soft vignette",
      "Low sub impacts and a warm bed on every cut",
    ],
    pacingNote: "Phrase-led · 1–3s beats · gentle push",
    defaults: {
      typography: { ...BILLBOARD_DEFAULTS.typography },
      palette: { ...BILLBOARD_DEFAULTS.palette },
      output: { ...BILLBOARD_DEFAULTS.output },
    },
    treatment: {
      wordPlacement: "behind-speaker-center",
      captionPlacement: "lower-edge",
      captionStyle: "lead-line",
      motion: "slow-camera-push",
    },
  },
  buildPhrases({ transcript, source, project }) {
    const base = planTranscriptPhrases(transcript, source.durationMs, {
      maxWordsPerPhrase: 5,
      maxPhraseDurationMs: 3000,
      pauseSplitMs: 700,
    });
    return applyPhraseEdits(base, project.phraseEdits ?? {});
  },
};

export type { TimelinePhrase };

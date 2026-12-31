/**
 * Zetta editing-style catalog.
 *
 * Every style is a real, versioned recipe. The browser preview, phrase
 * planner, render engine, Studio style picker and marketing gallery all read
 * from this single catalog so a style is defined once.
 */

import type {
  StylePlanInput,
  StyleRecipe,
  TimelinePhrase,
} from "@/features/rendering/contracts";
import type {
  OutputSettings,
  PaletteSettings,
  StyleId,
  TypographySettings,
} from "@/features/studio/types";
import { BILLBOARD_RECIPE } from "./billboard";
import { paletteFromPreset, getPalettePreset } from "./palettes";
import { applyPhraseEdits, planTranscriptPhrases } from "./planning";

export const STYLE_IDS: readonly StyleId[] = [
  "billboard",
  "eclipse",
  "layercut",
  "afterglow",
  "gridlock",
] as const;

export const STYLE_ORDER: Record<StyleId, number> = {
  billboard: 1,
  eclipse: 2,
  layercut: 3,
  afterglow: 4,
  gridlock: 5,
};

interface RecipeConfig {
  id: Exclude<StyleId, "billboard">;
  name: string;
  version: number;
  tagline: string;
  description: string;
  bestFor: readonly string[];
  highlights: readonly string[];
  pacingNote: string;
  fontId: TypographySettings["fontId"];
  uppercase: boolean;
  presetId: Exclude<PaletteSettings["presetId"], "custom">;
  plan: { maxWordsPerPhrase: number; maxPhraseDurationMs: number; pauseSplitMs: number };
  treatment: NonNullable<StyleRecipe["manifest"]["treatment"]>;
}

const OUTPUT_DEFAULT: OutputSettings = {
  aspect: "9:16",
  resolution: "720p",
  fps: 30,
  container: "mp4",
};

function buildRecipe(config: RecipeConfig): StyleRecipe {
  const defaults: StyleRecipe["manifest"]["defaults"] = {
    typography: { fontId: config.fontId, uppercase: config.uppercase, scale: 1 },
    palette: paletteFromPreset(getPalettePreset(config.presetId)),
    output: { ...OUTPUT_DEFAULT },
  };

  return {
    manifest: {
      id: config.id,
      version: config.version,
      name: config.name,
      status: "live",
      tagline: config.tagline,
      description: config.description,
      bestFor: config.bestFor,
      highlights: config.highlights,
      pacingNote: config.pacingNote,
      defaults,
      treatment: config.treatment,
    },
    buildPhrases(input: StylePlanInput): readonly TimelinePhrase[] {
      const base = planTranscriptPhrases(input.transcript, input.source.durationMs, config.plan);
      return applyPhraseEdits(base, input.project.phraseEdits ?? {});
    },
  };
}

const ECLIPSE_RECIPE = buildRecipe({
  id: "eclipse",
  name: "Eclipse",
  version: 2,
  tagline: "Cobalt words slam in. The frame never sits still.",
  description:
    "A midnight-cobalt studio with giant solid words, a serif accent block, word-by-word caption pops and a drifting marquee. High contrast and high energy, built for strong opinions and punchy hooks.",
  bestFor: ["Strong hooks", "Opinion takes", "Finance & tech"],
  highlights: [
    "Huge cobalt display type with slam-in and marquee drift",
    "Word-by-word caption pops with a serif accent block",
    "Midnight grade, cobalt accent and camera sway",
    "Deep sub hits and tightly timed ticks",
  ],
  pacingNote: "Fast · 1–2.4s phrases · punch-in motion",
  fontId: "archivo",
  uppercase: true,
  presetId: "cobalt",
  plan: { maxWordsPerPhrase: 4, maxPhraseDurationMs: 2400, pauseSplitMs: 550 },
  treatment: {
    wordPlacement: "behind-speaker-center",
    captionPlacement: "lower-edge",
    captionStyle: "word-pop",
    motion: "marquee-drift",
  },
});

const LAYERCUT_RECIPE = buildRecipe({
  id: "layercut",
  name: "Layercut",
  version: 2,
  tagline: "A motion-graphics system built around what you say.",
  description:
    "Editorial info-graphics over your footage: a lime index rail, stacked glass cards, ticking checklist rows, a chapter meter and an italic serif pull word. Designed for explainers, reviews and builds with real substance.",
  bestFor: ["Explainers", "Reviews", "Build logs"],
  highlights: [
    "Layered glass cards and a ticking checklist built from your phrases",
    "Serif italic pull-word beside a clean sans caption",
    "Lime index rail, chapter dots and editorial grid",
    "Soft UI clicks, risers and a confident pulse bed",
  ],
  pacingNote: "Measured · 1.5–2.8s phrases · layered cards",
  fontId: "archivo",
  uppercase: false,
  presetId: "lime",
  plan: { maxWordsPerPhrase: 5, maxPhraseDurationMs: 2800, pauseSplitMs: 600 },
  treatment: {
    wordPlacement: "behind-speaker-center",
    captionPlacement: "lower-edge",
    captionStyle: "layer-cards",
    motion: "card-stack",
  },
});

const AFTERGLOW_RECIPE = buildRecipe({
  id: "afterglow",
  name: "Afterglow",
  version: 2,
  tagline: "Warm film light. Quiet confidence. Every word lands.",
  description:
    "Deep amber blacks, warm film grain and large editorial serif type. Phrases breathe as full-frame pull-quote scenes between live shots, captions sit low and calm, and the camera drifts like a slow push on film. Made for stories and personal essays.",
  bestFor: ["Personal stories", "Essays", "Coaching & lifestyle"],
  highlights: [
    "Full-frame serif pull-quote scenes between live phrases",
    "Warm dusk grade, film grain, soft vignette and letterbox bars",
    "Calm lower captions with an amber italic accent word",
    "Rising pads, warm textures and gentle impacts",
  ],
  pacingNote: "Slow · 2–3.8s phrases · quote scenes",
  fontId: "serif",
  uppercase: false,
  presetId: "dusk",
  plan: { maxWordsPerPhrase: 6, maxPhraseDurationMs: 3800, pauseSplitMs: 900 },
  treatment: {
    wordPlacement: "full-frame-quote",
    captionPlacement: "lower-edge",
    captionStyle: "calm-serif",
    motion: "slow-drift",
  },
});

const GRIDLOCK_RECIPE = buildRecipe({
  id: "gridlock",
  name: "Gridlock",
  version: 2,
  tagline: "Hard grid. Hard cuts. Nothing decorative.",
  description:
    "A bone-paper brutalist system: strict columns, black index bars, numbered cells, monospace metadata and condensed display type that snaps into place. Built for sharp arguments, listicles and no-nonsense tutorials.",
  bestFor: ["Listicles", "Hot takes", "Tutorials"],
  highlights: [
    "Strict editorial grid with numbered cells and progress meter",
    "Condensed display type snapping on every phrase",
    "Bone-paper grade with ink rules and high-contrast plates",
    "Dry mechanical clicks, tight hits and no music wash",
  ],
  pacingNote: "Tight · 1–1.8s phrases · hard grid cuts",
  fontId: "anton",
  uppercase: true,
  presetId: "bone",
  plan: { maxWordsPerPhrase: 3, maxPhraseDurationMs: 1800, pauseSplitMs: 450 },
  treatment: {
    wordPlacement: "behind-speaker-center",
    captionPlacement: "lower-edge",
    captionStyle: "grid-cell",
    motion: "hard-snap",
  },
});

export const STYLE_RECIPES: Record<StyleId, StyleRecipe> = {
  billboard: BILLBOARD_RECIPE,
  eclipse: ECLIPSE_RECIPE,
  layercut: LAYERCUT_RECIPE,
  afterglow: AFTERGLOW_RECIPE,
  gridlock: GRIDLOCK_RECIPE,
};

export function isStyleId(value: unknown): value is StyleId {
  return typeof value === "string" && (STYLE_IDS as readonly string[]).includes(value);
}

export function getStyleRecipe(id: StyleId): StyleRecipe {
  return STYLE_RECIPES[id] ?? BILLBOARD_RECIPE;
}

export function getStyleManifest(id: StyleId) {
  return getStyleRecipe(id).manifest;
}

export const STYLE_CATALOG = STYLE_IDS.map((id) => ({
  ...getStyleRecipe(id).manifest,
  order: STYLE_ORDER[id],
})).sort((a, b) => a.order - b.order);

export function getStyleDefaults(id: StyleId): StyleRecipe["manifest"]["defaults"] {
  const defaults = getStyleRecipe(id).manifest.defaults;
  return {
    typography: { ...defaults.typography },
    palette: { ...defaults.palette },
    output: { ...defaults.output },
  };
}

/** Plan phrases for a style without needing a full render request. */
export function planStylePhrases(
  styleId: StyleId,
  transcript: StylePlanInput["transcript"],
  durationMs: number,
  project: StylePlanInput["project"],
): TimelinePhrase[] {
  const recipe = getStyleRecipe(styleId);
  const output: StylePlanInput["output"] = {
    ...project.output,
    width: 1080,
    height: 1920,
    videoCodec: "h264",
    audioCodec: "aac",
  };
  return [
    ...recipe.buildPhrases({
      source: {
        kind: "local-file",
        fileName: "source",
        sizeBytes: 0,
        mimeType: "video/mp4",
        durationMs,
        width: output.width,
        height: output.height,
      },
      transcript,
      project,
      output,
    }),
  ];
}

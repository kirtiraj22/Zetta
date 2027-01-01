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
  "documentary",
  "newsprint",
  "sketchbook",
  "cinematic",
  "retro",
  "explainer",
  "minimal",
] as const;

export const STYLE_ORDER: Record<StyleId, number> = {
  billboard: 1,
  eclipse: 2,
  layercut: 3,
  afterglow: 4,
  gridlock: 5,
  documentary: 6,
  newsprint: 7,
  sketchbook: 8,
  cinematic: 9,
  retro: 10,
  explainer: 11,
  minimal: 12,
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

const DOCUMENTARY_RECIPE = buildRecipe({
  id: "documentary",
  name: "Documentary",
  version: 1,
  tagline: "Archive grain, measured pacing and a lower-third that earns trust.",
  description:
    "A cinematic documentary language built for stories, interviews and investigations. Deep archival blacks, desaturated film grade, slow crossfade pushes, letterbox framing, serif caption cards, chapter stamps and an understated score that leaves room for the voice.",
  bestFor: ["Interview essays", "Investigations", "Mini-documentaries"],
  highlights: [
    "Letterbox framing with archival chapter stamps and timecode",
    "Serif evidence captions with source-style lower thirds",
    "Desaturated film grade, grain and slow crossfade push",
    "Low drone score, restrained hits and room for speech",
  ],
  pacingNote: "Measured · 2.4–4.2s phrases · archival crossfades",
  fontId: "serif",
  uppercase: false,
  presetId: "archival",
  plan: { maxWordsPerPhrase: 8, maxPhraseDurationMs: 4200, pauseSplitMs: 950 },
  treatment: {
    wordPlacement: "letterbox-center",
    captionPlacement: "lower-edge",
    captionStyle: "documentary-serif",
    motion: "crossfade-push",
  },
});

const NEWSPRINT_RECIPE = buildRecipe({
  id: "newsprint",
  name: "Newsprint",
  version: 1,
  tagline: "Front-page typography. Red ink. No wasted column.",
  description:
    "A newspaper press treatment with paper-warm plates, hard black column rules, condensed headlines, red edition stamps, ticker captions and split editorial panels. Built for commentary, news recaps and argument-driven shorts.",
  bestFor: ["News recaps", "Commentary", "Hot takes"],
  highlights: [
    "Masthead, edition stamp and column-rule newspaper grid",
    "Condensed headlines with red ink emphasis and ticker captions",
    "High-contrast print grade with paper-warm overlays",
    "Mechanical press hits, type ticks and tight hard cuts",
  ],
  pacingNote: "Crisp · 1.4–3s phrases · hard column cuts",
  fontId: "anton",
  uppercase: true,
  presetId: "newsprint",
  plan: { maxWordsPerPhrase: 6, maxPhraseDurationMs: 3000, pauseSplitMs: 650 },
  treatment: {
    wordPlacement: "lower-third",
    captionPlacement: "lower-edge",
    captionStyle: "news-ticker",
    motion: "hard-cut",
  },
});

const SKETCHBOOK_RECIPE = buildRecipe({
  id: "sketchbook",
  name: "Sketchbook",
  version: 1,
  tagline: "Ideas drawn out loud on warm paper.",
  description:
    "A hand-drawn notebook system: warm paper wash, pencil grid, tilted note cards, marker underlines, circled callouts and margin annotations. Motion drifts like a page being sketched, with soft pencil taps and a light acoustic pluck bed.",
  bestFor: ["Tutorials", "Creative breakdowns", "Personal essays"],
  highlights: [
    "Paper grid, tilted sketch cards and hand-drawn underline marks",
    "Marker-highlighted notes with marginal chapter numbers",
    "Warm paper grade with subtle pencil grain",
    "Soft pencil taps, plucked notes and light page swells",
  ],
  pacingNote: "Thoughtful · 1.8–3.4s phrases · hand-drawn drift",
  fontId: "archivo",
  uppercase: false,
  presetId: "pencil",
  plan: { maxWordsPerPhrase: 6, maxPhraseDurationMs: 3400, pauseSplitMs: 800 },
  treatment: {
    wordPlacement: "graphic-callout",
    captionPlacement: "lower-edge",
    captionStyle: "sketch-note",
    motion: "hand-drawn-drift",
  },
});

const CINEMATIC_RECIPE = buildRecipe({
  id: "cinematic",
  name: "Cinematic",
  version: 1,
  tagline: "Scope frame. Teal shadows. One decisive push.",
  description:
    "A trailer-grade widescreen treatment with 2.39:1 letterbox bars, teal-and-amber film grade, anamorphic flare bands, wide-tracked title typography, slow push-ins and sparse low braams. Designed for travel reels, trailers and brand films.",
  bestFor: ["Travel reels", "Trailers", "Brand films"],
  highlights: [
    "2.39:1 scope bars with widescreen title typography",
    "Teal shadow grade with amber highlights and anamorphic flare",
    "Slow cinematic push with title-card punctuation",
    "Sparse low braams, sub drops and wide stereo ambience",
  ],
  pacingNote: "Epic · 2.4–4.5s phrases · anamorphic push",
  fontId: "anton",
  uppercase: true,
  presetId: "teal",
  plan: { maxWordsPerPhrase: 7, maxPhraseDurationMs: 4500, pauseSplitMs: 1100 },
  treatment: {
    wordPlacement: "letterbox-center",
    captionPlacement: "lower-edge",
    captionStyle: "cinema-subtitle",
    motion: "anamorphic-push",
  },
});

const RETRO_RECIPE = buildRecipe({
  id: "retro",
  name: "Retro",
  version: 1,
  tagline: "Late-night broadcast energy with the tracking turned up.",
  description:
    "A VHS and 90s broadcast system: magenta and cyan neon, scanline rails, chunky channel bugs, chroma-offset display words, timestamp tags and glitch-style ticks. High-energy cuts with a synth arpeggio and tape hiss.",
  bestFor: ["Music edits", "Retro recaps", "Gen-Z social"],
  highlights: [
    "Chroma-offset title words with channel bug and timecode",
    "Scanline VHS overlays with timestamp caption tags",
    "High-energy magenta/cyan grade with tracking noise",
    "Synthwave arpeggio, tape hiss and gated drum hits",
  ],
  pacingNote: "Fast · 1.2–2s phrases · scanline drift",
  fontId: "anton",
  uppercase: true,
  presetId: "vhs",
  plan: { maxWordsPerPhrase: 4, maxPhraseDurationMs: 2000, pauseSplitMs: 400 },
  treatment: {
    wordPlacement: "corner-index",
    captionPlacement: "lower-edge",
    captionStyle: "vhs-tag",
    motion: "scan-drift",
  },
});

const EXPLAINER_RECIPE = buildRecipe({
  id: "explainer",
  name: "Explainer",
  version: 1,
  tagline: "Turn a script into a clear, animated walkthrough.",
  description:
    "A bright blueprint explainer system with numbered steps, diagram nodes, connector lines, highlighted key terms, checklist cards and clean step captions. Uses a friendly, structured grade and a light UI-tick pulse bed.",
  bestFor: ["How-tos", "Product demos", "Script explainers"],
  highlights: [
    "Numbered step rail and animated diagram-node cards",
    "Cobalt key terms with clean checklist callouts",
    "Bright blueprint grade with crisp UI motion",
    "Soft ticks, marimba plucks and an optimistic pulse bed",
  ],
  pacingNote: "Structured · 1.8–3.2s phrases · diagram build",
  fontId: "archivo",
  uppercase: false,
  presetId: "sky",
  plan: { maxWordsPerPhrase: 6, maxPhraseDurationMs: 3200, pauseSplitMs: 700 },
  treatment: {
    wordPlacement: "graphic-callout",
    captionPlacement: "lower-edge",
    captionStyle: "explainer-step",
    motion: "diagram-build",
  },
});

const MINIMAL_RECIPE = buildRecipe({
  id: "minimal",
  name: "Minimal",
  version: 1,
  tagline: "Whitespace, one quiet line, nothing extra.",
  description:
    "A restrained Swiss-style system: generous margins, hairline rules, small caps metadata, one calm sentence per phrase and a single sage accent. The camera barely moves, the grade stays natural and the sound is soft felt ticks and air.",
  bestFor: ["Founder notes", "Calm essays", "Luxury & wellness"],
  highlights: [
    "Generous whitespace with hairline rules and small metadata",
    "One restrained sentence per phrase with a sage accent line",
    "Natural low-contrast grade with very slow drift",
    "Felt ticks, soft sine tones and quiet airy ambience",
  ],
  pacingNote: "Calm · 2–2.8s phrases · quiet fade",
  fontId: "archivo",
  uppercase: false,
  presetId: "sage",
  plan: { maxWordsPerPhrase: 4, maxPhraseDurationMs: 2800, pauseSplitMs: 850 },
  treatment: {
    wordPlacement: "centered-minimal",
    captionPlacement: "lower-edge",
    captionStyle: "minimal-line",
    motion: "quiet-fade",
  },
});

export const STYLE_RECIPES: Record<StyleId, StyleRecipe> = {
  billboard: BILLBOARD_RECIPE,
  eclipse: ECLIPSE_RECIPE,
  layercut: LAYERCUT_RECIPE,
  afterglow: AFTERGLOW_RECIPE,
  gridlock: GRIDLOCK_RECIPE,
  documentary: DOCUMENTARY_RECIPE,
  newsprint: NEWSPRINT_RECIPE,
  sketchbook: SKETCHBOOK_RECIPE,
  cinematic: CINEMATIC_RECIPE,
  retro: RETRO_RECIPE,
  explainer: EXPLAINER_RECIPE,
  minimal: MINIMAL_RECIPE,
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

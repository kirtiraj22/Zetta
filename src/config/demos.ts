import { getStyleManifest, STYLE_IDS } from "@/features/styles/catalog";
import type { StyleId } from "@/features/studio/types";

/** The five original recipes that have a real, committed 8-second demo MP4. */
export const DEMO_STYLE_IDS = [
  "billboard",
  "eclipse",
  "layercut",
  "afterglow",
  "gridlock",
] as const satisfies readonly StyleId[];

export const LIVE_RECIPE_COUNT = STYLE_IDS.length;
export const DEMO_COUNT = DEMO_STYLE_IDS.length;

export interface StyleDemo {
  styleId: StyleId;
  name: string;
  tagline: string;
  description: string;
  bestFor: readonly string[];
  highlights: readonly string[];
  pacingNote: string;
  /** Public path to the real MP4 rendered by the local FFmpeg engine. */
  videoUrl: string;
  /** Public path to a frame captured from that MP4. */
  posterUrl: string;
  /** Script lines used for the demo's manual phrase sheet. */
  script: readonly string[];
  /** Stock footage source used as raw input to the renderer. */
  footage: {
    label: string;
    url: string;
  };
  /** Exact output measured from the rendered file. */
  output: {
    width: number;
    height: number;
    fps: number;
    durationMs: number;
    sizeBytes: number;
  };
}

/**
 * Real output rendered by `src/server/local-processing/render/engine.ts`
 * from trimmed Pexels stock clips (silent) with scripted manual copy and
 * procedural sound. These are demos, not simulated previews.
 *
 * Only styles with an actual file in `public/demos/` belong here. The other
 * live recipes are listed on the styles page without pretending a missing
 * video exists.
 */
export const STYLE_DEMOS: readonly StyleDemo[] = DEMO_STYLE_IDS.map((id) => {
  const manifest = getStyleManifest(id);
  const base = {
    styleId: id,
    name: manifest.name,
    tagline: manifest.tagline,
    description: manifest.description,
    bestFor: manifest.bestFor,
    highlights: manifest.highlights,
    pacingNote: manifest.pacingNote,
    videoUrl: `/demos/${id}.mp4`,
    posterUrl: `/demos/${id}.jpg`,
  };

  switch (id) {
    case "eclipse":
      return {
        ...base,
        script: [
          "Strong opinions need *strong* type",
          "Hit them in the first second",
          "Keep the frame moving",
          "Say what you actually mean",
        ],
        footage: { label: "Pexels #8135220", url: "https://www.pexels.com/video/8135220/" },
        output: { width: 720, height: 1280, fps: 30, durationMs: 8000, sizeBytes: 2605129 },
      };
    case "layercut":
      return {
        ...base,
        script: [
          "Three steps to a cleaner cut",
          "*Trim* the silence first",
          "Add one visual system",
          "Render it on your machine",
        ],
        footage: { label: "Pexels #7586502", url: "https://www.pexels.com/video/7586502/" },
        output: { width: 720, height: 1280, fps: 30, durationMs: 8000, sizeBytes: 2108483 },
      };
    case "afterglow":
      return {
        ...base,
        script: [
          "I used to whisper my *ideas*",
          "Then I started telling stories",
          "One honest line at a time",
          "Warm, slow, and unmistakably mine",
        ],
        footage: { label: "Pexels #8135220", url: "https://www.pexels.com/video/8135220/" },
        output: { width: 720, height: 1280, fps: 30, durationMs: 8000, sizeBytes: 6400111 },
      };
    case "gridlock":
      return {
        ...base,
        script: [
          "Stop overthinking the edit",
          "*Cut* every dead word",
          "Pick one hard system",
          "Ship the short today",
        ],
        footage: { label: "Pexels #8136210", url: "https://www.pexels.com/video/8136210/" },
        output: { width: 720, height: 1280, fps: 30, durationMs: 8000, sizeBytes: 1633821 },
      };
    case "billboard":
      return {
        ...base,
        script: [
          "Make every *word* feel louder",
          "One idea fills the frame",
          "No timeline wrestling",
          "Built locally with Zetta",
        ],
        footage: { label: "Pexels #8136210", url: "https://www.pexels.com/video/8136210/" },
        output: { width: 720, height: 1280, fps: 30, durationMs: 8000, sizeBytes: 1847246 },
      };
  }
});

export function getStyleDemo(id: StyleId): StyleDemo {
  return STYLE_DEMOS.find((demo) => demo.styleId === id) ?? STYLE_DEMOS[0];
}

export function hasStyleDemo(id: StyleId): boolean {
  return STYLE_DEMOS.some((demo) => demo.styleId === id);
}

export const DEMO_DISCLOSURE =
  "Five real 8-second MP4s rendered locally by the Zetta FFmpeg engine from silent Pexels stock footage with scripted demo copy and procedural sound. All 12 recipes are live in Studio; the other seven do not ship a pre-rendered demo clip here — open them in Studio to render your own.";

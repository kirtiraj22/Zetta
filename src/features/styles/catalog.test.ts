import { describe, expect, it } from "vitest";
import type { Transcript } from "@/features/rendering/contracts";
import {
  STYLE_CATALOG,
  STYLE_IDS,
  getStyleDefaults,
  getStyleManifest,
  getStyleRecipe,
  isStyleId,
  planStylePhrases,
} from "./catalog";

const TRANSCRIPT: Transcript = {
  language: "en",
  model: "tiny.en",
  segments: [
    {
      id: "segment-1",
      text: "Strong opinions need strong type and a clear point of view.",
      startMs: 0,
      endMs: 6200,
      words: [
        ["Strong", 0, 500],
        ["opinions", 500, 1100],
        ["need", 1100, 1500],
        ["strong", 1500, 2000],
        ["type", 2000, 2400],
        ["and", 2700, 3000],
        ["a", 3000, 3200],
        ["clear", 3200, 3700],
        ["point", 3700, 4100],
        ["of", 4100, 4300],
        ["view.", 4300, 4700],
      ].map(([text, startMs, endMs]) => ({
        text: text as string,
        startMs: startMs as number,
        endMs: endMs as number,
      })),
    },
  ],
};

describe("style catalog", () => {
  it("registers twelve ordered live styles", () => {
    expect(STYLE_IDS).toEqual([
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
    ]);
    expect(STYLE_CATALOG.map((style) => style.name)).toEqual([
      "Billboard",
      "Eclipse",
      "Layercut",
      "Afterglow",
      "Gridlock",
      "Documentary",
      "Newsprint",
      "Sketchbook",
      "Cinematic",
      "Retro",
      "Explainer",
      "Minimal",
    ]);
    for (const style of STYLE_CATALOG) {
      expect(style.status).toBe("live");
      expect(style.version).toBeGreaterThanOrEqual(1);
      expect(style.bestFor.length).toBeGreaterThanOrEqual(3);
      expect(style.highlights.length).toBeGreaterThanOrEqual(4);
      expect(style.defaults.output.resolution).toBe("720p");
      expect(style.defaults.output.aspect).toBe("9:16");
      expect(style.treatment?.captionStyle).toBeTruthy();
    }
  });

  it("gives each style a distinct recipe direction", () => {
    const palettes = STYLE_IDS.map((id) => getStyleDefaults(id).palette);
    expect(new Set(palettes.map((palette) => palette.background)).size).toBe(12);
    expect(new Set(palettes.map((palette) => palette.accent)).size).toBe(12);
    const captions = STYLE_IDS.map((id) => getStyleManifest(id).treatment?.captionStyle);
    expect(new Set(captions).size).toBe(12);
    const motions = STYLE_IDS.map((id) => getStyleManifest(id).treatment?.motion);
    expect(new Set(motions).size).toBe(12);
  });

  it("returns defensive default copies and validates ids", () => {
    const defaults = getStyleDefaults("eclipse");
    defaults.palette.accent = "#000000";
    expect(getStyleDefaults("eclipse").palette.accent).not.toBe("#000000");
    expect(isStyleId("eclipse")).toBe(true);
    expect(isStyleId("unknown")).toBe(false);
    expect(isStyleId(null)).toBe(false);
    expect(getStyleRecipe("billboard").manifest.id).toBe("billboard");
  });

  it("plans phrases through every style recipe with style-specific pacing caps", () => {
    for (const id of STYLE_IDS) {
      const defaults = getStyleDefaults(id);
      const phrases = planStylePhrases(
        id,
        TRANSCRIPT,
        6200,
        {
          version: 1,
          name: "Planner test",
          styleId: id,
          typography: defaults.typography,
          palette: defaults.palette,
          output: defaults.output,
          overlayEnabled: true,
          script: "",
          phraseMode: "auto",
          phraseEdits: {},
          transcript: TRANSCRIPT,
          transcriptSource: null,
          lastRender: null,
        },
      );
      expect(phrases.length).toBeGreaterThan(1);
      expect(phrases.every((phrase) => phrase.word.length > 0)).toBe(true);
      expect(phrases.every((phrase) => phrase.endMs > phrase.startMs)).toBe(true);
    }

    const gridlock = planStylePhrases("gridlock", TRANSCRIPT, 6200, {
      version: 1,
      name: "Gridlock test",
      styleId: "gridlock",
      typography: getStyleDefaults("gridlock").typography,
      palette: getStyleDefaults("gridlock").palette,
      output: getStyleDefaults("gridlock").output,
      overlayEnabled: true,
      script: "",
      phraseMode: "auto",
      phraseEdits: {},
      transcript: TRANSCRIPT,
      transcriptSource: null,
      lastRender: null,
    });
    expect(Math.max(...gridlock.map((phrase) => phrase.caption.split(/\s+/).length))).toBeLessThanOrEqual(3);
  });
});

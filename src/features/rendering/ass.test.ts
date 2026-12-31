import { describe, expect, it } from "vitest";
import type { TimelinePhrase } from "@/features/rendering/contracts";
import { STYLE_IDS, getStyleDefaults } from "@/features/styles/catalog";
import { buildAssOverlay } from "./ass";

const PHRASES: TimelinePhrase[] = [
  {
    id: "phrase-01",
    startMs: 0,
    endMs: 2600,
    word: "louder",
    lead: "Make every word",
    caption: "Make every word feel louder",
    emphasis: ["word"],
    words: [
      { text: "Make", startMs: 0, endMs: 400 },
      { text: "every", startMs: 400, endMs: 800 },
      { text: "word", startMs: 800, endMs: 1300 },
      { text: "feel", startMs: 1300, endMs: 1700 },
      { text: "louder", startMs: 1700, endMs: 2400 },
    ],
  },
  {
    id: "phrase-02",
    startMs: 2600,
    endMs: 5200,
    word: "Zetta",
    lead: "Cut with",
    caption: "Cut with Zetta",
    words: [
      { text: "Cut", startMs: 2600, endMs: 3100 },
      { text: "with", startMs: 3100, endMs: 3500 },
      { text: "Zetta", startMs: 3500, endMs: 4600 },
    ],
  },
];

function buildFor(styleId: (typeof STYLE_IDS)[number]) {
  const defaults = getStyleDefaults(styleId);
  return buildAssOverlay({
    styleId,
    styleName: styleId,
    width: 720,
    height: 1280,
    durationMs: 5200,
    phrases: PHRASES,
    palette: defaults.palette,
    typography: defaults.typography,
    projectName: "Test cut",
  });
}

describe("ASS overlay builder", () => {
  it("produces a valid, deterministic overlay for every style without vector drawings", () => {
    const outputs = new Map<string, string>();
    for (const styleId of STYLE_IDS) {
      const first = buildFor(styleId);
      const second = buildFor(styleId);
      expect(first).toBe(second);
      expect(first).toContain("[Script Info]");
      expect(first).toContain("PlayResX: 720");
      expect(first).toContain("PlayResY: 1280");
      expect(first).toContain("Dialogue:");
      expect(first).not.toMatch(/\\p[1-9]/);
      expect(first).toContain("█");
      expect(first.length).toBeGreaterThan(1000);
      expect(first).not.toContain("undefined");
      expect(first).not.toContain("NaN");
      outputs.set(styleId, first);
    }
    expect(new Set(outputs.values()).size).toBe(STYLE_IDS.length);
  });

  it("renders bigger canvases proportionally and dedupes identical dialogue lines", () => {
    const defaults = getStyleDefaults("billboard");
    const small = buildAssOverlay({
      styleId: "billboard",
      styleName: "Billboard",
      width: 720,
      height: 1280,
      durationMs: 5200,
      phrases: PHRASES,
      palette: defaults.palette,
      typography: defaults.typography,
      projectName: "Scale test",
    });
    const large = buildAssOverlay({
      styleId: "billboard",
      styleName: "Billboard",
      width: 1080,
      height: 1920,
      durationMs: 5200,
      phrases: PHRASES,
      palette: defaults.palette,
      typography: defaults.typography,
      projectName: "Scale test",
    });
    expect(small).not.toBe(large);
    expect(large).toContain("PlayResX: 1080");

    const dialogueLines = small.split("\n").filter((line) => line.startsWith("Dialogue:"));
    expect(new Set(dialogueLines).size).toBe(dialogueLines.length);
  });
});

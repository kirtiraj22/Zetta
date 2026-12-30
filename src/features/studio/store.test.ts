import { describe, expect, it } from "vitest";
import { DEFAULT_PROJECT, MAX_SCRIPT_CHARS } from "./constants";
import { normalizeProject, normalizeScript } from "./store";

describe("normalizeScript", () => {
  it("normalises CRLF/CR newlines and caps length", () => {
    expect(normalizeScript("one\r\ntwo\rthree")).toBe("one\ntwo\nthree");
    expect(normalizeScript("x".repeat(MAX_SCRIPT_CHARS + 50))).toHaveLength(MAX_SCRIPT_CHARS);
  });
});

describe("normalizeProject", () => {
  it("returns defaults for non-record input", () => {
    expect(normalizeProject(null)).toEqual(DEFAULT_PROJECT);
    expect(normalizeProject([])).toEqual(DEFAULT_PROJECT);
    expect(normalizeProject("draft")).toEqual(DEFAULT_PROJECT);
  });

  it("fills the phrase sheet with an empty string for older drafts", () => {
    const project = normalizeProject({
      version: 1,
      name: "Old draft",
      typography: { fontId: "anton", uppercase: true, scale: 1 },
      palette: { background: "#1a100d", foreground: "#f7f0e4", accent: "#ff5a2a" },
      output: { aspect: "9:16", resolution: "1080p", fps: 30 },
    });

    expect(project.script).toBe("");
    expect(project.overlayEnabled).toBe(false);
    expect(project.name).toBe("Old draft");
  });

  it("keeps a valid phrase sheet and normalises newlines", () => {
    const project = normalizeProject({
      ...DEFAULT_PROJECT,
      script: "Make every *word* count\r\nCut with Zetta",
    });
    expect(project.script).toBe("Make every *word* count\nCut with Zetta");
  });

  it("rejects wrong-typed fields and falls back to safe values", () => {
    const project = normalizeProject({
      version: 9,
      name: "   ",
      styleId: "layercut",
      typography: { fontId: "comic", uppercase: "yes", scale: 99 },
      palette: { background: "red", foreground: "#ffffff", accent: "#000000" },
      output: { aspect: "21:9", resolution: "4k", fps: 240, container: "mov" },
      overlayEnabled: "on",
      script: 42,
    });

    expect(project).toEqual({
      ...DEFAULT_PROJECT,
      typography: {
        fontId: DEFAULT_PROJECT.typography.fontId,
        uppercase: DEFAULT_PROJECT.typography.uppercase,
        scale: 1.2,
      },
      palette: {
        background: DEFAULT_PROJECT.palette.background,
        foreground: "#ffffff",
        accent: "#000000",
        presetId: "custom",
      },
    });
  });

  it("caps name and phrase sheet lengths and clamps type scale", () => {
    const project = normalizeProject({
      ...DEFAULT_PROJECT,
      name: "N".repeat(200),
      typography: { fontId: "archivo", uppercase: false, scale: 0.2 },
      script: "S".repeat(MAX_SCRIPT_CHARS + 100),
    });

    expect(project.name).toHaveLength(64);
    expect(project.typography).toEqual({ fontId: "archivo", uppercase: false, scale: 0.8 });
    expect(project.script).toHaveLength(MAX_SCRIPT_CHARS);
  });

  it("derives a matching palette preset id", () => {
    const project = normalizeProject({
      ...DEFAULT_PROJECT,
      palette: { background: "#0c1633", foreground: "#f3f0e5", accent: "#7aa2ff" },
    });
    expect(project.palette.presetId).toBe("cobalt");
  });
});

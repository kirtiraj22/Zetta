import { describe, expect, it } from "vitest";
import { DEFAULT_PROJECT, MAX_SCRIPT_CHARS } from "./constants";
import { getStyleDefaults } from "@/features/styles/catalog";
import {
  applyStyleSelection,
  normalizeProject,
  normalizeRenderRecord,
  normalizeScript,
} from "./store";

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

    const layercut = getStyleDefaults("layercut");
    expect(project).toEqual({
      ...DEFAULT_PROJECT,
      styleId: "layercut",
      typography: {
        fontId: layercut.typography.fontId,
        uppercase: layercut.typography.uppercase,
        scale: 1.2,
      },
      palette: {
        background: layercut.palette.background,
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

describe("style selection and last render", () => {
  it("applies style defaults and clears phrase edits while keeping output and source", () => {
    const current = normalizeProject({
      ...DEFAULT_PROJECT,
      name: "Launch cut",
      styleId: "billboard",
      output: { aspect: "4:5", resolution: "1080p", fps: 60, container: "mp4" },
      script: "Keep this line",
      phraseEdits: { "phrase-01": { text: "Edited line" } },
      transcript: {
        language: "en",
        model: "tiny",
        segments: [
          {
            id: "s1",
            text: "Edited line",
            startMs: 0,
            endMs: 1000,
            words: [{ text: "Edited", startMs: 0, endMs: 500 }],
          },
        ],
      },
    });
    const next = applyStyleSelection(current, "eclipse");
    const eclipse = getStyleDefaults("eclipse");
    expect(next.styleId).toBe("eclipse");
    expect(next.typography).toEqual(eclipse.typography);
    expect(next.palette).toEqual(eclipse.palette);
    expect(next.phraseEdits).toEqual({});
    expect(next.output).toEqual(current.output);
    expect(next.script).toBe("Keep this line");
    expect(next.transcript).toBe(current.transcript);
    expect(applyStyleSelection(next, "eclipse")).toBe(next);
  });

  it("normalizes valid render records and rejects malformed ones", () => {
    const valid = {
      id: "r-abc1234567890abc12",
      fileName: "launch-cut-eclipse.mp4",
      url: "/api/renders/r-abc1234567890abc12/file",
      styleId: "eclipse",
      styleName: "Eclipse",
      createdAt: "2026-12-31T07:55:04.540Z",
      durationMs: 8000.4,
      sourceDurationMs: 8000.2,
      width: 720,
      height: 1280,
      fps: 30,
      sizeBytes: 2605129,
      specHash: "abc1234567890abc12",
      sourceName: "clip.mp4",
      projectName: "Launch cut",
    };
    const record = normalizeRenderRecord(valid);
    expect(record).toMatchObject({
      id: valid.id,
      styleId: "eclipse",
      durationMs: 8000,
      width: 720,
      height: 1280,
      fileName: valid.fileName,
    });
    expect(normalizeRenderRecord({ ...valid, id: "../escape" })).toBeNull();
    expect(normalizeRenderRecord({ ...valid, styleId: "unknown" })).toBeNull();
    expect(normalizeRenderRecord({ ...valid, url: "https://example.com/x.mp4" })).toBeNull();
    expect(normalizeRenderRecord({ ...valid, sizeBytes: -1 })).toBeNull();
    expect(normalizeRenderRecord(null)).toBeNull();
  });

  it("restores a persisted lastRender through project normalization", () => {
    const project = normalizeProject({
      ...DEFAULT_PROJECT,
      lastRender: {
        id: "r-abc1234567890abc12",
        fileName: "cut.mp4",
        url: "/api/renders/r-abc1234567890abc12/file",
        styleId: "gridlock",
        styleName: "Gridlock",
        createdAt: "2026-12-31T08:00:00.000Z",
        durationMs: 8000,
        sourceDurationMs: 8000,
        width: 720,
        height: 1280,
        fps: 30,
        sizeBytes: 1633821,
        specHash: "abc1234567890abc12",
        sourceName: "clip.mp4",
        projectName: "Ship it",
      },
    });
    expect(project.lastRender?.id).toBe("r-abc1234567890abc12");
    expect(normalizeProject({ ...DEFAULT_PROJECT, lastRender: { id: "bad" } }).lastRender).toBeNull();
  });

  it("preserves normalized Auto Reel project settings and render summaries", () => {
    const project = normalizeProject({
      ...DEFAULT_PROJECT,
      autoReel: {
        enabled: true,
        mainMediaId: "m-video",
        musicMediaId: "m-audio",
        supportingMediaIds: ["m-image", "m-image", "bad id"],
        brief: "  Warm editorial proof  ",
      },
    });
    expect(project.autoReel).toEqual({
      enabled: true,
      mainMediaId: "m-video",
      musicMediaId: "m-audio",
      supportingMediaIds: ["m-image"],
      brief: "Warm editorial proof",
    });

    const summary = {
      engine: "auto-reel",
      soundMode: "music+sfx",
      themeId: "ember",
      sceneCount: 5,
      shotCount: 8,
      musicSupplied: true,
      bpm: 123,
      musicSync: true,
      inspection: {
        passed: true,
        attempts: 1,
        durationMs: 18770,
        width: 1080,
        height: 1920,
        fps: 30,
        videoCodec: "h264",
        audioCodec: "aac",
        hasAudio: true,
        sizeBytes: 1_000_000,
        checks: [],
        issues: [],
        fixesApplied: [],
        sampledFrames: [],
        loudness: { meanDb: -16.2, maxDb: -2.1, silenceMs: 0, clipDetected: false },
        blackSegments: [],
        decodeOk: true,
      },
      narrative: {
        selected: ["hook", "identity", "growth", "proof", "payoff"],
        method: "heuristic-transparent",
        notes: ["Heuristic transcript planning."],
      },
      cues: 14,
    };
    const record = normalizeRenderRecord({
      id: "r-abc1234567890abc12",
      fileName: "auto-reel.mp4",
      url: "/api/renders/r-abc1234567890abc12/file",
      styleId: "billboard",
      styleName: "Auto Reel",
      createdAt: "2026-12-31T08:00:00.000Z",
      durationMs: 18770,
      sourceDurationMs: 25000,
      width: 1080,
      height: 1920,
      fps: 30,
      sizeBytes: 1_000_000,
      specHash: "abc1234567890abc12",
      sourceName: "talk.mp4",
      projectName: "Auto Reel",
      autoReel: summary,
    });
    expect(record?.autoReel).toEqual(summary);
    expect(
      normalizeRenderRecord({
        id: "r-abc1234567890abc12",
        fileName: "auto-reel.mp4",
        url: "/api/renders/r-abc1234567890abc12/file",
        styleId: "billboard",
        styleName: "Auto Reel",
        createdAt: "2026-12-31T08:00:00.000Z",
        durationMs: 18770,
        sourceDurationMs: 25000,
        width: 1080,
        height: 1920,
        fps: 30,
        sizeBytes: 1_000_000,
        specHash: "abc1234567890abc12",
        sourceName: "talk.mp4",
        projectName: "Auto Reel",
        autoReel: { engine: "not-auto-reel" },
      })?.autoReel,
    ).toBeUndefined();
  });
});

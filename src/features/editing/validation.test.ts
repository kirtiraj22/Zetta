import { describe, expect, it } from "vitest";
import type { MediaAsset } from "./contracts";
import {
  applyEditingPlan,
  estimateTimelineDuration,
  getEffectiveTimeline,
  isSafeRelativeMediaPath,
  normalizeAutoReelConfig,
  normalizeMediaAssets,
  normalizeTimelinePlan,
  validateProject,
} from "./validation";
import { DEFAULT_PROJECT } from "@/features/studio/constants";
import { getStyleDefaults } from "@/features/styles/catalog";
import type { StudioProject } from "@/features/studio/types";

function project(patch: Partial<StudioProject> = {}): StudioProject {
  return {
    ...DEFAULT_PROJECT,
    ...patch,
    typography: patch.typography ?? { ...DEFAULT_PROJECT.typography },
    palette: patch.palette ?? { ...DEFAULT_PROJECT.palette },
    output: patch.output ?? { ...DEFAULT_PROJECT.output },
    media: patch.media ?? [],
    timeline: patch.timeline ?? null,
    recipeParams: patch.recipeParams ?? { intensity: 1 },
  };
}

const MEDIA: MediaAsset[] = [
  { id: "m-video", kind: "video", fileName: "clip.mp4", durationMs: 5000, width: 1080, height: 1920, path: "footage/clip.mp4" },
  { id: "m-image", kind: "image", fileName: "still.jpg", path: "footage/still.jpg" },
  { id: "m-audio", kind: "audio", fileName: "music.wav", durationMs: 8000, path: "audio/music.wav" },
];

describe("media and timeline normalization", () => {
  it("normalizes safe media metadata, infers kinds and drops unsafe or invalid entries", () => {
    const assets = normalizeMediaAssets([
      { id: "m-1", kind: "video", fileName: "  clip.mp4  ", path: "footage/clip.mp4", durationMs: 5000.4, sizeBytes: 1234.6 },
      { id: "m-1", kind: "image", fileName: "duplicate.jpg" },
      { id: "m-2", mimeType: "image/jpeg", fileName: "still.jpg", width: 4000, height: -2 },
      { id: "m-3", fileName: "escape.mp4", path: "../secret.mp4" },
      { id: "bad id", fileName: "wrong.mp4" },
      { id: "m-4", kind: "audio", fileName: "music.wav", durationMs: -10, sizeBytes: 0, path: "/abs/music.wav" },
      { id: "m-5", kind: "audio", fileName: "voice.wav", durationMs: 999999999999 },
    ]);
    expect(assets.map((asset) => asset.id)).toEqual(["m-1", "m-2", "m-3", "m-4", "m-5"]);
    expect(assets[0]).toMatchObject({ kind: "video", fileName: "clip.mp4", path: "footage/clip.mp4", durationMs: 5000, sizeBytes: 1235 });
    expect(assets[1]).toMatchObject({ kind: "image", width: 4000 });
    expect(assets[1].height).toBeUndefined();
    expect(assets[2]).toMatchObject({ kind: "video", fileName: "escape.mp4" });
    expect(assets[2].path).toBeUndefined();
    expect(assets[3]).toMatchObject({ kind: "audio", fileName: "music.wav", sizeBytes: 0 });
    expect(assets[3].durationMs).toBeUndefined();
    expect(assets[3].path).toBeUndefined();
    expect(assets[4].durationMs).toBe(24 * 3600 * 1000);
  });

  it("rejects traversal, absolute, backslash and NUL paths but accepts nested relative paths", () => {
    expect(isSafeRelativeMediaPath("clips/day-1/take.mp4")).toBe(true);
    for (const bad of ["", "../take.mp4", "a/../../take.mp4", "/etc/passwd", "a\\b.mp4", "C:/clip.mp4", "a//b.mp4", "./clip.mp4", "clip\0.mp4"]) {
      expect(isSafeRelativeMediaPath(bad), bad).toBe(false);
    }
  });

  it("normalizes timeline cues, audio and caps while dropping invalid items", () => {
    const timeline = normalizeTimelinePlan({
      segments: [
        { id: "seg-a", mediaId: "m-video", sourceStartMs: -5, sourceEndMs: 1200, transition: "bogus", volume: 9, fit: "weird" },
        { id: "seg-a", mediaId: "m-image", durationMs: 10 },
        { mediaId: "" },
      ],
      audio: [
        { id: "audio-a", mediaId: "m-audio", startMs: -20, endMs: 99999, volume: 4, fadeInMs: 99999, loop: true },
      ],
      captions: [
        { text: "  Hello   there ", startMs: 10, endMs: 800, emphasis: ["*Hello*", 5] },
        { text: "", startMs: 0, endMs: 500 },
        { text: "Bad timing", startMs: 500, endMs: 500 },
      ],
      titles: [{ text: "Title", startMs: 0, endMs: 500, position: "weird" }],
      graphics: [{ kind: "unknown", text: "Stat", startMs: 0, endMs: 900, items: [" one ", 2, "two"], value: 42 }],
      soundBed: false,
    });
    expect(timeline).toBeDefined();
    expect(timeline?.segments).toHaveLength(2);
    expect(timeline?.segments[0]).toMatchObject({
      id: "seg-a",
      mediaId: "m-video",
      sourceStartMs: 0,
      sourceEndMs: 1200,
      transition: "cut",
      volume: 2,
      fit: "cover",
    });
    // Duplicate ids are made unique and short image durations clamp to 100ms.
    expect(timeline?.segments[1].id).toBe("seg-a-2");
    expect(timeline?.segments[1].durationMs).toBe(100);
    expect(timeline?.audio?.[0]).toMatchObject({
      id: "audio-a",
      mediaId: "m-audio",
      startMs: 0,
      volume: 2,
      fadeInMs: 10000,
      loop: true,
    });
    expect(timeline?.captions).toEqual([{ text: "Hello there", startMs: 10, endMs: 800, emphasis: ["Hello"] }]);
    expect(timeline?.titles?.[0]).toMatchObject({ text: "Title", position: "lower" });
    expect(timeline?.graphics?.[0]).toMatchObject({ kind: "lower-third", text: "Stat", items: ["one", "two"] });
    expect(timeline?.graphics?.[0].value).toBeUndefined();
    expect(timeline?.soundBed).toBe(false);
    expect(normalizeTimelinePlan({})).toBeUndefined();
  });
});

describe("effective timeline and validation", () => {
  it("derives a single-source effective timeline and ignores audio-only media", () => {
    const single = project({ media: [MEDIA[0]] });
    expect(getEffectiveTimeline(single)?.segments).toHaveLength(1);
    expect(getEffectiveTimeline(single)?.segments[0]).toMatchObject({ mediaId: "m-video", sourceEndMs: 5000 });
    const still = project({ media: [MEDIA[0], MEDIA[1]] });
    const timeline = getEffectiveTimeline(still);
    expect(timeline?.segments.map((segment) => [segment.mediaId, segment.durationMs])).toEqual([
      ["m-video", undefined],
      ["m-image", 3000],
    ]);
    expect(getEffectiveTimeline(project({ media: [MEDIA[2]] }))).toBeNull();
  });

  it("validates a complete multi-source timeline with captions, titles, graphics and audio", () => {
    const valid = project({
      name: "Multi-source cut",
      styleId: "cinematic",
      media: MEDIA,
      timeline: {
        segments: [
          { id: "seg-01", mediaId: "m-video", sourceStartMs: 0, sourceEndMs: 3000, transition: "cut", fit: "cover", volume: 1 },
          { id: "seg-02", mediaId: "m-image", durationMs: 1500, transition: "fade", transitionDurationMs: 300, fit: "contain" },
        ],
        audio: [
          { id: "audio-01", mediaId: "m-audio", startMs: 0, endMs: 4000, volume: 0.4, fadeInMs: 200, fadeOutMs: 300, loop: true },
        ],
        captions: [{ id: "cap-01", text: "Real local editing", startMs: 0, endMs: 1200, emphasis: ["local"] }],
        titles: [{ id: "title-01", text: "Zetta Cinema", startMs: 100, endMs: 1500, kicker: "LOCAL", position: "center" }],
        graphics: [{ id: "gfx-01", kind: "lower-third", text: "A real composition", startMs: 500, endMs: 2500 }],
        soundBed: true,
      },
    });
    const result = validateProject(valid, { requireMediaPaths: true, requireRenderable: true });
    expect(result.valid).toBe(true);
    expect(result.issues.filter((entry) => entry.severity === "error")).toEqual([]);
    // 3000 + 1500 - min(300, floor(3000 * .5)=1500, floor(1500 * .5)=750) = 4200
    expect(estimateTimelineDuration(valid.timeline!, new Map(MEDIA.map((asset) => [asset.id, asset])), {
      "m-video": 5000,
      "m-audio": 8000,
    }).durationMs).toBe(4200);
  });

  it("reports precise validation errors for bad references, paths, ranges and overlays", () => {
    const result = validateProject(
      project({
        media: [
          MEDIA[0],
          { ...MEDIA[1], path: "../outside.jpg" },
          MEDIA[2],
        ],
        timeline: {
          segments: [
            { id: "seg-01", mediaId: "missing", sourceStartMs: 0, sourceEndMs: 1000 },
            { id: "seg-01", mediaId: "m-audio", sourceStartMs: 0, sourceEndMs: 1000 },
            { id: "seg-03", mediaId: "m-video", sourceStartMs: 6000, sourceEndMs: 9000 },
          ],
          audio: [
            { id: "audio-01", mediaId: "missing", startMs: 0 },
            { id: "audio-02", mediaId: "m-video", startMs: 0 },
            { id: "audio-03", mediaId: "m-audio", startMs: 9000, endMs: 8000 },
            { id: "audio-04", mediaId: "m-audio", startMs: 10000, endMs: 12000 },
          ],
          captions: [{ text: "too late", startMs: 0, endMs: 0 }],
          titles: [{ text: "after end", startMs: 9500, endMs: 9900 }],
          graphics: [{ kind: "stat-card", text: "past end", startMs: 1000, endMs: 12000 }],
        },
      }),
    );
    const codes = new Set(result.issues.map((issue) => issue.code));
    for (const expected of [
      "unsafe-media-path",
      "duplicate-segment-id",
      "unknown-media",
      "audio-in-visual-timeline",
      "start-past-media",
      "end-past-media",
      "non-audio-layer",
      "invalid-range",
      "audio-starts-after-timeline",
      "invalid-cue-time",
      "cue-after-timeline",
      "cue-past-timeline",
    ]) {
      expect(codes.has(expected), expected).toBe(true);
    }
    expect(result.valid).toBe(false);
  });

  it("requires workspace paths for stored projects and at least one visual source to render", () => {
    const noPath = project({
      media: [{ id: "m-1", kind: "video", fileName: "clip.mp4", durationMs: 1000 }],
    });
    const result = validateProject(noPath, { requireMediaPaths: true, requireRenderable: true });
    expect(result.issues.map((issue) => issue.code)).toContain("media-path-required");
    expect(result.issues.map((issue) => issue.code)).not.toContain("no-visual-source");

    const audioOnly = project({ media: [MEDIA[2]] });
    expect(validateProject(audioOnly, { requireMediaPaths: true, requireRenderable: true }).issues.map((issue) => issue.code)).toContain("no-visual-source");
    expect(validateProject(project({ media: [] })).valid).toBe(true);
  });

  it("estimates hard-cut runs and non-cut overlaps exactly like the composition planner", () => {
    const timeline = {
      segments: [
        { id: "a", mediaId: "m-video", sourceStartMs: 0, sourceEndMs: 200 },
        { id: "b", mediaId: "m-video", sourceStartMs: 0, sourceEndMs: 1000, transition: "cut" as const },
        { id: "c", mediaId: "m-image", durationMs: 1000, transition: "fade" as const, transitionDurationMs: 400 },
        { id: "d", mediaId: "m-image", durationMs: 1000, transition: "wipe" as const, transitionDurationMs: 400 },
      ],
    };
    // Run 1 = 1200ms; fade overlap = min(400, 600, 500) = 400 => 1800;
    // wipe overlap = min(400, 900, 500) = 400 => 2400. The short first clip
    // must not artificially shrink the overlap of the cut run.
    expect(
      estimateTimelineDuration(timeline, new Map(MEDIA.map((asset) => [asset.id, asset])), { "m-video": 5000 }).durationMs,
    ).toBe(2400);
  });
});

describe("shared Auto Reel project config", () => {
  it("normalizes partial config updates, ids, briefs and supporting media", () => {
    expect(normalizeAutoReelConfig(undefined)).toBeUndefined();
    expect(normalizeAutoReelConfig({ enabled: true })).toEqual({ enabled: true });

    const created = normalizeAutoReelConfig({
      enabled: true,
      brief: "  warm   editorial story \n with proof  ",
      mainMediaId: " m-video ",
      musicMediaId: "m-audio",
      supportingMediaIds: ["m-image", "m-image", "bad id", " m-video ", 42],
    });
    expect(created).toEqual({
      enabled: true,
      brief: "warm editorial story with proof",
      mainMediaId: "m-video",
      musicMediaId: "m-audio",
      supportingMediaIds: ["m-image", "m-video"],
    });

    const merged = normalizeAutoReelConfig({ brief: "Tighter cut" }, created);
    expect(merged).toEqual({ ...created, brief: "Tighter cut" });

    const cleared = normalizeAutoReelConfig(
      { brief: "", musicMediaId: "", supportingMediaIds: [] },
      merged,
    );
    expect(cleared).toEqual({ enabled: true, mainMediaId: "m-video" });
  });

  it("validates Auto Reel source, music and supporting media references", () => {
    const valid = project({
      media: MEDIA,
      autoReel: {
        enabled: true,
        mainMediaId: "m-video",
        musicMediaId: "m-audio",
        supportingMediaIds: ["m-image"],
        brief: "Lead with the result",
      },
    });
    expect(validateProject(valid, { requireMediaPaths: true, requireRenderable: true }).valid).toBe(
      true,
    );

    const invalid = project({
      media: MEDIA,
      autoReel: {
        enabled: true,
        mainMediaId: "m-image",
        musicMediaId: "m-video",
        supportingMediaIds: ["m-audio", "m-missing"],
      },
    });
    const invalidResult = validateProject(invalid);
    const invalidCodes = invalidResult.issues.map((issue) => issue.code);
    for (const expected of [
      "invalid-auto-reel-main",
      "invalid-auto-reel-music",
      "invalid-auto-reel-supporting",
      "unknown-media",
    ]) {
      expect(invalidCodes, expected).toContain(expected);
    }

    const noVideo = project({
      media: [MEDIA[1], MEDIA[2]],
      autoReel: { enabled: true },
    });
    expect(validateProject(noVideo).issues.map((issue) => issue.code)).toContain(
      "no-auto-reel-source",
    );
    expect(
      validateProject(project({ media: [], autoReel: { enabled: false } }), {
        requireRenderable: true,
      }).issues.map((issue) => issue.code),
    ).not.toContain("no-auto-reel-source");
  });

  it("merges partial autoReel updates through applyEditingPlan without losing prior settings", () => {
    const base = project({
      media: MEDIA,
      autoReel: {
        enabled: true,
        mainMediaId: "m-video",
        musicMediaId: "m-audio",
        brief: "Old direction",
      },
    });
    const next = applyEditingPlan(base, {
      autoReel: {
        brief: "New direction",
        supportingMediaIds: ["m-image"],
      },
    });
    expect(next).not.toBe(base);
    expect(base.autoReel).toEqual({
      enabled: true,
      mainMediaId: "m-video",
      musicMediaId: "m-audio",
      brief: "Old direction",
    });
    expect(next.autoReel).toEqual({
      enabled: true,
      mainMediaId: "m-video",
      musicMediaId: "m-audio",
      brief: "New direction",
      supportingMediaIds: ["m-image"],
    });
    expect(validateProject(next, { requireMediaPaths: true, requireRenderable: true }).valid).toBe(
      true,
    );

    const disabled = applyEditingPlan(next, {
      autoReel: { enabled: false, musicMediaId: "" },
    });
    expect(disabled.autoReel).toEqual({
      enabled: false,
      mainMediaId: "m-video",
      brief: "New direction",
      supportingMediaIds: ["m-image"],
    });
  });
});

describe("applyEditingPlan", () => {
  it("applies recipe defaults without clobbering output and preserves immutability", () => {
    const base = project({
      name: "Plan test",
      output: { aspect: "16:9", resolution: "1080p", fps: 60, container: "mp4" },
      typography: { ...getStyleDefaults("billboard").typography },
      palette: { ...getStyleDefaults("billboard").palette },
    });
    const next = applyEditingPlan(base, {
      recipe: "documentary",
      recipeParams: { intensity: 9 },
      output: { fps: 30, aspect: "4:5", resolution: "720p" },
      typography: { scale: 5, uppercase: true },
      palette: { accent: "#abcdef", background: "not-a-colour" },
    });
    expect(next).not.toBe(base);
    expect(base.styleId).toBe("billboard");
    expect(next.styleId).toBe("documentary");
    expect(next.typography).toEqual({
      ...getStyleDefaults("documentary").typography,
      scale: 1.2,
      uppercase: true,
    });
    expect(next.palette).toEqual({
      ...getStyleDefaults("documentary").palette,
      accent: "#abcdef",
      presetId: "custom",
    });
    expect(next.output).toEqual({ aspect: "4:5", resolution: "720p", fps: 30, container: "mp4" });
    expect(next.recipeParams?.intensity).toBe(1.5);
  });

  it("merges partial timeline plans and gives nested plan.timeline priority over top-level fields", () => {
    const base = project({
      media: MEDIA,
      timeline: {
        segments: [{ id: "seg-01", mediaId: "m-video", sourceStartMs: 0, sourceEndMs: 2500, transition: "cut" }],
        captions: [{ id: "cap-01", text: "Old caption", startMs: 0, endMs: 1000 }],
        titles: [],
        graphics: [],
        audio: [],
        soundBed: true,
      },
    });
    const next = applyEditingPlan(base, {
      segments: [{ id: "ignored-top", mediaId: "m-image", durationMs: 1200 }],
      captions: [{ text: "Top caption", startMs: 0, endMs: 900 }],
      titles: [{ text: "Top title", startMs: 0, endMs: 1200 }],
      audio: [{ id: "audio-01", mediaId: "m-audio", startMs: 0, endMs: 1400, volume: 0.5, loop: true }],
      timeline: {
        segments: [{ id: "seg-02", mediaId: "m-image", durationMs: 1500, transition: "fade" }],
        captions: [{ text: "Nested caption", startMs: 0, endMs: 800 }],
      },
      soundBed: false,
    });
    expect(next.timeline?.segments).toHaveLength(1);
    expect(next.timeline?.segments[0].id).toBe("seg-02");
    expect(next.timeline?.captions?.[0].text).toBe("Nested caption");
    expect(next.timeline?.titles?.[0].text).toBe("Top title");
    expect(next.timeline?.audio?.[0]).toMatchObject({ mediaId: "m-audio", endMs: 1400, volume: 0.5, loop: true });
    expect(next.timeline?.soundBed).toBe(false);
    expect(base.timeline?.captions?.[0].text).toBe("Old caption");
    expect(validateProject(next, { requireMediaPaths: true, requireRenderable: true }).valid).toBe(true);
  });
});

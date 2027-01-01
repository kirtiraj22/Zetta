import { describe, expect, it } from "vitest";
import type { MediaAsset } from "@/features/editing/contracts";
import { DEFAULT_PROJECT } from "@/features/studio/constants";
import { getStyleDefaults } from "@/features/styles/catalog";
import type { StudioProject } from "@/features/studio/types";
import {
  CompositionPlanError,
  compileCompositionPlan,
  type CompositionMediaInput,
} from "./composition";
import type { ProbedSource } from "./probe";

function project(patch: Partial<StudioProject> = {}): StudioProject {
  const styleId = patch.styleId ?? "billboard";
  const defaults = getStyleDefaults(styleId);
  return {
    ...DEFAULT_PROJECT,
    ...patch,
    styleId,
    typography: patch.typography ?? { ...defaults.typography },
    palette: patch.palette ?? { ...defaults.palette },
    output: patch.output ?? { ...defaults.output },
    media: patch.media ?? [],
    timeline: patch.timeline ?? null,
    recipeParams: patch.recipeParams ?? { intensity: 1 },
  };
}

function probe(patch: Partial<ProbedSource>): ProbedSource {
  return {
    durationMs: 5000,
    width: 1080,
    height: 1920,
    fps: 30,
    hasAudio: true,
    videoCodec: "h264",
    ...patch,
  };
}

function mediaInput(
  asset: MediaAsset,
  filePath: string,
  probePatch: Partial<ProbedSource>,
): CompositionMediaInput {
  return { asset, filePath, probe: { ...probe(probePatch), kind: asset.kind } };
}

const VIDEO_A: MediaAsset = { id: "m-1", kind: "video", fileName: "clip-a.mp4", durationMs: 5000, path: "clip-a.mp4" };
const VIDEO_B: MediaAsset = { id: "m-2", kind: "video", fileName: "clip-b.mp4", durationMs: 5000, path: "clip-b.mp4" };
const IMAGE_C: MediaAsset = { id: "m-3", kind: "image", fileName: "still-c.jpg", path: "still-c.jpg" };
const AUDIO: MediaAsset = { id: "m-4", kind: "audio", fileName: "score.wav", durationMs: 800, path: "score.wav" };
const MEDIA = [
  mediaInput(VIDEO_A, "/ws/clip-a.mp4", { durationMs: 5000 }),
  mediaInput(VIDEO_B, "/ws/clip-b.mp4", { durationMs: 5000, hasAudio: false }),
  mediaInput(IMAGE_C, "/ws/still-c.jpg", { durationMs: 0, width: 1600, height: 1200, fps: 0, hasAudio: false }),
  mediaInput(AUDIO, "/ws/score.wav", { durationMs: 800, width: 0, height: 0, fps: 0, hasAudio: true }),
];

function richProject(patch: Partial<StudioProject> = {}): StudioProject {
  return project({
    name: "Composition test",
    styleId: "cinematic",
    media: [VIDEO_A, VIDEO_B, IMAGE_C, AUDIO],
    timeline: {
      segments: [
        { id: "seg-01", mediaId: "m-1", sourceStartMs: 0, sourceEndMs: 200, transition: "cut", volume: 1 },
        { id: "seg-02", mediaId: "m-2", sourceStartMs: 250, sourceEndMs: 1250, transition: "cut", fit: "contain", volume: 5, label: "B roll" },
        { id: "seg-03", mediaId: "m-3", durationMs: 1000, transition: "fade", transitionDurationMs: 400 },
        { id: "seg-04", mediaId: "m-3", durationMs: 1000, transition: "wipe", transitionDurationMs: 400 },
      ],
      audio: [
        { id: "audio-loop", mediaId: "m-4", startMs: 1000, endMs: 99999, sourceStartMs: 200, volume: 0.4, fadeInMs: 200, fadeOutMs: 300, loop: true },
        { id: "audio-once", mediaId: "m-4", startMs: 1000, endMs: 2300, sourceStartMs: 300, volume: 0.7, loop: false },
        { id: "audio-late", mediaId: "m-4", startMs: 9000, endMs: 9000 },
      ],
      captions: [
        { id: "cap-01", text: "Make the *cut* land", startMs: 0, endMs: 900, emphasis: ["cut"] },
      ],
      titles: [{ id: "title-01", text: "A real title", startMs: 100, endMs: 1000, position: "center" }],
      graphics: [{ id: "gfx-01", kind: "stat-card", text: "4 sources", value: "4", startMs: 200, endMs: 1400 }],
      soundBed: true,
    },
    recipeParams: { intensity: 2 },
    ...patch,
  });
}

describe("compileCompositionPlan", () => {
  it("compiles a multi-source timeline with cut runs, transitions, audio capping, captions and overlays", () => {
    const plan = compileCompositionPlan({ project: richProject(), media: MEDIA });

    // 200 + 1000 hard-cut run; fade overlap min(400, 600, 500) = 400;
    // wipe overlap min(400, 900, 500) = 400 => 2400ms.
    expect(plan.sourceDurationMs).toBe(3200);
    expect(plan.outputDurationMs).toBe(2400);
    expect(plan.styleId).toBe("cinematic");
    expect(plan.styleName).toBe("Cinematic");
    expect(plan.width).toBe(720);
    expect(plan.height).toBe(1280);
    expect(plan.fps).toBe(30);
    expect(plan.intensity).toBe(1.5);
    expect(plan.soundBed).toBe(true);
    expect(plan.sourceName).toBe("clip-a.mp4 + 2 more");

    expect(plan.clips).toHaveLength(4);
    expect(plan.clips[0]).toMatchObject({ segmentId: "seg-01", kind: "video", sourceStartMs: 0, sourceEndMs: 200, outputDurationMs: 200 });
    expect(plan.clips[1]).toMatchObject({ segmentId: "seg-02", sourceStartMs: 250, sourceEndMs: 1250, outputDurationMs: 1000, transition: "cut", fit: "contain", volume: 2, label: "B roll" });
    expect(plan.clips[2]).toMatchObject({ segmentId: "seg-03", kind: "image", sourceStartMs: 0, sourceEndMs: 1000, outputDurationMs: 1000, transition: "fade", transitionDurationMs: 400 });
    expect(plan.clips[3]).toMatchObject({ segmentId: "seg-04", sourceEndMs: 1000, outputDurationMs: 1000, transition: "wipe" });

    // Looping layer fills the timeline; one-shot layer is capped to the 500ms left after its 300ms source offset.
    expect(plan.audioLayers).toHaveLength(2);
    expect(plan.audioLayers[0]).toMatchObject({ layerId: "audio-loop", startMs: 1000, endMs: 2400, sourceStartMs: 200, volume: 0.4, fadeInMs: 200, fadeOutMs: 300, loop: true });
    expect(plan.audioLayers[1]).toMatchObject({ layerId: "audio-once", startMs: 1000, endMs: 1500, sourceStartMs: 300, volume: 0.7, fadeInMs: 0, fadeOutMs: 0, loop: false });

    expect(plan.phrases).toHaveLength(1);
    expect(plan.phrases[0]).toMatchObject({ id: "cap-01", startMs: 0, endMs: 900, word: "cut", caption: "Make the *cut* land", emphasis: ["cut"] });
    expect(plan.phrases[0].words?.map((word) => word.text)).toEqual(["Make", "the", "*cut*", "land"]);
    expect(plan.titles).toEqual(richProject().timeline?.titles);
    expect(plan.graphics).toEqual(richProject().timeline?.graphics);
  });

  it("derives deterministic hashes and changes them when render-affecting inputs change", () => {
    const base = compileCompositionPlan({ project: richProject(), media: MEDIA });
    const repeat = compileCompositionPlan({ project: richProject(), media: MEDIA });
    expect(base.specHash).toBe(repeat.specHash);
    expect(base.specHash).toMatch(/^[0-9a-f]{20}$/);

    const restyled = compileCompositionPlan({ project: richProject({ styleId: "documentary" }), media: MEDIA });
    expect(restyled.specHash).not.toBe(base.specHash);
    const trimmed = compileCompositionPlan({
      project: richProject({
        timeline: {
          ...richProject().timeline!,
          segments: richProject().timeline!.segments.map((segment, index) => (index === 0 ? { ...segment, sourceEndMs: 180 } : segment)),
        },
      }),
      media: MEDIA,
    });
    expect(trimmed.specHash).not.toBe(base.specHash);
    const muted = compileCompositionPlan({ project: richProject({ timeline: { ...richProject().timeline!, soundBed: false } }), media: MEDIA });
    expect(muted.soundBed).toBe(false);
    expect(muted.specHash).not.toBe(base.specHash);
  });

  it("falls back to recipe/script phrases when no timeline captions are supplied", () => {
    const plan = compileCompositionPlan({
      project: project({
        styleId: "minimal",
        script: "Quiet line one\nQuiet line two",
        phraseMode: "manual",
        media: [VIDEO_A],
      }),
      media: [MEDIA[0]],
    });
    expect(plan.phrases.length).toBeGreaterThan(0);
    expect(plan.phrases.every((phrase) => phrase.startMs >= 0 && phrase.endMs <= plan.outputDurationMs)).toBe(true);
    expect(plan.clips[0]).toMatchObject({ sourceStartMs: 0, sourceEndMs: 5000, outputDurationMs: 5000 });
    expect(plan.sourceName).toBe("clip-a.mp4");
    expect(plan.outputDurationMs).toBe(5000);
  });

  it("rejects missing timelines, missing or wrong-kind media, and timelines over ten minutes", () => {
    expect(() => compileCompositionPlan({ project: project(), media: [] })).toThrowError(CompositionPlanError);
    expect(() =>
      compileCompositionPlan({
        project: project({ timeline: { segments: [{ id: "seg-01", mediaId: "m-missing", sourceEndMs: 1000 }] } }),
        media: [],
      }),
    ).toThrowError(/missing media/);
    expect(() =>
      compileCompositionPlan({
        project: project({ media: [AUDIO], timeline: { segments: [{ id: "seg-01", mediaId: "m-4", durationMs: 500 }] } }),
        media: [MEDIA[3]],
      }),
    ).toThrowError(/must reference video or image/);
    expect(() =>
      compileCompositionPlan({
        project: richProject({
          timeline: {
            ...richProject().timeline!,
            audio: [{ id: "bad", mediaId: "m-missing", startMs: 0 }],
          },
        }),
        media: MEDIA,
      }),
    ).toThrowError(/missing media/);
    expect(() =>
      compileCompositionPlan({
        project: richProject({
          timeline: {
            ...richProject().timeline!,
            audio: [{ id: "bad-kind", mediaId: "m-1", startMs: 0 }],
          },
        }),
        media: MEDIA,
      }),
    ).toThrowError(/must reference an audio asset/);
    expect(() =>
      compileCompositionPlan({
        project: project({
          media: [IMAGE_C],
          timeline: { segments: [{ id: "seg-long", mediaId: "m-3", durationMs: 600_001 }] },
        }),
        media: [MEDIA[2]],
      }),
    ).toThrowError(/longer than 10 minutes/);
  });
});

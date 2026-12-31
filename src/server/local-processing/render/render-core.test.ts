import { afterEach, describe, expect, it } from "vitest";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import type { Transcript } from "@/features/rendering/contracts";
import { STYLE_IDS, getStyleDefaults } from "@/features/styles/catalog";
import type { StudioProject } from "@/features/studio/types";
import { DEFAULT_PROJECT, MAX_SCRIPT_CHARS } from "@/features/studio/constants";
import { normalizeProject } from "@/features/studio/store";
import { planCuts, retimePhrases } from "./cut-plan";
import {
  deleteRenderRecord,
  getRenderFilePath,
  getRenderRecord,
  isValidRenderId,
  listRenderRecords,
  saveRenderRecord,
} from "./library";
import { coerceRenderProject, compileRenderPlan } from "./plan";
import { synthesizeSoundBed } from "./sound";

const originalDataDir = process.env.ZETTA_DATA_DIR;

afterEach(() => {
  if (originalDataDir === undefined) delete process.env.ZETTA_DATA_DIR;
  else process.env.ZETTA_DATA_DIR = originalDataDir;
});

const TRANSCRIPT: Transcript = {
  language: "en",
  model: "tiny.en",
  segments: [
    {
      id: "s1",
      text: "First thought",
      startMs: 200,
      endMs: 1200,
      words: [
        { text: "First", startMs: 200, endMs: 700 },
        { text: "thought", startMs: 700, endMs: 1200 },
      ],
    },
    {
      id: "s2",
      text: "Second thought",
      startMs: 2900,
      endMs: 3900,
      words: [
        { text: "Second", startMs: 2900, endMs: 3400 },
        { text: "thought", startMs: 3400, endMs: 3900 },
      ],
    },
  ],
};

const SOURCE = {
  fileName: "take.mp4",
  sizeBytes: 4_000_000,
  mimeType: "video/mp4",
  durationMs: 6000,
  width: 1080,
  height: 1920,
  fps: 30,
  hasAudio: true,
  videoCodec: "h264",
};

function makeProject(patch: Partial<StudioProject> = {}): StudioProject {
  const defaults = getStyleDefaults("billboard");
  return normalizeProject({
    ...DEFAULT_PROJECT,
    version: 1,
    name: "Render core test",
    styleId: "billboard",
    typography: defaults.typography,
    palette: defaults.palette,
    output: defaults.output,
    phraseMode: "manual",
    script: "Make every *word* feel louder\nOne idea fills the frame\nBuilt locally with Zetta",
    ...patch,
  });
}

describe("cut plan", () => {
  it("keeps the full source when there is no transcript or speech", () => {
    const full = planCuts(null, 6000);
    expect(full.cutCount).toBe(0);
    expect(full.outputDurationMs).toBe(6000);
    expect(full.segments).toHaveLength(1);
    const empty = planCuts({ language: "en", model: "tiny", segments: [] }, 6000);
    expect(empty.outputDurationMs).toBe(6000);
  });

  it("drops long silent gaps, pads kept speech and retimes phrases", () => {
    const plan = planCuts(TRANSCRIPT, 6000, {
      gapThresholdMs: 450,
      leadPadMs: 90,
      tailPadMs: 160,
      maxSegments: 10,
    });
    expect(plan.segments).toHaveLength(2);
    expect(plan.cutCount).toBe(1);
    expect(plan.outputDurationMs).toBeLessThan(3500);
    for (let i = 1; i < plan.segments.length; i += 1) {
      expect(plan.segments[i].outStartMs).toBe(plan.segments[i - 1].outEndMs);
    }
    const retimed = retimePhrases(
      [
        {
          id: "p1",
          startMs: 200,
          endMs: 1200,
          word: "First",
          lead: "First thought",
          caption: "First thought",
          words: [{ text: "First", startMs: 200, endMs: 700 }],
        },
        {
          id: "p2",
          startMs: 2900,
          endMs: 3900,
          word: "Second",
          lead: "Second thought",
          caption: "Second thought",
        },
      ],
      plan,
    );
    expect(retimed[0].startMs).toBeGreaterThanOrEqual(0);
    expect(retimed[0].startMs).toBeLessThan(150);
    expect(retimed[1].startMs).toBeLessThan(2000);
    expect(retimed[1].endMs).toBeLessThanOrEqual(plan.outputDurationMs);
    expect(retimed[0].words?.[0].endMs).toBeGreaterThan(retimed[0].words?.[0].startMs ?? 0);
  });
});

describe("render plan compilation", () => {
  it("compiles dimensions, hash and fallback phrase deterministically", () => {
    const manual = compileRenderPlan({ project: makeProject(), source: SOURCE });
    expect(manual.width).toBe(720);
    expect(manual.height).toBe(1280);
    expect(manual.fps).toBe(30);
    expect(manual.specHash).toMatch(/^[0-9a-f]{20}$/);
    expect(manual.sourceDurationMs).toBe(6000);
    expect(manual.outputDurationMs).toBe(6000);
    expect(manual.phrases).toHaveLength(3);
    expect(compileRenderPlan({ project: makeProject(), source: SOURCE }).specHash).toBe(
      manual.specHash,
    );

    const changedName = compileRenderPlan({
      project: makeProject({ name: "Different title" }),
      source: SOURCE,
    });
    expect(changedName.specHash).not.toBe(manual.specHash);

    const changedStyle = compileRenderPlan({
      project: makeProject({
        styleId: "afterglow",
        typography: getStyleDefaults("afterglow").typography,
        palette: getStyleDefaults("afterglow").palette,
      }),
      source: SOURCE,
    });
    expect(changedStyle.styleId).toBe("afterglow");
    expect(changedStyle.recipeVersion).toBe(2);
    expect(changedStyle.specHash).not.toBe(manual.specHash);

    const blank = compileRenderPlan({
      project: makeProject({ script: "" }),
      source: SOURCE,
    });
    expect(blank.phrases).toHaveLength(1);
    expect(blank.phrases[0].word).toBe("Billboard");
  });

  it("uses automatic dead-air cuts only for auto transcript mode", () => {
    const auto = compileRenderPlan({
      project: makeProject({ phraseMode: "auto", transcript: TRANSCRIPT }),
      source: SOURCE,
    });
    expect(auto.cutPlan.segments.length).toBeGreaterThan(1);
    expect(auto.outputDurationMs).toBeLessThan(SOURCE.durationMs);
    expect(auto.phrases.every((phrase) => phrase.endMs <= auto.outputDurationMs)).toBe(true);

    const manual = compileRenderPlan({
      project: makeProject({ phraseMode: "manual", transcript: TRANSCRIPT }),
      source: SOURCE,
    });
    expect(manual.cutPlan.segments).toHaveLength(1);
    expect(manual.outputDurationMs).toBe(SOURCE.durationMs);
  });

  it("coerces hostile posted project JSON safely", () => {
    const coerced = coerceRenderProject({
      styleId: "nope",
      script: "x".repeat(MAX_SCRIPT_CHARS + 50),
      output: { resolution: "8k", aspect: "21:9", fps: 999 },
      phraseEdits: "nope",
    });
    expect(coerced.styleId).toBe("billboard");
    expect(coerced.script).toHaveLength(MAX_SCRIPT_CHARS);
    expect(coerced.output.resolution).toBe("720p");
    expect(coerced.output.aspect).toBe("9:16");
    expect(coerced.output.fps).toBe(30);
    expect(coerceRenderProject("not an object").styleId).toBe("billboard");
  });
});

describe("procedural sound bed", () => {
  it("synthesizes deterministic stereo 48k WAV for every style", () => {
    const buffers = new Map<string, Buffer>();
    for (const styleId of STYLE_IDS) {
      const first = synthesizeSoundBed({
        styleId,
        durationMs: 1200,
        phraseStartsMs: [0, 600],
      });
      const second = synthesizeSoundBed({
        styleId,
        durationMs: 1200,
        phraseStartsMs: [0, 600],
      });
      expect(first.equals(second)).toBe(true);
      expect(first.subarray(0, 4).toString("ascii")).toBe("RIFF");
      expect(first.subarray(8, 12).toString("ascii")).toBe("WAVE");
      expect(first.readUInt32LE(4)).toBe(first.length - 8);
      expect(first.readUInt16LE(22)).toBe(2);
      expect(first.readUInt32LE(24)).toBe(48000);
      expect(first.readUInt16LE(34)).toBe(16);
      expect(first.length).toBeGreaterThan(48000);
      let nonZero = 0;
      for (let i = 44; i < first.length; i += 2) {
        if (first.readInt16LE(i) !== 0) nonZero += 1;
      }
      expect(nonZero).toBeGreaterThan(1000);
      buffers.set(styleId, first);
    }
    expect(new Set([...buffers.values()].map((buffer) => buffer.toString("base64"))).size).toBe(
      STYLE_IDS.length,
    );
  });
});

describe("render library validation", () => {
  it("accepts safe render ids and rejects path traversal", () => {
    expect(isValidRenderId("r-abc1234567890abc12")).toBe(true);
    expect(isValidRenderId("r-short")).toBe(false);
    expect(isValidRenderId("r-../../etc/passwd")).toBe(false);
    expect(isValidRenderId("abc1234567890")).toBe(false);
    expect(getRenderFilePath("r-abc1234567890abc12")).toContain("r-abc1234567890abc12.mp4");
  });

  it("saves, lists, reads and deletes local render records", async () => {
    const dir = await mkdtemp(path.join("/tmp/opencode", "zetta-library-"));
    process.env.ZETTA_DATA_DIR = dir;
    try {
      const record = {
        id: "r-abc1234567890abc12",
        fileName: "test-cut-billboard.mp4",
        url: "/api/renders/r-abc1234567890abc12/file",
        styleId: "billboard" as const,
        styleName: "Billboard",
        createdAt: "2026-12-31T08:00:00.000Z",
        durationMs: 4000,
        sourceDurationMs: 4000,
        width: 720,
        height: 1280,
        fps: 30,
        sizeBytes: 12345,
        specHash: "abc1234567890abc12",
        sourceName: "take.mp4",
        projectName: "Test cut",
      };
      await saveRenderRecord(record);
      await writeFile(getRenderFilePath(record.id), "fake-mp4");
      expect(await getRenderRecord(record.id)).toEqual(record);
      expect(await listRenderRecords()).toEqual([record]);
      expect(await deleteRenderRecord(record.id)).toBe(true);
      expect(await getRenderRecord(record.id)).toBeNull();
      expect(await listRenderRecords()).toEqual([]);
      expect(await deleteRenderRecord("r-abc1234567890abc12")).toBe(false);
      expect(await deleteRenderRecord("r-../escape")).toBe(false);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
});

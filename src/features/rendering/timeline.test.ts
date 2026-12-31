import { describe, expect, it } from "vitest";
import { DEFAULT_PROJECT, getOutputDimensions } from "@/features/studio/constants";
import type { StudioProject } from "@/features/studio/types";
import { BILLBOARD_RECIPE } from "@/features/styles/billboard";
import type { SourceDescriptor, TimelinePhrase, TimelineSpec, Transcript } from "./contracts";
import {
  buildTimelineOutput,
  canonicalJson,
  compileTimelineSpec,
  findPhraseAt,
  hashTimelineSpec,
  planTimelineFromTranscript,
} from "./timeline";

function makeProject(patch: Partial<StudioProject> = {}): StudioProject {
  return {
    ...DEFAULT_PROJECT,
    typography: { ...DEFAULT_PROJECT.typography },
    palette: { ...DEFAULT_PROJECT.palette },
    output: { ...DEFAULT_PROJECT.output },
    ...patch,
  };
}

function makeSource(patch: Partial<SourceDescriptor> = {}): SourceDescriptor {
  return {
    kind: "local-file",
    fileName: "take-04.mp4",
    sizeBytes: 4_200_000,
    mimeType: "video/mp4",
    durationMs: 12_000,
    width: 1080,
    height: 1920,
    ...patch,
  };
}

const PHRASES: readonly TimelinePhrase[] = [
  {
    id: "phrase-01",
    startMs: 0,
    endMs: 2000,
    word: "word",
    lead: "Make every word count",
    caption: "Make every word count",
    emphasis: ["word"],
  },
  {
    id: "phrase-02",
    startMs: 2000,
    endMs: 4000,
    word: "Zetta",
    lead: "Cut with Zetta",
    caption: "Cut with Zetta",
  },
];

describe("findPhraseAt", () => {
  it("returns null for an empty timeline", () => {
    expect(findPhraseAt([], 0)).toBeNull();
  });

  it("handles anticipation, containment, gaps and the tail hold", () => {
    const gapped: TimelinePhrase[] = [
      { ...PHRASES[0], startMs: 1000, endMs: 2000 },
      { ...PHRASES[1], startMs: 3000, endMs: 4000 },
    ];

    expect(findPhraseAt(gapped, 0)?.id).toBe("phrase-01");
    expect(findPhraseAt(gapped, 1000)?.id).toBe("phrase-01");
    expect(findPhraseAt(gapped, 1999)?.id).toBe("phrase-01");
    expect(findPhraseAt(gapped, 2000)).toBeNull();
    expect(findPhraseAt(gapped, 2500)).toBeNull();
    expect(findPhraseAt(gapped, 3000)?.id).toBe("phrase-02");
    expect(findPhraseAt(gapped, 4000)?.id).toBe("phrase-02");
    expect(findPhraseAt(gapped, 9999)?.id).toBe("phrase-02");
  });

  it("treats contiguous script phrases as always covered", () => {
    expect(PHRASES.map((_, index) => findPhraseAt(PHRASES, index * 2000)?.id)).toEqual([
      "phrase-01",
      "phrase-02",
    ]);
    expect(findPhraseAt(PHRASES, 4000)?.id).toBe("phrase-02");
  });
});

describe("buildTimelineOutput", () => {
  it("derives dimensions and codecs for every aspect", () => {
    expect(buildTimelineOutput(makeProject())).toEqual({
      aspect: "9:16",
      resolution: "720p",
      fps: 30,
      container: "mp4",
      width: 720,
      height: 1280,
      videoCodec: "h264",
      audioCodec: "aac",
    });

    const cases = [
      ["9:16", "720p", 720, 1280],
      ["4:5", "720p", 720, 900],
      ["1:1", "720p", 720, 720],
      ["16:9", "720p", 1280, 720],
      ["9:16", "1080p", 1080, 1920],
      ["16:9", "1080p", 1920, 1080],
    ] as const;
    for (const [aspect, resolution, width, height] of cases) {
      expect(getOutputDimensions(aspect, resolution)).toEqual({ width, height });
      const output = buildTimelineOutput(
        makeProject({ output: { ...DEFAULT_PROJECT.output, aspect, resolution } }),
      );
      expect([output.width, output.height]).toEqual([width, height]);
    }
  });
});

describe("canonicalJson + hashTimelineSpec", () => {
  it("sorts object keys recursively but preserves array order", () => {
    expect(canonicalJson({ b: 1, a: { z: true, y: [2, 1] } })).toBe(
      '{"a":{"y":[2,1],"z":true},"b":1}',
    );
    expect(canonicalJson({ a: undefined, b: null })).toBe('{"b":null}');
  });

  it("produces a stable 16-character hex hash", () => {
    const spec = compileTimelineSpec({
      project: makeProject(),
      source: makeSource(),
      phrases: PHRASES,
      recipe: BILLBOARD_RECIPE,
    });
    expect(spec.hash).toMatch(/^[0-9a-f]{16}$/);

    const withoutHash: Omit<TimelineSpec, "hash"> & { hash?: string } = { ...spec };
    delete withoutHash.hash;
    expect(hashTimelineSpec(withoutHash)).toBe(spec.hash);
  });
});

describe("compileTimelineSpec", () => {
  const baseInput = {
    project: makeProject(),
    source: makeSource(),
    phrases: PHRASES,
    recipe: BILLBOARD_RECIPE,
  };

  it("compiles a complete deterministic spec", () => {
    const spec = compileTimelineSpec(baseInput);

    expect(spec.version).toBe(1);
    expect(spec.projectName).toBe("Untitled short");
    expect(spec.style).toEqual({
      styleId: "billboard",
      recipeVersion: 2,
      typography: DEFAULT_PROJECT.typography,
      palette: DEFAULT_PROJECT.palette,
    });
    expect(spec.source).toEqual(baseInput.source);
    expect(spec.output).toMatchObject({ width: 720, height: 1280, fps: 30, container: "mp4" });
    expect(spec.phrases).toEqual(PHRASES);
    expect(compileTimelineSpec(baseInput)).toEqual(spec);
  });

  it("normalises project name and sorts phrases by time", () => {
    const reversed = [...PHRASES].reverse();
    const spec = compileTimelineSpec({
      ...baseInput,
      project: makeProject({ name: "   Launch cut   " }),
      phrases: reversed,
    });
    expect(spec.projectName).toBe("Launch cut");
    expect(spec.phrases.map((phrase) => phrase.id)).toEqual(["phrase-01", "phrase-02"]);

    const unnamed = compileTimelineSpec({
      ...baseInput,
      project: makeProject({ name: "   " }),
    });
    expect(unnamed.projectName).toBe("Untitled short");
  });

  it("does not mutate caller phrases or embed undefined optional fields", () => {
    const phrases: TimelinePhrase[] = [
      { ...PHRASES[1] },
      { ...PHRASES[0], emphasis: ["word"] },
    ];
    const snapshot = structuredClone(phrases);
    const spec = compileTimelineSpec({ ...baseInput, phrases });

    expect(phrases).toEqual(snapshot);
    expect(spec.phrases[0].id).toBe("phrase-01");
    expect(spec.phrases[0].emphasis).toEqual(["word"]);
    expect(spec.phrases[0].emphasis).not.toBe(phrases[1].emphasis);
    expect("emphasis" in spec.phrases[1]).toBe(false);
  });

  it("changes the hash when any meaningful input changes", () => {
    const base = compileTimelineSpec(baseInput).hash;
    expect(base).toMatch(/^[0-9a-f]{16}$/);

    const variants = [
      compileTimelineSpec({
        ...baseInput,
        project: makeProject({ name: "Another cut" }),
      }).hash,
      compileTimelineSpec({
        ...baseInput,
        project: makeProject({
          typography: { ...DEFAULT_PROJECT.typography, scale: 1.1 },
        }),
      }).hash,
      compileTimelineSpec({
        ...baseInput,
        project: makeProject({
          typography: { ...DEFAULT_PROJECT.typography, uppercase: false },
        }),
      }).hash,
      compileTimelineSpec({
        ...baseInput,
        project: makeProject({
          palette: { ...DEFAULT_PROJECT.palette, accent: "#ff0000" },
        }),
      }).hash,
      compileTimelineSpec({
        ...baseInput,
        project: makeProject({
          output: { ...DEFAULT_PROJECT.output, fps: 60 },
        }),
      }).hash,
      compileTimelineSpec({
        ...baseInput,
        source: makeSource({ fileName: "take-05.mp4" }),
      }).hash,
      compileTimelineSpec({
        ...baseInput,
        source: makeSource({ durationMs: 12_001 }),
      }).hash,
      compileTimelineSpec({
        ...baseInput,
        phrases: [{ ...PHRASES[0], word: "count" }, PHRASES[1]],
      }).hash,
    ];

    for (const hash of variants) {
      expect(hash).not.toBe(base);
    }
  });

  it("includes an optional local path and source fps when supplied", () => {
    const withPath = compileTimelineSpec({
      ...baseInput,
      source: makeSource({ path: "/Users/sam/clips/take-04.mp4", fps: 29.97 }),
    });
    expect(withPath.source.path).toBe("/Users/sam/clips/take-04.mp4");
    expect(withPath.source.fps).toBe(29.97);

    const withoutPath = compileTimelineSpec(baseInput);
    expect(withoutPath.source.path).toBeUndefined();
    expect(withoutPath.source.fps).toBeUndefined();
    expect(withPath.hash).not.toBe(withoutPath.hash);
  });
});

describe("planTimelineFromTranscript", () => {
  it("plans Billboard phrases and compiles them in one step", () => {
    const transcript: Transcript = {
      language: "en",
      model: "base",
      segments: [
        {
          id: "s1",
          text: "Set your words in lights.",
          startMs: 0,
          endMs: 1500,
          words: [
            { text: "Set", startMs: 0, endMs: 200 },
            { text: "your", startMs: 200, endMs: 400 },
            { text: "words", startMs: 400, endMs: 700 },
            { text: "in", startMs: 700, endMs: 800 },
            { text: "lights.", startMs: 800, endMs: 1200 },
          ],
        },
        {
          id: "s2",
          text: "Make every word count.",
          startMs: 1500,
          endMs: 3000,
          words: [
            { text: "Make", startMs: 1500, endMs: 1700 },
            { text: "every", startMs: 1700, endMs: 1900 },
            { text: "word", startMs: 1900, endMs: 2100 },
            { text: "count.", startMs: 2100, endMs: 2400 },
          ],
        },
      ],
    };

    const spec = planTimelineFromTranscript({
      project: makeProject({ name: "Product launch" }),
      source: makeSource({ durationMs: 3000 }),
      transcript,
      recipe: BILLBOARD_RECIPE,
    });

    expect(spec.projectName).toBe("Product launch");
    expect(spec.phrases.map((phrase) => phrase.word)).toEqual(["lights", "count"]);
    expect(spec.phrases.map((phrase) => [phrase.startMs, phrase.endMs])).toEqual([
      [0, 1200],
      [1500, 2400],
    ]);
    expect(spec.hash).toMatch(/^[0-9a-f]{16}$/);
  });
});

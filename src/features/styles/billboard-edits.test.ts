import { describe, expect, it } from "vitest";
import type { SourceDescriptor, Transcript } from "@/features/rendering/contracts";
import { DEFAULT_PROJECT } from "@/features/studio/constants";
import {
  BILLBOARD_DEFAULTS,
  BILLBOARD_RECIPE,
  MAX_CAPTION_CHARS,
  MAX_EMPHASIS_WORDS,
  applyPhraseEdits,
  extractCaptionTokens,
  planTranscriptPhrases,
} from "./billboard";

const transcript: Transcript = {
  language: "en",
  model: "tiny.en-q5_1",
  segments: [
    {
      id: "segment-01",
      text: "Make every word count. Cut with Zetta.",
      startMs: 200,
      endMs: 4000,
      words: [
        { text: "Make", startMs: 200, endMs: 400 },
        { text: "every", startMs: 400, endMs: 600 },
        { text: "word", startMs: 600, endMs: 900 },
        { text: "count.", startMs: 900, endMs: 1200 },
        { text: "Cut", startMs: 2000, endMs: 2200 },
        { text: "with", startMs: 2200, endMs: 2400 },
        { text: "Zetta.", startMs: 2400, endMs: 3000 },
      ],
    },
  ],
};

const source: SourceDescriptor = {
  kind: "local-file",
  fileName: "clip.mp4",
  sizeBytes: 1024,
  mimeType: "video/mp4",
  durationMs: 4000,
  width: 1080,
  height: 1920,
};

const output = {
  ...DEFAULT_PROJECT.output,
  width: 1080,
  height: 1920,
  videoCodec: "h264" as const,
  audioCodec: "aac" as const,
};

describe("applyPhraseEdits", () => {
  it("changes caption text and optional emphasis while preserving ids and timing", () => {
    const base = planTranscriptPhrases(transcript, 4000);
    const edited = applyPhraseEdits(base, {
      "phrase-01": { text: "Make every moment count", emphasis: ["moment"] },
    });

    expect(base[0].caption).toBe("Make every word count.");
    expect(edited[0]).toMatchObject({
      id: "phrase-01",
      startMs: 200,
      endMs: 1200,
      word: "moment",
      lead: "Make every moment count",
      caption: "Make every moment count",
      emphasis: ["moment"],
    });
    expect(edited[1]).toEqual(base[1]);
  });

  it("ignores invalid emphasis, falls back to the generated caption and removes old emphasis", () => {
    const base = planTranscriptPhrases(transcript, 4000);
    const edited = applyPhraseEdits(base, {
      "phrase-01": { text: "   ", emphasis: ["missing"] },
      "phrase-02": { emphasis: ["with"] },
    });

    expect(edited[0].caption).toBe(base[0].caption);
    expect(edited[0].word).toBe(base[0].word);
    expect(edited[0].emphasis).toBeUndefined();
    expect(edited[1].word).toBe("with");
    expect(edited[1].emphasis).toEqual(["with"]);
    expect(edited[1].startMs).toBe(base[1].startMs);
  });

  it("caps caption length and emphasis count and dedupes emphasis case-insensitively", () => {
    const base = planTranscriptPhrases(transcript, 4000);
    const longCaption = `One two three ${"word ".repeat(40)}`;
    const [edited] = applyPhraseEdits(base, {
      "phrase-01": {
        text: longCaption,
        emphasis: ["ONE", "one", "two", "three", "four", "five"],
      },
    });

    expect(edited.caption.length).toBeLessThanOrEqual(MAX_CAPTION_CHARS);
    expect(edited.emphasis?.length).toBeLessThanOrEqual(MAX_EMPHASIS_WORDS);
    expect(edited.emphasis?.slice(0, 2)).toEqual(["ONE", "two"]);
  });

  it("does not mutate the generated phrases", () => {
    const base = planTranscriptPhrases(transcript, 4000);
    const snapshot = structuredClone(base);
    applyPhraseEdits(base, { "phrase-01": { text: "Changed", emphasis: ["Changed"] } });
    expect(base).toEqual(snapshot);
  });
});

describe("extractCaptionTokens", () => {
  it("returns distinct tokens without edge punctuation, in caption order", () => {
    expect(extractCaptionTokens("Run, don't run! It’s Zetta.")).toEqual([
      "Run",
      "don't",
      "It’s",
      "Zetta",
    ]);
    expect(extractCaptionTokens("   ...  ")).toEqual([]);
  });
});

describe("Billboard recipe ownership", () => {
  it("owns structured defaults and treatment metadata", () => {
    expect(BILLBOARD_RECIPE.manifest.defaults).toEqual({
      typography: BILLBOARD_DEFAULTS.typography,
      palette: BILLBOARD_DEFAULTS.palette,
      output: BILLBOARD_DEFAULTS.output,
    });
    expect(BILLBOARD_RECIPE.manifest.treatment).toEqual({
      wordPlacement: "behind-speaker-center",
      captionPlacement: "lower-edge",
      captionStyle: "lead-line",
      motion: "slow-camera-push",
    });
  });

  it("applies project phrase overrides through the recipe contract", () => {
    const phrases = BILLBOARD_RECIPE.buildPhrases({
      source,
      transcript,
      project: {
        ...DEFAULT_PROJECT,
        phraseEdits: { "phrase-02": { emphasis: ["Zetta"] } },
      },
      output,
    });

    expect(phrases[1]).toMatchObject({ id: "phrase-02", word: "Zetta", emphasis: ["Zetta"] });
    expect(phrases[1].startMs).toBe(2000);
    expect(phrases[1].endMs).toBe(3000);
  });
});

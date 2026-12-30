import { describe, expect, it } from "vitest";
import type { Transcript } from "@/features/rendering/contracts";
import { DEFAULT_PROJECT } from "./constants";
import {
  countTranscriptWords,
  resolveStudioPhrases,
  transcriptPlainText,
  videoSourceKey,
} from "./phrases";

const transcript: Transcript = {
  language: "en",
  model: "tiny.en-q5_1",
  segments: [
    {
      id: "segment-01",
      text: "Hello there. Cut with Zetta.",
      startMs: 100,
      endMs: 3200,
      words: [
        { text: "Hello", startMs: 100, endMs: 400 },
        { text: "there.", startMs: 400, endMs: 700 },
        { text: "Cut", startMs: 1500, endMs: 1800 },
        { text: "with", startMs: 1800, endMs: 2100 },
        { text: "Zetta.", startMs: 2100, endMs: 3200 },
      ],
    },
  ],
};

describe("videoSourceKey", () => {
  it("identifies a file by name, byte size and lastModified", () => {
    expect(
      videoSourceKey({ name: "clip.webm", size: 684_000, lastModified: 1_700_000_000_000 }),
    ).toBe("clip.webm:684000:1700000000000");
  });
});

describe("transcript helpers", () => {
  it("counts words and flattens plain transcript text", () => {
    expect(countTranscriptWords(transcript)).toBe(5);
    expect(transcriptPlainText(transcript)).toBe("Hello there. Cut with Zetta.");
  });
});

describe("resolveStudioPhrases", () => {
  it("uses generated transcript phrases with real timing in auto mode", () => {
    const resolved = resolveStudioPhrases(
      { ...DEFAULT_PROJECT, transcript, transcriptSource: { key: "k", fileName: "clip.webm" } },
      { hasClip: true, durationMs: 4000 },
    );

    expect(resolved.source).toBe("generated");
    expect(resolved.phrases.map((phrase) => phrase.caption)).toEqual([
      "Hello there.",
      "Cut with Zetta.",
    ]);
    expect(resolved.phrases.map((phrase) => phrase.startMs)).toEqual([100, 1500]);
    expect(resolved.editCount).toBe(0);
  });

  it("keeps real transcript timestamps when no clip is loaded", () => {
    const resolved = resolveStudioPhrases(
      { ...DEFAULT_PROJECT, transcript, transcriptSource: { key: "k", fileName: "clip.webm" } },
      { hasClip: false, durationMs: 0 },
    );
    expect(resolved.source).toBe("generated");
    expect(resolved.phrases[1].endMs).toBe(3200);
  });

  it("applies stored overrides without changing timing and counts them", () => {
    const resolved = resolveStudioPhrases(
      {
        ...DEFAULT_PROJECT,
        transcript,
        phraseEdits: {
          "phrase-01": { text: "Hello world", emphasis: ["world"] },
          "phrase-99": { text: "ignored" },
        },
      },
      { hasClip: true, durationMs: 4000 },
    );

    expect(resolved.editCount).toBe(1);
    expect(resolved.phrases[0]).toMatchObject({
      id: "phrase-01",
      caption: "Hello world",
      word: "world",
      startMs: 100,
      endMs: 700,
    });
  });

  it("uses the manual sheet in manual mode and when no generated phrases exist", () => {
    const manual = resolveStudioPhrases(
      {
        ...DEFAULT_PROJECT,
        transcript,
        phraseMode: "manual",
        script: "One line\nSecond line",
      },
      { hasClip: true, durationMs: 4000 },
    );
    expect(manual.source).toBe("manual");
    expect(manual.phrases.map((phrase) => phrase.caption)).toEqual(["One line", "Second line"]);
    expect(manual.phrases.map((phrase) => [phrase.startMs, phrase.endMs])).toEqual([
      [0, 2000],
      [2000, 4000],
    ]);

    const fallback = resolveStudioPhrases(
      { ...DEFAULT_PROJECT, script: "Manual fallback" },
      { hasClip: true, durationMs: 3000 },
    );
    expect(fallback.source).toBe("manual");
    expect(fallback.phrases[0].caption).toBe("Manual fallback");

    const empty = resolveStudioPhrases(DEFAULT_PROJECT);
    expect(empty).toEqual({ phrases: [], source: null, editCount: 0 });
  });

  it("returns no phrases in manual mode when the sheet is empty even if auto phrases exist", () => {
    const resolved = resolveStudioPhrases(
      { ...DEFAULT_PROJECT, transcript, phraseMode: "manual", script: "" },
      { hasClip: true, durationMs: 4000 },
    );
    expect(resolved.source).toBeNull();
    expect(resolved.phrases).toEqual([]);
  });
});

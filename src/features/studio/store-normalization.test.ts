import { describe, expect, it } from "vitest";
import { DEFAULT_PROJECT, MAX_SCRIPT_CHARS } from "./constants";
import {
  normalizePhraseEdit,
  normalizePhraseEdits,
  normalizeProject,
  normalizeTranscript,
  normalizeTranscriptSource,
} from "./store";

const validTranscriptJson = {
  language: "en",
  model: "tiny.en-q5_1",
  segments: [
    {
      id: "segment-01",
      text: "Hello world.",
      startMs: 100,
      endMs: 900,
      words: [
        { text: "Hello", startMs: 100, endMs: 400, confidence: 0.9 },
        { text: "world.", startMs: 400, endMs: 900, confidence: 1.2 },
        { text: "   ", startMs: 900, endMs: 950 },
        { text: "bad", startMs: -1, endMs: 100 },
      ],
    },
    { id: "bad", text: "", startMs: 0, endMs: 10, words: [] },
    { id: "bad2", text: "No timing", words: [] },
  ],
};

describe("transcript normalization", () => {
  it("keeps valid transcript segments/words and drops malformed entries", () => {
    const transcript = normalizeTranscript(validTranscriptJson);
    expect(transcript).toEqual({
      language: "en",
      model: "tiny.en-q5_1",
      segments: [
        {
          id: "segment-01",
          text: "Hello world.",
          startMs: 100,
          endMs: 900,
          words: [
            { text: "Hello", startMs: 100, endMs: 400, confidence: 0.9 },
            { text: "world.", startMs: 400, endMs: 900 },
          ],
        },
      ],
    });
  });

  it("returns null for malformed transcripts", () => {
    expect(normalizeTranscript(null)).toBeNull();
    expect(normalizeTranscript({ segments: "nope" })).toBeNull();
    expect(normalizeTranscript({ segments: [{ text: "bad" }] })).toBeNull();
  });

  it("validates transcript sources", () => {
    expect(normalizeTranscriptSource({ key: "clip.mp4:10:20", fileName: "clip.mp4" })).toEqual({
      key: "clip.mp4:10:20",
      fileName: "clip.mp4",
    });
    expect(normalizeTranscriptSource({ key: "", fileName: "clip.mp4" })).toBeNull();
    expect(normalizeTranscriptSource({ key: "x", fileName: 4 })).toBeNull();
  });
});

describe("phrase edit normalization", () => {
  it("collapses/caps caption text and dedupes/caps emphasis tokens", () => {
    expect(
      normalizePhraseEdit({
        text: "  Make   every word count  ",
        emphasis: ["make", "MAKE", " *word* ", "count", "five", "six"],
      }),
    ).toEqual({
      text: "Make every word count",
      emphasis: ["make", "word", "count", "five"],
    });

    const long = normalizePhraseEdit({ text: "a".repeat(300) });
    expect(long?.text).toHaveLength(96);
    expect(normalizePhraseEdit({ text: "   ", emphasis: [] })).toBeNull();
    expect(normalizePhraseEdit("not an object")).toBeNull();
  });

  it("only keeps phrase ids in the expected format", () => {
    expect(
      normalizePhraseEdits({
        "phrase-01": { text: "Edited" },
        "bad-id": { text: "Dropped" },
        "phrase-02": { emphasis: [] },
      }),
    ).toEqual({ "phrase-01": { text: "Edited" } });
  });
});

describe("normalizeProject with transcript state", () => {
  it("adds new transcript defaults to older persisted drafts", () => {
    const project = normalizeProject({
      version: 1,
      name: "Old draft",
      script: "Manual line",
    });
    expect(project.transcript).toBeNull();
    expect(project.transcriptSource).toBeNull();
    expect(project.phraseEdits).toEqual({});
    expect(project.phraseMode).toBe("auto");
    expect(project.script).toBe("Manual line");
  });

  it("keeps a matching transcript, source, overrides and manual mode", () => {
    const project = normalizeProject({
      ...DEFAULT_PROJECT,
      transcript: validTranscriptJson,
      transcriptSource: { key: "clip.mp4:10:20", fileName: "clip.mp4" },
      phraseEdits: { "phrase-01": { text: "Edited caption", emphasis: ["Edited"] } },
      phraseMode: "manual",
      script: "Manual " + "x".repeat(MAX_SCRIPT_CHARS + 10),
    });

    expect(project.transcript?.segments).toHaveLength(1);
    expect(project.transcriptSource).toEqual({ key: "clip.mp4:10:20", fileName: "clip.mp4" });
    expect(project.phraseEdits).toEqual({
      "phrase-01": { text: "Edited caption", emphasis: ["Edited"] },
    });
    expect(project.phraseMode).toBe("manual");
    expect(project.script).toHaveLength(MAX_SCRIPT_CHARS);
  });

  it("drops transcript-bound fields when the transcript is invalid", () => {
    const project = normalizeProject({
      ...DEFAULT_PROJECT,
      transcript: { broken: true },
      transcriptSource: { key: "clip.mp4:10:20", fileName: "clip.mp4" },
      phraseEdits: { "phrase-01": { text: "Orphan edit" } },
      phraseMode: "nonsense",
    });

    expect(project.transcript).toBeNull();
    expect(project.transcriptSource).toBeNull();
    expect(project.phraseEdits).toEqual({});
    expect(project.phraseMode).toBe("auto");
  });
});

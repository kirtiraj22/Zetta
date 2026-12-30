import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { planTranscriptPhrases } from "@/features/styles/billboard";
import { parseWhisperCliJson, WhisperTranscriptParseError } from "./whisper-json";

const jfkJson = readFileSync(
  new URL("./__fixtures__/jfk.whisper.json", import.meta.url),
  "utf8",
);

function wordCount(result: ReturnType<typeof parseWhisperCliJson>): number {
  return result.segments.reduce((sum, segment) => sum + segment.words.length, 0);
}

describe("parseWhisperCliJson real fixture", () => {
  it("recovers real word-level timestamps from whisper-cli full JSON", () => {
    const transcript = parseWhisperCliJson(jfkJson, { model: "tiny.en-q5_1" });

    expect(transcript.language).toBe("en");
    expect(transcript.model).toBe("tiny.en-q5_1");
    expect(wordCount(transcript)).toBe(22);
    expect(transcript.segments.length).toBeGreaterThan(1);

    const words = transcript.segments.flatMap((segment) => segment.words);
    expect(words.map((word) => word.text).join(" ")).toBe(
      "and so my fellow Americans ask not what your country can do for you ask what you can do for your country",
    );
    // Token offsets are real word timings; segment offsets run to the next word.
    expect(words[0]).toMatchObject({ text: "and", startMs: 320, endMs: 430 });
    expect(words[2]).toMatchObject({ text: "my", startMs: 720, endMs: 970 });
    // The trailing [_TT_524] control token is filtered, and the last word ends
    // at its token end (10350 ms), not the segment's 10480 ms.
    expect(words[words.length - 1]).toMatchObject({
      text: "country",
      startMs: 9990,
      endMs: 10350,
    });
    expect(words.some((word) => /\[_/.test(word.text))).toBe(false);
    expect(words.every((word) => word.endMs >= word.startMs)).toBe(true);
    expect(words.every((word) => word.confidence !== undefined)).toBe(true);
  });

  it("feeds the real timestamps into the Billboard phrase planner", () => {
    const transcript = parseWhisperCliJson(jfkJson, { model: "tiny.en-q5_1" });
    const phrases = planTranscriptPhrases(transcript, 11_000);

    expect(phrases).toHaveLength(5);
    expect(phrases[0]).toMatchObject({
      id: "phrase-01",
      caption: "and so my fellow Americans",
      word: "Americans",
      startMs: 320,
      endMs: 2120,
    });
    expect(phrases[phrases.length - 1]).toMatchObject({
      caption: "can do for your country",
      startMs: 9000,
      endMs: 10350,
    });
    // Phrase starts follow speech pauses, not an even split of the clip.
    expect(phrases.map((phrase) => phrase.startMs)).toEqual([320, 3290, 5410, 6880, 9000]);
    expect(new Set(phrases.map((phrase) => phrase.endMs - phrase.startMs)).size).toBeGreaterThan(1);
  });
});

describe("parseWhisperCliJson edge cases", () => {
  it("filters control tokens, attaches punctuation and prefers token offsets", () => {
    const raw = JSON.stringify({
      result: { language: "en" },
      transcription: [
        {
          offsets: { from: 0, to: 0 },
          text: "",
          tokens: [{ text: "[_BEG_]", offsets: { from: 0, to: 0 }, p: 0.5 }],
        },
        {
          offsets: { from: 0, to: 500 },
          text: " Hello",
          tokens: [{ text: " Hello", offsets: { from: 0, to: 400 }, p: 0.9 }],
        },
        {
          offsets: { from: 400, to: 900 },
          text: " world",
          tokens: [{ text: " world", offsets: { from: 400, to: 700 }, p: 0.8 }],
        },
        {
          offsets: { from: 700, to: 900 },
          text: ".",
          tokens: [{ text: ".", offsets: { from: 700, to: 900 }, p: 0.7 }],
        },
        {
          offsets: { from: 1000, to: 1500 },
          text: "Again",
          tokens: [],
        },
      ],
    });

    const transcript = parseWhisperCliJson(raw, {
      model: "tiny.en",
      languageFallback: "en",
    });

    expect(transcript.segments).toHaveLength(2);
    expect(transcript.segments[0].text).toBe("Hello world.");
    expect(transcript.segments[0].words).toEqual([
      { text: "Hello", startMs: 0, endMs: 400, confidence: 0.9 },
      { text: "world.", startMs: 400, endMs: 900, confidence: 0.8 },
    ]);
    expect(transcript.segments[1].words).toEqual([
      { text: "Again", startMs: 1000, endMs: 1500 },
    ]);
  });

  it("distributes multi-word entries and falls back to the language option", () => {
    const raw = JSON.stringify({
      transcription: [
        {
          offsets: { from: 2000, to: 3000 },
          text: "two words",
          tokens: [],
        },
      ],
    });
    const transcript = parseWhisperCliJson(raw, {
      model: "custom",
      languageFallback: "fr",
    });

    expect(transcript.language).toBe("fr");
    expect(transcript.segments[0].words).toEqual([
      { text: "two", startMs: 2000, endMs: 2500 },
      { text: "words", startMs: 2500, endMs: 3000 },
    ]);
  });

  it("groups long pauses into new segments and drops entries without timing", () => {
    const raw = JSON.stringify({
      result: { language: "en" },
      transcription: [
        { text: "First", offsets: { from: 0, to: 200 } },
        { text: "second", offsets: { from: 200, to: 400 } },
        { text: "later", offsets: { from: 2000, to: 2200 } },
        { text: "missing timing" },
        { text: "!!!", offsets: { from: 2200, to: 2300 } },
      ],
    });
    const transcript = parseWhisperCliJson(raw, { model: "tiny" });
    expect(transcript.segments.map((segment) => segment.text)).toEqual([
      "First second",
      "later!!!",
    ]);
  });

  it("returns an empty transcript for no entries", () => {
    const transcript = parseWhisperCliJson(
      JSON.stringify({ result: { language: "de" }, transcription: [] }),
      { model: "tiny" },
    );
    expect(transcript).toEqual({ language: "de", model: "tiny", segments: [] });
  });

  it("throws clear errors for malformed or structurally wrong JSON", () => {
    expect(() => parseWhisperCliJson("{not json", { model: "tiny" })).toThrow(
      WhisperTranscriptParseError,
    );
    expect(() => parseWhisperCliJson("{}", { model: "tiny" })).toThrow(
      /missing a transcription list/,
    );
    expect(() => parseWhisperCliJson("[]", { model: "tiny" })).toThrow(
      WhisperTranscriptParseError,
    );
  });
});

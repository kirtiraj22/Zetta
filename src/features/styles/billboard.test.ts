import { describe, expect, it } from "vitest";
import type { SourceDescriptor, Transcript } from "@/features/rendering/contracts";
import { DEFAULT_PROJECT, MAX_SCRIPT_CHARS } from "@/features/studio/constants";
import {
  BILLBOARD_RECIPE,
  BILLBOARD_SCRIPT_EXAMPLE,
  planScriptPhrases,
  planTranscriptPhrases,
  parseScriptLines,
  chooseLeadWord,
} from "./billboard";
import { getStyleRecipe, STYLE_RECIPES } from "./index";

function makeSource(durationMs = 10_000): SourceDescriptor {
  return {
    kind: "local-file",
    fileName: "take.mp4",
    sizeBytes: 1024,
    mimeType: "video/mp4",
    durationMs,
    width: 1080,
    height: 1920,
  };
}

function wordsToSegment(id: string, words: readonly [string, number, number][]): Transcript["segments"][number] {
  return {
    id,
    text: words.map(([text]) => text).join(" "),
    startMs: words[0]?.[1] ?? 0,
    endMs: words[words.length - 1]?.[2] ?? 0,
    words: words.map(([text, startMs, endMs]) => ({ text, startMs, endMs })),
  };
}

describe("parseScriptLines", () => {
  it("keeps one phrase per non-empty line and strips emphasis markers", () => {
    const lines = parseScriptLines(
      ["Make every *word* count", "   ", "!!!", "  Quiet   line  ", "*Bold* move"].join("\n"),
    );

    expect(lines).toEqual([
      { text: "Make every word count", emphasis: ["word"] },
      { text: "Quiet line", emphasis: [] },
      { text: "Bold move", emphasis: ["Bold"] },
    ]);
  });

  it("collects multiple emphasis words once, in order", () => {
    const [line] = parseScriptLines("*Make* every *word* count *WORD*");
    expect(line).toEqual({
      text: "Make every word count WORD",
      emphasis: ["Make", "word"],
    });
  });

  it("ignores unmatched asterisks and truncates long lines", () => {
    const [line] = parseScriptLines(`*unclosed ${"a".repeat(200)}`);
    expect(line?.text.length).toBeLessThanOrEqual(96);
    expect(line?.text.endsWith("…")).toBe(true);
    expect(line?.emphasis).toEqual([]);
  });

  it("caps the sheet at 24 phrases and the raw script length", () => {
    const many = Array.from({ length: 40 }, (_, index) => `Line ${index + 1}`).join("\n");
    expect(parseScriptLines(many)).toHaveLength(24);

    const oversized = Array.from({ length: 300 }, () => "word").join(" ");
    expect(oversized.length).toBeGreaterThan(MAX_SCRIPT_CHARS);
    const lines = parseScriptLines(oversized);
    expect(lines).toHaveLength(1);
    expect(lines[0].text.length).toBeLessThanOrEqual(96);
  });
});

describe("chooseLeadWord", () => {
  it("prefers the longest emphasised word that appears in the caption", () => {
    expect(chooseLeadWord("Make every word count", ["word"])).toBe("word");
    expect(chooseLeadWord("Cut *it* with *Zetta*", ["it", "Zetta"])).toBe("Zetta");
    expect(chooseLeadWord("Cut with Zetta", ["nowhere"])).toBe("Zetta");
  });

  it("falls back to the longest non-stop word, tying on the earliest", () => {
    expect(chooseLeadWord("Design is how it works")).toBe("Design");
    expect(chooseLeadWord("Clear loud tone")).toBe("Clear");
    expect(chooseLeadWord("It is what it is")).toBe("what");
  });

  it("strips punctuation and handles empty input", () => {
    expect(chooseLeadWord("Run, don't walk!")).toBe("don't");
    expect(chooseLeadWord("!!!")).toBe("");
    expect(chooseLeadWord("Only", ["Only"])).toBe("Only");
  });
});

describe("planScriptPhrases", () => {
  it("returns no phrases for an empty or punctuation-only sheet", () => {
    expect(planScriptPhrases("", 8000)).toEqual([]);
    expect(planScriptPhrases(" ... \n !!! ", 8000)).toEqual([]);
  });

  it("spreads lines evenly across the clip with rounded boundaries", () => {
    const phrases = planScriptPhrases(BILLBOARD_SCRIPT_EXAMPLE, 6000);

    expect(phrases).toHaveLength(3);
    expect(phrases.map((phrase) => [phrase.startMs, phrase.endMs])).toEqual([
      [0, 2000],
      [2000, 4000],
      [4000, 6000],
    ]);
    expect(phrases.map((phrase) => phrase.word)).toEqual(["word", "works", "Zetta"]);
    expect(phrases.map((phrase) => phrase.emphasis)).toEqual([["word"], ["works"], ["Zetta"]]);
    expect(phrases[0].caption).toBe("Make every word count");
    expect(phrases[0].lead).toBe("Make every word count");
    expect(phrases[0].id).toBe("phrase-01");
  });

  it("covers the full duration even when the split is uneven", () => {
    const phrases = planScriptPhrases("One\nTwo\nThree", 10_000);
    expect(phrases[0].startMs).toBe(0);
    expect(phrases[phrases.length - 1].endMs).toBe(10_000);
    expect(phrases.map((phrase) => phrase.startMs)).toEqual([0, 3333, 6667]);
  });

  it("plans words without timing when duration is zero", () => {
    const phrases = planScriptPhrases("Make every *word* count\nCut with Zetta", 0);
    expect(phrases).toHaveLength(2);
    expect(phrases.every((phrase) => phrase.startMs === 0 && phrase.endMs === 0)).toBe(true);
    expect(phrases.map((phrase) => phrase.word)).toEqual(["word", "Zetta"]);
  });
});

describe("planTranscriptPhrases", () => {
  it("splits on sentence-ending punctuation", () => {
    const transcript: Transcript = {
      language: "en",
      model: "tiny",
      segments: [
        wordsToSegment("s1", [
          ["Make", 0, 200],
          ["every", 200, 400],
          ["word.", 400, 600],
          ["Count", 800, 1000],
          ["it", 1000, 1200],
        ]),
      ],
    };

    const phrases = planTranscriptPhrases(transcript, 5000);
    expect(phrases.map((phrase) => phrase.caption)).toEqual(["Make every word.", "Count it"]);
    expect(phrases.map((phrase) => [phrase.startMs, phrase.endMs])).toEqual([
      [0, 600],
      [800, 1200],
    ]);
    expect(phrases.map((phrase) => phrase.word)).toEqual(["Make", "Count"]);
  });

  it("caps a phrase at five words and strips spaces before punctuation", () => {
    const transcript: Transcript = {
      language: "en",
      model: "tiny",
      segments: [
        wordsToSegment("s1", [
          ["One", 0, 100],
          ["two", 100, 200],
          ["three,", 200, 300],
          ["four", 300, 400],
          ["five", 400, 500],
          ["six", 500, 600],
          ["seven", 600, 700],
        ]),
      ],
    };

    const phrases = planTranscriptPhrases(transcript);
    expect(phrases.map((phrase) => phrase.caption)).toEqual(["One two three, four five", "six seven"]);
    expect(phrases.map((phrase) => [phrase.startMs, phrase.endMs])).toEqual([
      [0, 500],
      [500, 700],
    ]);
  });

  it("splits on pauses longer than 700 ms and keeps the gap between phrases", () => {
    const transcript: Transcript = {
      language: "en",
      model: "tiny",
      segments: [
        wordsToSegment("s1", [
          ["Hold", 0, 300],
          ["on", 400, 600],
          ["now", 1500, 1800],
        ]),
      ],
    };

    const phrases = planTranscriptPhrases(transcript);
    expect(phrases.map((phrase) => phrase.caption)).toEqual(["Hold on", "now"]);
    expect(phrases.map((phrase) => [phrase.startMs, phrase.endMs])).toEqual([
      [0, 600],
      [1500, 1800],
    ]);
  });

  it("splits a phrase that would exceed three seconds", () => {
    const transcript: Transcript = {
      language: "en",
      model: "tiny",
      segments: [
        wordsToSegment("s1", [
          ["Slow", 0, 800],
          ["steady", 800, 1600],
          ["talking", 1600, 2400],
          ["continues", 2400, 3200],
        ]),
      ],
    };

    const phrases = planTranscriptPhrases(transcript);
    expect(phrases.map((phrase) => phrase.caption)).toEqual(["Slow steady talking", "continues"]);
    expect(phrases.map((phrase) => [phrase.startMs, phrase.endMs])).toEqual([
      [0, 2400],
      [2400, 3200],
    ]);
  });

  it("distributes timings when a segment has text but no word timestamps", () => {
    const transcript: Transcript = {
      language: "en",
      model: "tiny",
      segments: [
        { id: "s1", text: "Hello there friend", startMs: 0, endMs: 2000, words: [] },
      ],
    };

    const phrases = planTranscriptPhrases(transcript, 10_000);
    expect(phrases).toHaveLength(1);
    expect(phrases[0].caption).toBe("Hello there friend");
    expect(phrases[0].word).toBe("friend");
    expect(phrases[0].startMs).toBe(0);
    expect(phrases[0].endMs).toBe(2000);
  });

  it("clamps phrase bounds to the known source duration", () => {
    const transcript: Transcript = {
      language: "en",
      model: "tiny",
      segments: [
        wordsToSegment("s1", [
          ["Start", 0, 500],
          ["late.", 4000, 4500],
        ]),
        wordsToSegment("s2", [["Beyond", 6000, 6500]]),
      ],
    };

    const phrases = planTranscriptPhrases(transcript, 5000);
    expect(phrases.map((phrase) => [phrase.startMs, phrase.endMs])).toEqual([
      [0, 500],
      [4000, 4500],
      [5000, 5000],
    ]);
  });

  it("skips empty segments and returns no phrases", () => {
    const transcript: Transcript = {
      language: "en",
      model: "tiny",
      segments: [{ id: "s1", text: " !!! ", startMs: 0, endMs: 100, words: [] }],
    };
    expect(planTranscriptPhrases(transcript)).toEqual([]);
  });

  it("is deterministic across repeated runs", () => {
    const transcript: Transcript = {
      language: "en",
      model: "tiny",
      segments: [
        wordsToSegment("s1", [
          ["Every", 0, 200],
          ["render", 200, 500],
          ["should", 500, 700],
          ["be", 700, 800],
          ["predictable.", 800, 1200],
        ]),
      ],
    };
    expect(planTranscriptPhrases(transcript, 8000)).toEqual(
      planTranscriptPhrases(transcript, 8000),
    );
  });
});

describe("Billboard recipe and registry", () => {
  it("exposes a live manifest matching the default draft", () => {
    expect(BILLBOARD_RECIPE.manifest).toMatchObject({
      id: "billboard",
      version: 2,
      status: "live",
    });
    expect(BILLBOARD_RECIPE.manifest.defaults.typography).toEqual(DEFAULT_PROJECT.typography);
    expect(BILLBOARD_RECIPE.manifest.defaults.palette).toEqual(DEFAULT_PROJECT.palette);
    expect(BILLBOARD_RECIPE.manifest.defaults.output).toEqual(DEFAULT_PROJECT.output);
  });

  it("plans phrases from a transcript through the recipe contract", () => {
    const transcript: Transcript = {
      language: "en",
      model: "tiny",
      segments: [
        wordsToSegment("s1", [
          ["Set", 0, 200],
          ["your", 200, 400],
          ["words", 400, 700],
          ["in", 700, 800],
          ["lights.", 800, 1200],
        ]),
      ],
    };
    const source = makeSource(9000);
    const phrases = BILLBOARD_RECIPE.buildPhrases({
      source,
      transcript,
      project: DEFAULT_PROJECT,
      output: {
        ...DEFAULT_PROJECT.output,
        width: 1080,
        height: 1920,
        videoCodec: "h264",
        audioCodec: "aac",
      },
    });

    expect(phrases).toHaveLength(1);
    expect(phrases[0].word).toBe("lights");
    expect(phrases[0].caption).toBe("Set your words in lights.");
  });

  it("registers all twelve live recipes in the catalog", () => {
    expect(Object.keys(STYLE_RECIPES)).toEqual([
      "billboard",
      "eclipse",
      "layercut",
      "afterglow",
      "gridlock",
      "documentary",
      "newsprint",
      "sketchbook",
      "cinematic",
      "retro",
      "explainer",
      "minimal",
    ]);
    expect(getStyleRecipe("billboard")).toBe(BILLBOARD_RECIPE);
    for (const id of [
      "billboard",
      "eclipse",
      "layercut",
      "afterglow",
      "gridlock",
      "documentary",
      "newsprint",
      "sketchbook",
      "cinematic",
      "retro",
      "explainer",
      "minimal",
    ] as const) {
      expect(getStyleRecipe(id).manifest.id).toBe(id);
      expect(getStyleRecipe(id).manifest.status).toBe("live");
    }
  });
});

import { describe, expect, it } from "vitest";
import type { Transcript } from "@/features/rendering/contracts";
import {
  AUTO_REEL_FPS,
  AUTO_REEL_HEIGHT,
  AUTO_REEL_WIDTH,
  type AutoReelBeatMap,
} from "./contracts";
import {
  analyzeBeatPcm,
  beatSummary,
  nearestBeatMs,
  pcm16ToFloat32,
} from "./beat-detect";
import {
  buildSpeechTimeline,
  mapOutputToSource,
  planNarrative,
  readNarrativeTranscript,
  sourceTrimsForOutputRange,
} from "./narrative";
import {
  buildAutoReelPlan,
  describePlanDecision,
  summarizeAutoReelPlan,
} from "./planner";
import { buildAutoReelAss } from "./ass";

function makeTranscript(sentences: readonly string[], stepMs = 250): Transcript {
  let cursor = 0;
  const segments = sentences.map((text, sentenceIndex) => {
    const tokens = text.trim().split(/\s+/).filter(Boolean);
    const words = tokens.map((token) => {
      const startMs = cursor;
      const endMs = startMs + stepMs;
      cursor = endMs + 35;
      return { text: token, startMs, endMs };
    });
    const startMs = words[0]?.startMs ?? 0;
    const endMs = words.at(-1)?.endMs ?? startMs;
    cursor = endMs + 520;
    return {
      id: `segment-${sentenceIndex + 1}`,
      text,
      startMs,
      endMs,
      words,
    };
  });
  return { language: "en", model: "fixture", segments };
}

const STORY = makeTranscript([
  "Good teachers bring out the best in students.",
  "My name is Asha, and I am a proud member of the science club for three years.",
  "My curiosity in physics and mathematics gradually increased my understanding and confidence.",
  "I managed to score 87 percent in my final exam.",
  "It helped me a lot and I believe my thinking ability improved.",
]);

const BEAT_MAP: AutoReelBeatMap = {
  source: "music",
  bpm: 120,
  beatMs: 500,
  beatsMs: Array.from({ length: 100 }, (_, index) => index * 500),
  strongBeatsMs: Array.from({ length: 100 }, (_, index) => index * 500).filter((_, index) => index % 4 === 0),
  onsetsMs: Array.from({ length: 100 }, (_, index) => index * 500),
  meanEnergy: 0.2,
  peakEnergy: 0.6,
  durationMs: 60_000,
  notes: ["Synthetic 120 BPM test grid."],
};

describe("Auto Reel narrative analysis", () => {
  it("reads word timings, splits sentences and preserves source metadata", () => {
    const flattened = readNarrativeTranscript(STORY);
    expect(flattened.language).toBe("en");
    expect(flattened.model).toBe("fixture");
    expect(flattened.sentences).toHaveLength(5);
    expect(flattened.sentences[1].text).toBe(
      "My name is Asha, and I am a proud member of the science club for three years.",
    );
    expect(flattened.words.length).toBeGreaterThan(40);
    expect(flattened.words.every((word) => word.endMs > word.startMs)).toBe(true);
  });

  it("plans a transparent five-beat story arc and extracts facts from the transcript", () => {
    const narrative = planNarrative(STORY);
    const acts = narrative.selectedGroups.map((group) => group.act);
    expect(acts).toEqual(expect.arrayContaining(["hook", "identity", "growth", "proof", "payoff"]));
    expect(narrative.analysis.method).toBe("heuristic-transparent");
    expect(narrative.analysis.notes.join(" ")).toContain("no LLM or paid API");
    expect(narrative.analysis.sentences.every((sentence) => sentence.decision.length > 0)).toBe(true);
    expect(narrative.analysis.entities).toMatchObject({
      name: "Asha",
      affiliation: "Science",
      duration: "3 YEARS",
      metric: { value: 87, suffix: "%", display: "87%", label: "EXAM" },
    });
    expect(narrative.analysis.entities.growthTerms.length).toBeGreaterThan(0);
    expect(narrative.analysis.entities.payoffTerms).toEqual(["THINKING", "ABILITY"]);
  });

  it("builds a contiguous speech timeline, caption chunks and source trim mapping", () => {
    const narrative = planNarrative(STORY);
    const speech = buildSpeechTimeline({
      selectedGroups: narrative.selectedGroups,
      sentences: narrative.sentences,
      sourceDurationMs: 25_000,
      outroMs: 1500,
      emphasisWords: ["Asha"],
    });
    expect(speech.speechDurationMs).toBeGreaterThan(0);
    expect(speech.durationMs).toBe(speech.speechDurationMs + 1500);
    expect(speech.speechRanges.length).toBeGreaterThanOrEqual(1);
    for (let index = 1; index < speech.speechRanges.length; index += 1) {
      const previous = speech.speechRanges[index - 1];
      const current = speech.speechRanges[index];
      expect(current.sourceStartMs).toBeGreaterThanOrEqual(previous.sourceEndMs - 2);
      expect(current.outputStartMs).toBe(previous.outputEndMs);
    }
    expect(speech.words.some((word) => word.emphasis)).toBe(true);
    expect(speech.captions.length).toBeGreaterThan(0);
    for (const caption of speech.captions) {
      expect(caption.startMs).toBeGreaterThanOrEqual(0);
      expect(caption.endMs).toBeGreaterThan(caption.startMs);
      expect(caption.endMs).toBeLessThanOrEqual(speech.durationMs);
      expect(caption.words.length).toBeGreaterThan(0);
    }
    for (let index = 1; index < speech.captions.length; index += 1) {
      expect(speech.captions[index].startMs).toBeGreaterThanOrEqual(speech.captions[index - 1].startMs);
    }

    const range = speech.speechRanges[0];
    expect(mapOutputToSource(range.outputStartMs + 100, speech.speechRanges)).toBe(
      range.sourceStartMs + 100,
    );
    const lastRange = speech.speechRanges.at(-1);
    expect(mapOutputToSource(speech.durationMs, speech.speechRanges)).toBe(
      lastRange?.sourceEndMs,
    );
    const trims = sourceTrimsForOutputRange(
      0,
      speech.speechDurationMs,
      speech.speechRanges,
      25_000,
    );
    expect(trims.length).toBeGreaterThanOrEqual(1);
    expect(trims.every((trim) => trim.sourceEndMs > trim.sourceStartMs)).toBe(true);
  });
});

describe("Auto Reel storyboard planner", () => {
  it("builds a complete 1080x1920 30fps plan with designed scenes, captions, cues and supporting shot", () => {
    const plan = buildAutoReelPlan({
      transcript: STORY,
      sourceName: "talk.mp4",
      sourceDurationMs: 25_000,
      brief: "Cool midnight data story",
      supportingAssets: [{ assetId: "support-1", fileName: "frame.jpg", kind: "image" }],
    });

    expect(plan.width).toBe(AUTO_REEL_WIDTH);
    expect(plan.height).toBe(AUTO_REEL_HEIGHT);
    expect(plan.fps).toBe(AUTO_REEL_FPS);
    expect(plan.theme.id).toBe("midnight");
    expect(plan.soundMode).toBe("sound-design");
    expect(plan.music.supplied).toBe(false);
    expect(plan.music.volume).toBe(0);
    expect(plan.durationMs).toBe(plan.speechDurationMs + plan.outroMs);
    expect(plan.scenes.map((scene) => scene.act)).toEqual(
      expect.arrayContaining(["hook", "identity", "growth", "proof", "payoff"]),
    );
    expect(plan.shots.map((shot) => shot.kind)).toEqual(
      expect.arrayContaining(["speaker-full", "speaker-card", "graphic-chart", "graphic-stat", "supporting"]),
    );
    expect(plan.shots[0].startMs).toBe(0);
    // The final designed lockup covers the intentional outro after speech ends.
    expect(plan.shots.at(-1)?.endMs).toBe(plan.durationMs);
    for (let index = 1; index < plan.shots.length; index += 1) {
      expect(plan.shots[index].startMs).toBe(plan.shots[index - 1].endMs);
      expect(plan.shots[index].transitionIn).not.toBeNull();
    }
    const supportShot = plan.shots.find((shot) => shot.kind === "supporting");
    expect(supportShot?.supporting).toMatchObject({ assetId: "support-1", kind: "image" });
    expect(supportShot?.visual.layout).toBe("supporting-card");
    expect(plan.captions.length).toBeGreaterThan(0);
    expect(plan.cues.length).toBeGreaterThan(0);
    expect(plan.cues.every((cue) => cue.atMs >= 0 && cue.atMs < plan.durationMs)).toBe(true);
    expect(plan.beatSyncNotes.join(" ")).toContain("No music supplied");
    expect(describePlanDecision(plan)).toContain("Heuristic transcript planning");
    expect(summarizeAutoReelPlan(plan)).toMatchObject({
      durationMs: plan.durationMs,
      cues: plan.cues.length,
      captions: plan.captions.length,
      music: { supplied: false, mode: "sound-design" },
    });
  });


  it("keeps every shot ordered and positive when the source speech is very short", () => {
    const sentences = [
      "Good teachers bring out the best in students.",
      "My name is Asha and I am proud of my school.",
      "My curiosity in physics and mathematics grew every term.",
      "I scored 87 percent in my final exam.",
      "That result improved my thinking and confidence.",
    ];
    const segments = sentences.map((text, sentenceIndex) => {
      const tokens = text.split(/\s+/);
      const words = tokens.map((token, wordIndex) => {
        const startMs = Math.round(sentenceIndex * 760 + (wordIndex / tokens.length) * 700);
        return { text: token, startMs, endMs: startMs + 70 };
      });
      return {
        id: `short-${sentenceIndex + 1}`,
        text,
        startMs: words[0].startMs,
        endMs: words.at(-1)?.endMs ?? 0,
        words,
      };
    });
    const shortTranscript: Transcript = { language: "en", model: "fixture", segments };
    const plan = buildAutoReelPlan({
      transcript: shortTranscript,
      sourceName: "short-talk.mp4",
      sourceDurationMs: 4200,
      brief: "Bold energetic testimonial",
    });
    expect(plan.shots.length).toBeGreaterThan(0);
    expect(plan.shots[0].startMs).toBe(0);
    expect(plan.shots.at(-1)?.endMs).toBe(plan.durationMs);
    for (const shot of plan.shots) {
      expect(shot.endMs, shot.id).toBeGreaterThan(shot.startMs);
    }
    for (let index = 1; index < plan.shots.length; index += 1) {
      expect(plan.shots[index].startMs, plan.shots[index].id).toBe(
        plan.shots[index - 1].endMs,
      );
    }
    for (const scene of plan.scenes) {
      expect(scene.outputEndMs).toBeGreaterThan(scene.outputStartMs);
      for (const shot of scene.shots) {
        expect(shot.startMs).toBeGreaterThanOrEqual(scene.outputStartMs);
        expect(shot.endMs).toBeLessThanOrEqual(scene.outputEndMs);
      }
    }
  });

  it("coordinates cuts and transition cues with a supplied beat grid without moving speech", () => {
    const plan = buildAutoReelPlan({
      transcript: STORY,
      sourceName: "talk.mp4",
      sourceDurationMs: 25_000,
      brief: "Warm editorial story",
      beatMap: BEAT_MAP,
      musicFileName: "track.mp3",
      supportingAssets: [{ assetId: "support-1", fileName: "frame.jpg", kind: "image" }],
    });
    expect(plan.theme.id).toBe("editorial");
    expect(plan.soundMode).toBe("music+sfx");
    expect(plan.music).toMatchObject({ supplied: true, fileName: "track.mp3", volume: 0.22 });
    expect(plan.beatSyncNotes.join(" ")).toContain("120 BPM");
    expect(plan.cues.some((cue) => cue.beatSnapped)).toBe(true);
    for (const shot of plan.shots) {
      if (shot.beatSnapped) expect(shot.startMs % 500).toBe(0);
    }
    // Visual beat snapping never alters the speech edit clock; the final shot locks the outro.
    expect(plan.shots[0].startMs).toBe(0);
    expect(plan.shots.at(-1)?.endMs).toBe(plan.durationMs);
    expect(plan.speechDurationMs).toBe(plan.durationMs - plan.outroMs);
  });

  it("emits REAL animated ASS typography, vector graphics and transitions for the plan", () => {
    const plan = buildAutoReelPlan({
      transcript: STORY,
      sourceName: "talk.mp4",
      sourceDurationMs: 25_000,
      brief: "Bold energetic story",
      supportingAssets: [{ assetId: "support-1", fileName: "frame.jpg", kind: "image" }],
    });
    const ass = buildAutoReelAss(plan);
    expect(ass).toContain("[Script Info]");
    expect(ass).toContain("PlayResX: 1080");
    expect(ass).toContain("PlayResY: 1920");
    expect(ass).toContain("Style: ");
    expect(ass).toContain("Dialogue: ");
    expect(ass).not.toContain("undefined");
    expect(ass).not.toContain("NaN");
    expect(ass.toUpperCase()).toContain("GOOD TEACHERS");
    expect(ass.toUpperCase()).toContain("ASHA");
    expect(ass.toUpperCase()).toContain("SUPPORTING VISUAL");
    expect(ass).toContain("\\p1");
    expect(ass.split("Dialogue: ").length).toBeGreaterThan(20);
  });
});

describe("Auto Reel beat detection", () => {
  it("converts PCM16 bytes to normalized samples", () => {
    const buffer = new ArrayBuffer(8);
    const view = new DataView(buffer);
    view.setInt16(0, 0, true);
    view.setInt16(2, 16384, true);
    view.setInt16(4, -32768, true);
    view.setInt16(6, 8192, true);
    const samples = pcm16ToFloat32(new Uint8Array(buffer));
    expect(Array.from(samples).map((value) => Math.round(value * 1000))).toEqual([
      0, 500, -1000, 250,
    ]);
  });

  it("finds the tempo grid and real onsets from synthetic clicks", () => {
    const sampleRate = 22_050;
    const durationSec = 8;
    const samples = new Float32Array(sampleRate * durationSec);
    const beatSamples = Math.round(sampleRate * 0.5);
    for (let beat = 0; beat < durationSec * 2; beat += 1) {
      const start = beat * beatSamples + Math.round(sampleRate * 0.2);
      for (let offset = 0; offset < Math.round(sampleRate * 0.06); offset += 1) {
        if (start + offset >= samples.length) break;
        const t = offset / sampleRate;
        const decay = Math.exp(-t * 55);
        const noise = Math.sin((offset * 12.9898) % 6.283) * 0.25;
        samples[start + offset] =
          decay * (0.7 * Math.sin(2 * Math.PI * 1100 * t) + 0.45 * Math.sin(2 * Math.PI * 220 * t) + noise);
      }
    }
    const map = analyzeBeatPcm({ samples, sampleRate });
    expect(map.source).toBe("music");
    expect(map.bpm).not.toBeNull();
    expect(map.bpm ?? 0).toBeGreaterThan(115);
    expect(map.bpm ?? 0).toBeLessThan(125);
    expect(map.beatMs ?? 0).toBeGreaterThan(480);
    expect(map.beatMs ?? 0).toBeLessThan(520);
    expect(map.beatsMs.length).toBeGreaterThan(10);
    expect(map.onsetsMs.length).toBeGreaterThan(10);
    expect(map.strongBeatsMs.length).toBeGreaterThan(2);
    expect(map.durationMs).toBeGreaterThan(7000);
    expect(map.notes.join(" ")).toContain("BPM");
    expect(beatSummary(map)).toContain("BPM");
    expect(beatSummary({ ...map, source: "none" })).toBe("no music");

    const snapped = nearestBeatMs(1010, map, 300);
    expect(snapped).not.toBeNull();
    expect(Math.abs((snapped ?? 0) - 1010)).toBeLessThanOrEqual(300);
    expect(nearestBeatMs(map.beatsMs[5], map, 1)).toBe(map.beatsMs[5]);
    expect(nearestBeatMs(1010, map, 1)).toBeNull();
  });

  it("handles too-short audio without inventing a grid", () => {
    const map = analyzeBeatPcm({
      samples: new Float32Array(1000),
      sampleRate: 22_050,
    });
    expect(map.source).toBe("none");
    expect(map.bpm).toBeNull();
    expect(map.beatsMs).toEqual([]);
    expect(map.notes.join(" ")).toContain("too short");
  });
});

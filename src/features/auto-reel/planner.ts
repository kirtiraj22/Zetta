/**
 * Deterministic Auto Reel storyboard planner.
 *
 * Takes the heuristic narrative beats (hook -> identity -> growth -> proof ->
 * payoff), optional music beat map, optional supporting media and an optional
 * creative brief. Emits a complete, serialisable plan consumed identically by
 * the FFmpeg renderer, ASS motion-graphics builder, Studio and MCP renders.
 */

import type { Transcript } from "@/features/rendering/contracts";
import {
  AUTO_REEL_FPS,
  AUTO_REEL_HEIGHT,
  AUTO_REEL_WIDTH,
  type AutoReelAct,
  type AutoReelBeatMap,
  type AutoReelCaptionChunk,
  type AutoReelCue,
  type AutoReelMusicInfo,
  type AutoReelPlan,
  type AutoReelScene,
  type AutoReelShot,
  type AutoReelSupportingRef,
  type AutoReelTheme,
  type AutoReelTimedLine,
  type AutoReelTransition,
  type AutoReelTransitionKind,
  type AutoReelWord,
} from "./contracts";
import { EMPTY_BEAT_MAP, nearestBeatMs } from "./beat-detect";
import {
  buildSpeechTimeline,
  planNarrative,
  readNarrativeTranscript,
  type SpeechBuildResult,
} from "./narrative";

export class AutoReelPlanError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "AutoReelPlanError";
  }
}

export interface AutoReelSupportingInput {
  assetId: string;
  fileName: string;
  kind: "image" | "video";
  sourceStartMs?: number;
}

export interface BuildAutoReelPlanInput {
  transcript: Transcript;
  sourceName: string;
  sourceDurationMs?: number;
  brief?: string;
  beatMap?: AutoReelBeatMap | null;
  musicFileName?: string;
  supportingAssets?: readonly AutoReelSupportingInput[];
  outroMs?: number;
  maxDurationMs?: number;
}

const THEMES: Record<AutoReelTheme["id"], AutoReelTheme> = {
  ember: {
    id: "ember",
    ink: "#0B0C11",
    inkRaised: "#171923",
    paper: "#F4EDE0",
    paperDeep: "#E8DCC7",
    accent: "#FF5A36",
    accent2: "#D9F45B",
    accent3: "#FFC24B",
    muted: "#9BA0AE",
  },
  midnight: {
    id: "midnight",
    ink: "#070A12",
    inkRaised: "#11182A",
    paper: "#EEF2F7",
    paperDeep: "#DCE4EE",
    accent: "#5B8CFF",
    accent2: "#B9FF66",
    accent3: "#FFB454",
    muted: "#8D9BB4",
  },
  editorial: {
    id: "editorial",
    ink: "#1A1714",
    inkRaised: "#27221D",
    paper: "#F2E9DA",
    paperDeep: "#E3D6C2",
    accent: "#D94A2B",
    accent2: "#A8C95A",
    accent3: "#E8B34B",
    muted: "#9B8F80",
  },
};

function chooseTheme(brief: string): AutoReelTheme {
  const text = brief.toLowerCase();
  if (/\b(midnight|tech|blue|cool|futur|night|data|crisp|electric)\b/.test(text)) {
    return THEMES.midnight;
  }
  if (/\b(calm|minimal|editorial|quiet|soft|paper|classic|refined|warm)\b/.test(text)) {
    return THEMES.editorial;
  }
  return THEMES.ember;
}

function upper(value: string): string {
  return value.replace(/\s+/g, " ").trim().toUpperCase();
}

function cleanDisplay(text: string): string {
  return text.replace(/\s+/g, " ").trim().replace(/[.!?]+$/g, "");
}

function findWordTime(
  words: readonly AutoReelWord[],
  candidates: readonly string[],
  options: { fromMs?: number; toMs?: number } = {},
): number | null {
  const from = options.fromMs ?? -1;
  const to = options.toMs ?? Number.POSITIVE_INFINITY;
  const normalized = candidates.map((candidate) => candidate.toLowerCase().replace(/[^a-z0-9]/g, ""));
  for (const word of words) {
    if (word.startMs < from || word.startMs > to) continue;
    const clean = word.clean.toLowerCase().replace(/[^a-z0-9]/g, "");
    if (!clean) continue;
    for (const candidate of normalized) {
      if (!candidate) continue;
      if (clean === candidate || clean.startsWith(candidate) || (candidate.length >= 5 && clean.includes(candidate))) {
        return word.startMs;
      }
    }
  }
  return null;
}

function clampMs(value: number, start: number, end: number, margin = 120): number {
  const min = start + margin;
  const max = Math.max(min, end - margin);
  return Math.max(min, Math.min(max, Math.round(value)));
}

function eventTime(
  words: readonly AutoReelWord[],
  candidates: readonly string[],
  fallbackMs: number,
  window: { startMs: number; endMs: number },
  offsetMs = -100,
): number {
  const found = findWordTime(words, candidates, { fromMs: window.startMs - 400, toMs: window.endMs + 400 });
  return clampMs((found ?? fallbackMs) + offsetMs, window.startMs, window.endMs, 80);
}

function splitWords(text: string): string[] {
  return cleanDisplay(text).split(/\s+/).filter(Boolean);
}

function balanceLines(text: string, count = 2): string[] {
  const words = splitWords(text);
  if (words.length === 0) return [];
  const lines: string[][] = Array.from({ length: Math.min(count, words.length) }, () => []);
  const base = Math.floor(words.length / lines.length);
  let extra = words.length % lines.length;
  let cursor = 0;
  for (const line of lines) {
    const take = base + (extra > 0 ? 1 : 0);
    if (extra > 0) extra -= 1;
    line.push(...words.slice(cursor, cursor + take));
    cursor += take;
  }
  return lines.map((line) => upper(line.join(" "))).filter(Boolean);
}

function deriveHookLines(hookText: string): string[] {
  let text = cleanDisplay(hookText);
  text = text.replace(
    /^(it is (?:rightly )?(?:said|known|true) that|it's (?:said|known) that|they say that|you know that|i think that|in my opinion,?|believe me,?)\s+/i,
    "",
  );
  text = text.replace(/\b(know how to|how to)\b/gi, " ").replace(/\s+/g, " ").trim();
  const words = splitWords(text);
  if (words.length <= 3) return [upper(words.join(" "))];

  // Prefer breaking before the final prepositional phrase, then split the
  // remainder in half: "good teachers bring our best | in students".
  const prepositions = new Set(["in", "for", "with", "into", "among", "through", "to"]);
  let breakIndex = -1;
  for (let i = words.length - 1; i >= Math.floor(words.length / 2); i -= 1) {
    if (prepositions.has(words[i].toLowerCase()) && i >= 2 && words.length - i >= 2 && words.length - i <= 4) {
      breakIndex = i;
      break;
    }
  }
  if (breakIndex > 0) {
    const head = words.slice(0, breakIndex);
    const tail = words.slice(breakIndex);
    const half = Math.floor(head.length / 2);
    const lines = [
      head.slice(0, half).join(" "),
      head.slice(half).join(" "),
      tail.join(" "),
    ];
    return lines.filter(Boolean).map(upper);
  }
  return balanceLines(words.join(" "), 3);
}

function deriveProofContextLines(proofText: string, metricLabel?: string): string[] {
  const words = splitWords(proofText);
  const beforeMetric = words.slice(0, Math.max(0, words.findIndex((word) => /\d/.test(word))));
  const lead = beforeMetric.filter((word) => word.length > 0);
  const first = lead.length > 0 ? upper(lead.join(" ")) : "THE RESULT";
  const compact = first.replace(/^I\s+/, "");
  const lines = [compact || "THE RESULT"];
  if (metricLabel) lines.push(upper(metricLabel));
  return lines;
}

function deriveQuoteLines(quoteSentence: string): string[] {
  let text = cleanDisplay(quoteSentence);
  text = text.replace(/^(and\s+)?(believe me|honestly|trust me|to be honest)[, ]+/i, "");
  const words = splitWords(text);
  if (words.length <= 4) return [upper(words.join(" "))];
  const lines = balanceLines(words.join(" "), 2);
  return lines.length > 0 ? lines : ["IT HELPED ME", "A LOT."];
}

function derivePayoffLines(
  finalSentence: string,
  words: readonly AutoReelWord[],
  window: { startMs: number; endMs: number },
  payoffTerms: readonly string[],
): AutoReelTimedLine[] {
  const raw = splitWords(finalSentence);
  const tokens = raw.map((word) => word.replace(/[.,!?]+$/g, ""));
  const abilityIndex = tokens.findIndex((token) =>
    payoffTerms.some((term) => token.toLowerCase() === term.toLowerCase()),
  );

  let groups: { text: string; token: string; atMs: number; size: AutoReelTimedLine["size"]; color: AutoReelTimedLine["color"] }[];
  if (abilityIndex > 0 && abilityIndex < tokens.length - 1) {
    const before = tokens.slice(0, abilityIndex).join(" ");
    const ability = tokens[abilityIndex];
    const after = tokens.slice(abilityIndex + 1).join(" ");
    groups = [
      { text: upper(before), token: tokens[0], atMs: 0, size: "md", color: "paper" },
      { text: upper(ability), token: ability, atMs: 0, size: "xl", color: "accent2" },
      { text: upper(after), token: tokens[abilityIndex + 1] ?? ability, atMs: 0, size: "lg", color: "paper" },
    ];
  } else {
    const lines = balanceLines(finalSentence, 3);
    groups = lines.map((line, index) => ({
      text: line,
      token: line.split(/\s+/)[0] ?? "",
      atMs: 0,
      size: index === 1 ? "xl" : index === 0 ? "md" : "lg",
      color: index === 1 ? "accent2" : "paper",
    }));
  }
  return groups
    .filter((group) => group.text.trim().length > 0)
    .map((group, index) => {
      const found = findWordTime(words, [group.token, group.text.split(/\s+/)[0] ?? group.token], {
        fromMs: window.startMs - 300,
        toMs: window.endMs + 300,
      });
      const fallback = window.startMs + 260 + index * 520;
      return {
        text: group.text.replace(/[.,!?]+$/g, ""),
        atMs: clampMs((found ?? fallback) - 110, window.startMs, window.endMs, 90),
        ...(group.size ? { size: group.size } : {}),
        ...(group.color ? { color: group.color } : {}),
      } satisfies AutoReelTimedLine;
    });
}

function themeAccentColor(theme: AutoReelTheme, name: AutoReelTimedLine["color"]): string {
  switch (name) {
    case "paper":
      return theme.paper;
    case "accent":
      return theme.accent;
    case "accent2":
      return theme.accent2;
    case "accent3":
      return theme.accent3;
    case "ink":
    default:
      return theme.ink;
  }
}

function sectionChapter(act: AutoReelAct, index: number): string {
  const names: Record<AutoReelAct, string> = {
    hook: "HOOK",
    identity: "SPEAKER",
    growth: "GROWTH",
    proof: "PROOF",
    payoff: "PAYOFF",
  };
  return `${String(index).padStart(2, "0")} / ${names[act]}`;
}

export function buildAutoReelPlan(input: BuildAutoReelPlanInput): AutoReelPlan {
  const sourceDurationMs = Math.max(
    1000,
    Math.round(
      input.sourceDurationMs ??
        (readNarrativeTranscript(input.transcript).words.at(-1)?.endMs ?? 0) + 300,
    ),
  );
  const brief = (input.brief ?? "").trim().slice(0, 500);
  const theme = chooseTheme(brief);
  const narrative = planNarrative(input.transcript, { maxDurationMs: input.maxDurationMs ?? 36_000 });
  if (narrative.selectedGroups.length === 0) {
    throw new AutoReelPlanError(
      "No usable speech was found in the transcript, so Auto Reel cannot build a story arc.",
    );
  }
  const outroMs = Math.max(800, Math.min(2200, input.outroMs ?? 1500));
  const speech = buildSpeechTimeline({
    selectedGroups: narrative.selectedGroups,
    sentences: narrative.sentences,
    sourceDurationMs,
    outroMs,
    emphasisWords: [
      narrative.analysis.entities.name ?? "",
      narrative.analysis.entities.affiliation ?? "",
      narrative.analysis.entities.cause ?? "",
    ].filter(Boolean),
  });
  if (speech.words.length === 0 || speech.speechRanges.length === 0) {
    throw new AutoReelPlanError("No timed speech words were selected for Auto Reel.");
  }

  const beatMap = input.beatMap?.source === "music" ? input.beatMap : EMPTY_BEAT_MAP;
  const entities = narrative.analysis.entities;
  const supporting = input.supportingAssets ?? [];
  const warnings: string[] = [];
  if (!entities.name) warnings.push("No speaker name was extracted; the identity card uses a neutral speaker label.");
  if (!entities.metric) warnings.push("No numeric metric was found; the proof uses a text-led speaker card instead of an invented number.");
  if (speech.durationMs > 45_000) warnings.push("The selected story is longer than 45 seconds; tighten the source or brief for a faster Reel.");
  if (narrative.analysis.omittedSentenceIndexes.length > 0) {
    warnings.push(
      `Heuristic edit omitted sentence${narrative.analysis.omittedSentenceIndexes.length === 1 ? "" : "s"} ${narrative.analysis.omittedSentenceIndexes
        .map((index) => `#${index + 1}`)
        .join(", ")} to keep a focused story. Review the transcript if they matter.`,
    );
  }

  const sceneTimingByAct = new Map(speech.sceneTiming.map((timing) => [timing.act, timing]));
  const chapterIndexes = new Map<AutoReelAct, number>();
  narrative.selectedGroups.forEach((group, index) => chapterIndexes.set(group.act, index + 1));

  const planTheme = theme;
  const ctx = {
    words: speech.words,
    theme: planTheme,
    entities,
    sentences: narrative.sentences,
    groups: narrative.selectedGroups,
    durationMs: speech.durationMs,
    speechDurationMs: speech.speechDurationMs,
    supporting,
  };

  const scenes: AutoReelScene[] = [];
  const allShots: AutoReelShot[] = [];
  let shotCounter = 0;
  const makeShotId = () => `shot-${String(++shotCounter).padStart(2, "0")}`;

  for (const group of narrative.selectedGroups) {
    const timing = sceneTimingByAct.get(group.act);
    if (!timing) continue;
    const chapter = sectionChapter(group.act, chapterIndexes.get(group.act) ?? 1);
    const groupSentenceIndexes = group.sentenceIndexes;
    const narration = groupSentenceIndexes
      .map((index) => narrative.sentences[index]?.text ?? "")
      .filter(Boolean)
      .join(" ");
    const isLastScene = timing.outputEndMs >= speech.sceneTiming[speech.sceneTiming.length - 1].outputEndMs;
    const visualEnd = isLastScene ? speech.durationMs : timing.outputEndMs;
    const sceneId = `scene-${group.act}`;
    const sceneShots: AutoReelShot[] = [];

    if (group.act === "hook") {
      const sentence = narrative.sentences[groupSentenceIndexes[0]];
      const lines = deriveHookLines(sentence?.text ?? narration);
      const window = { startMs: timing.outputStartMs, endMs: visualEnd };
      const timedLines: AutoReelTimedLine[] = lines.map((line, index) => {
        const firstToken = line.split(/\s+/).find((token) => token.length > 2) ?? line.split(/\s+/)[0] ?? "";
        const found = findWordTime(ctx.words, [firstToken], {
          fromMs: window.startMs,
          toMs: window.endMs,
        });
        const fallback = window.startMs + 800 + index * 850;
        return {
          text: line,
          atMs: clampMs((found ?? fallback) - 120, window.startMs, window.endMs - 300, 110),
          size: index === 0 ? "xl" : index === lines.length - 1 ? "lg" : "md",
          color: index === lines.length - 1 ? "accent" : "ink",
        };
      });
      sceneShots.push({
        id: makeShotId(),
        sceneId,
        kind: "speaker-full",
        startMs: timing.outputStartMs,
        endMs: visualEnd,
        transitionIn: null,
        backdrop: { variant: "ink" },
        speakerGrade: "warm",
        visual: {
          layout: "hook-panel",
          kicker: "THE BIG IDEA",
          chapter,
          lines: timedLines,
          panelLabel: "A NOTE ON WHAT MATTERS",
          panelAtMs: timing.outputStartMs + 180,
          accentBarAtMs: timing.outputStartMs + 120,
          motifAtMs: clampMs(timing.outputStartMs + 900, timing.outputStartMs, visualEnd, 100),
        },
      });
    } else if (group.act === "identity") {
      const name = upper(entities.name ?? "THE SPEAKER");
      const nameToken = (entities.name ?? "").split(/\s+/)[0] ?? name;
      const affiliation = upper(entities.affiliation ?? "THE COMMUNITY");
      const affiliationToken = (entities.affiliation ?? "").split(/\s+/)[0] ?? "family";
      const badge = entities.duration ?? (/\b(?:member|years?)\b/.test(narration) ? "THIS JOURNEY" : "INTRODUCING");
      const badgeToken = entities.duration?.match(/\d+/)?.[0] ?? "years";
      const cardRect = { x: 554, y: 626, w: 450, h: 800 };
      sceneShots.push({
        id: makeShotId(),
        sceneId,
        kind: "speaker-card",
        startMs: timing.outputStartMs,
        endMs: visualEnd,
        transitionIn: null,
        backdrop: {
          variant: "ink-grid",
          glow: { x: 760, y: 380, radius: 760, color: theme.accent, opacity: 0.14 },
          grid: true,
        },
        speakerGrade: "natural",
        speakerRect: cardRect,
        visual: {
          layout: "identity-card",
          kicker: "MEET THE SPEAKER",
          chapter,
          name,
          nameAtMs: eventTime(ctx.words, [nameToken, "myself", "name"], timing.outputStartMs + 650, { startMs: timing.outputStartMs, endMs: visualEnd }, -160),
          memberLabel: "PROUD MEMBER",
          memberAtMs: eventTime(ctx.words, ["proud", "member"], timing.outputStartMs + 1050, { startMs: timing.outputStartMs, endMs: visualEnd }, -100),
          affiliationLabel: "OF THE",
          affiliation,
          affiliationAtMs: eventTime(ctx.words, [affiliationToken, "family"], timing.outputStartMs + 1600, { startMs: timing.outputStartMs, endMs: visualEnd }, -120),
          badge,
          badgeAtMs: eventTime(ctx.words, [badgeToken, "three", "3", "years"], timing.outputStartMs + 2500, { startMs: timing.outputStartMs, endMs: visualEnd }, -80),
          cardBorderAtMs: timing.outputStartMs + 260,
          cardRect,
        },
      });
    } else if (group.act === "growth") {
      const growthTerm0 = entities.growthTerms[0] ?? "GROWTH";
      const growthTerm1 = entities.growthTerms[1] ?? "MOMENTUM";
      const sentenceText = narration;
      const note = /\bstud(?:y|ies|ying)\b/i.test(sentenceText)
        ? "TOWARDS STUDIES"
        : /\bwork|career|business\b/i.test(sentenceText)
          ? "IN MY WORK"
          : "OVER TIME";
      const hasGradually = /\bgradually\b/i.test(sentenceText);
      const hasIncreased = /\bincreased\b/i.test(sentenceText);
      const trendLabel = hasGradually && hasIncreased ? "GRADUALLY INCREASED" : "UPWARD TREND";
      const support = supporting[0];
      let chartStart = timing.outputStartMs;
      if (support && timing.outputEndMs - timing.outputStartMs > 2600) {
        const supportEnd = Math.min(timing.outputStartMs + 1650, timing.outputEndMs - 1300);
        const supportRef: AutoReelSupportingRef = {
          assetId: support.assetId,
          fileName: support.fileName,
          kind: support.kind,
          ...(support.sourceStartMs !== undefined ? { sourceStartMs: support.sourceStartMs } : {}),
        };
        sceneShots.push({
          id: makeShotId(),
          sceneId,
          kind: "supporting",
          startMs: timing.outputStartMs,
          endMs: supportEnd,
          transitionIn: null,
          backdrop: { variant: "paper-grid", grid: true },
          supporting: supportRef,
          visual: {
            layout: "supporting-card",
            kicker: "SUPPORTING VISUAL",
            chapter,
            title: upper(growthTerm0),
            caption: "A reference image from your media",
            tag: "FROM YOUR UPLOAD",
            cardRect: { x: 72, y: 430, w: 936, h: 930 },
          },
        });
        chartStart = supportEnd;
      }
      const chartWindow = { startMs: chartStart, endMs: timing.outputEndMs };
      const term0At = eventTime(ctx.words, [growthTerm0], chartStart + 360, chartWindow, -110);
      const term1At = eventTime(ctx.words, [growthTerm1], chartStart + 820, chartWindow, -110);
      const noteAt = eventTime(ctx.words, note === "TOWARDS STUDIES" ? ["studies", "study"] : [growthTerm1], chartStart + 1250, chartWindow, -90);
      const barsAt = eventTime(ctx.words, hasGradually ? ["gradually"] : [growthTerm1], Math.round(chartStart + (timing.outputEndMs - chartStart) * 0.48), chartWindow, -120);
      const trendAt = eventTime(ctx.words, hasIncreased ? ["increased"] : ["improved", "grown"], Math.round(chartStart + (timing.outputEndMs - chartStart) * 0.72), chartWindow, -90);
      sceneShots.push({
        id: makeShotId(),
        sceneId,
        kind: "graphic-chart",
        startMs: chartStart,
        endMs: visualEnd,
        transitionIn: support ? null : null,
        backdrop: {
          variant: "paper-grid",
          grid: true,
          glow: { x: 920, y: 1180, radius: 560, color: theme.accent3, opacity: 0.34 },
        },
        visual: {
          layout: "growth-chart",
          kicker: "THE SHIFT",
          chapter,
          titleLines: [
            { text: upper(growthTerm0), atMs: term0At, size: "md", color: "ink" },
            { text: `& ${upper(growthTerm1)}`, atMs: term1At, size: "xl", color: "ink" },
          ],
          seriesLabels: [upper(growthTerm0), upper(growthTerm1)],
          seriesAtMs: [term0At, term1At],
          note,
          noteAtMs: noteAt,
          barsAtMs: barsAt,
          trendAtMs: trendAt,
          trendLabel,
          ticker: `${upper(growthTerm0)} + ${upper(growthTerm1)}`,
        },
      });
    } else if (group.act === "proof") {
      const proofSentence = narrative.sentences[groupSentenceIndexes[0]];
      const proofText = proofSentence?.text ?? narration;
      const metric = entities.metric;
      const proofWindowMs = timing.outputEndMs - timing.outputStartMs;
      const speakerEndTarget = metric && proofWindowMs >= 2400
        ? (() => {
            const metricToken = String(metric.value);
            const found = findWordTime(ctx.words, [metricToken, `${metricToken}${metric.suffix.replace(/\s+/g, "")}`], {
              fromMs: timing.outputStartMs,
              toMs: timing.outputEndMs,
            });
            const target = (found ?? timing.outputStartMs + 1900) - 220;
            return Math.max(timing.outputStartMs + 850, Math.min(timing.outputEndMs - 1200, target));
          })()
        : null;
      const speakerWindow = {
        startMs: timing.outputStartMs,
        endMs: speakerEndTarget ?? visualEnd,
      };
      const proofLines = deriveProofContextLines(proofText, metric?.label);
      const speakerLines: AutoReelTimedLine[] = proofLines.slice(0, 2).map((line, index) => ({
        text: line,
        atMs: index === 0
          ? eventTime(ctx.words, ["managed", "scored", "achieved", "result"], timing.outputStartMs + 350, speakerWindow, -110)
          : eventTime(ctx.words, ["grade", "class", "exam", "result"], timing.outputStartMs + 650, speakerWindow, -80),
        size: index === 0 ? "lg" : "xl",
        color: index === 0 ? "ink" : "accent",
      }));
      sceneShots.push({
        id: makeShotId(),
        sceneId,
        kind: "speaker-full",
        startMs: timing.outputStartMs,
        endMs: speakerEndTarget ?? visualEnd,
        transitionIn: null,
        backdrop: { variant: "ink" },
        speakerGrade: "warm",
        visual: {
          layout: "proof-speaker",
          kicker: "THE PROOF",
          chapter,
          lines: speakerLines,
          panelLabel: metric?.label ?? "THE RESULT",
          panelAtMs: timing.outputStartMs + 170,
          accentLineAtMs: timing.outputStartMs + 260,
        },
      });
      if (metric && speakerEndTarget !== null) {
        const statStart = speakerEndTarget;
        const statWindow = { startMs: statStart, endMs: visualEnd };
        const causeValue = entities.cause ?? entities.affiliation ?? "THE JOURNEY";
        const causeToken = causeValue.split(/\s+/)[0] ?? causeValue;
        const causeAt = eventTime(ctx.words, ["because"], Math.max(statStart + 1600, visualEnd - 2300), statWindow, -110);
        const stampAt = eventTime(ctx.words, [causeToken, "thanks"], Math.min(visualEnd - 700, causeAt + 900), statWindow, -80);
        const valueLabel = metric.label || "RESULT";
        sceneShots.push({
          id: makeShotId(),
          sceneId,
          kind: "graphic-stat",
          startMs: statStart,
          endMs: visualEnd,
          transitionIn: null,
          backdrop: {
            variant: "ink-grid",
            grid: true,
            dots: true,
            glow: { x: 540, y: 860, radius: 620, color: theme.accent, opacity: 0.18 },
          },
          visual: {
            layout: "proof-stat",
            kicker: "THE NUMBER",
            chapter,
            valueText: metric.display,
            numericValue: metric.value,
            valueLabel,
            valueLabelAtMs: eventTime(ctx.words, ["grade", "class", "exam", "result"], statStart + 900, statWindow, -100),
            context: "PERCENTAGE IN",
            contextAtMs: statStart + 280,
            causeLabel: "BECAUSE OF",
            cause: upper(causeValue),
            causeAtMs: causeAt,
            ringAtMs: statStart + 120,
            ringMs: Math.max(1000, Math.min(1800, causeAt - statStart - 400)),
            stampAtMs: stampAt,
            ticker: `${valueLabel} · ${upper(causeValue)}`,
          },
        });
      }
    } else if (group.act === "payoff") {
      const sentenceIndexes = group.sentenceIndexes;
      const lastSentenceIndex = sentenceIndexes[sentenceIndexes.length - 1];
      const lastSentence = narrative.sentences[lastSentenceIndex];
      const finalWords = ctx.words.filter((word) => word.sentenceIndex === lastSentenceIndex);
      const finalStart = finalWords[0]?.startMs ?? Math.round(timing.outputStartMs + (visualEnd - timing.outputStartMs) * 0.45);
      const payoffWindowMs = visualEnd - timing.outputStartMs;
      const canSplitPayoff = payoffWindowMs >= 3300;
      const splitTarget = canSplitPayoff
        ? Math.max(timing.outputStartMs + 1500, Math.min(visualEnd - 1800, finalStart - 240))
        : timing.outputStartMs;
      const quoteSentenceIndexes = sentenceIndexes.length > 1 ? sentenceIndexes.slice(0, -1) : sentenceIndexes;
      const quoteSentence = quoteSentenceIndexes
        .map((index) => narrative.sentences[index]?.text ?? "")
        .join(" ");
      const quoteLines = deriveQuoteLines(quoteSentence || narration);
      const quoteWindow = { startMs: timing.outputStartMs, endMs: splitTarget };
      const helpedAt = eventTime(ctx.words, ["helped", "help"], timing.outputStartMs + 900, quoteWindow, -140);
      const lotAt = eventTime(ctx.words, ["lot", "believe", "really"], timing.outputStartMs + 1600, quoteWindow, -110);
      const chipPhrase = (() => {
        const words = splitWords(quoteSentence);
        const index = words.findIndex((word) => /believe/i.test(word));
        if (index >= 0) return upper(words.slice(Math.max(0, index - 1), index + 2).join(" "));
        return "IN THEIR WORDS";
      })();
      const cardRect = { x: 72, y: 748, w: 342, h: 608 };
      if (canSplitPayoff) sceneShots.push({
        id: makeShotId(),
        sceneId,
        kind: "speaker-card",
        startMs: timing.outputStartMs,
        endMs: splitTarget,
        transitionIn: null,
        backdrop: {
          variant: "coral",
          dots: true,
          glow: { x: 820, y: 320, radius: 620, color: theme.paper, opacity: 0.2 },
        },
        speakerGrade: "natural",
        speakerRect: cardRect,
        visual: {
          layout: "payoff-quote",
          kicker: "THE PAYOFF",
          chapter,
          quoteLines: quoteLines.map((line, index) => ({
            text: line,
            atMs: clampMs((index === 0 ? helpedAt : lotAt) + index * 40, timing.outputStartMs, splitTarget - 200, 120),
            size: index === 0 ? "md" : "lg",
            color: "ink",
          })),
          chip: chipPhrase,
          chipAtMs: eventTime(ctx.words, ["believe"], timing.outputStartMs + 260, quoteWindow, -100),
          wordRevealAtMs: helpedAt,
          cardRect,
          attributionName: upper(entities.name ?? "THE SPEAKER"),
          attributionMeta:
            [entities.affiliation ? upper(entities.affiliation) : null, entities.duration ?? null]
              .filter(Boolean)
              .join(" · ") || "ON THEIR OWN WORDS",
        },
      });

      const kineticWindow = { startMs: splitTarget, endMs: visualEnd };
      const kineticLines = derivePayoffLines(
        lastSentence?.text ?? narration,
        ctx.words,
        kineticWindow,
        entities.payoffTerms,
      );
      const arrowAt = eventTime(ctx.words, ["increased", "improved", "grown"], splitTarget + 800, kineticWindow, -80);
      sceneShots.push({
        id: makeShotId(),
        sceneId,
        kind: "speaker-full",
        startMs: splitTarget,
        endMs: visualEnd,
        transitionIn: null,
        backdrop: { variant: "ink" },
        speakerGrade: "duotone",
        visual: {
          layout: "payoff-kinetic",
          kicker: "THE CHANGE",
          chapter,
          lines: kineticLines,
          arrowAtMs: clampMs(arrowAt, splitTarget, speech.speechDurationMs, 100),
          endTitle: upper(entities.name ?? "AUTO REEL"),
          endSubtitle:
            [entities.affiliation ? upper(entities.affiliation) : null, entities.duration ?? null]
              .filter(Boolean)
              .join(" · ") || "AUTO REEL",
          endAtMs: Math.min(visualEnd - 450, speech.speechDurationMs + 160),
          ticker: entities.payoffTerms.join(" · ") || "THE CHANGE",
        },
      });
    }

    const firstShot = sceneShots[0];
    const lastShot = sceneShots[sceneShots.length - 1];
    if (!firstShot || !lastShot) continue;
    firstShot.transitionIn =
      group.act === "hook"
        ? null
        : {
            kind: (group.act === "identity"
              ? "slab-wipe"
              : group.act === "growth"
                ? "slide-up"
                : group.act === "proof"
                  ? "shutter"
                  : "ink-sweep") satisfies AutoReelTransitionKind,
            durationMs: group.act === "proof" ? 280 : group.act === "payoff" ? 340 : 320,
            label: sceneTitle(group.act),
          };
    // Internal transitions for split shots.
    for (let i = 1; i < sceneShots.length; i += 1) {
      const shot = sceneShots[i];
      if (shot.transitionIn) continue;
      if (shot.kind === "graphic-stat") {
        shot.transitionIn = {
          kind: "flash-cut",
          durationMs: 240,
          label: entities.metric?.display ?? "PROOF",
        } satisfies AutoReelTransition;
      } else if (shot.kind === "graphic-chart" && i > 0) {
        shot.transitionIn = { kind: "shutter", durationMs: 280, label: "THE PATTERN" };
      } else {
        shot.transitionIn = { kind: "slab-wipe", durationMs: 300, label: "THE CHANGE" };
      }
    }

    const scene: AutoReelScene = {
      id: sceneId,
      act: group.act,
      title: sceneTitle(group.act),
      narration,
      outputStartMs: firstShot.startMs,
      outputEndMs: lastShot.endMs,
      sourceStartMs: timing.sourceStartMs,
      sourceEndMs: timing.sourceEndMs,
      shots: sceneShots,
      reason:
        narrative.analysis.sentences
          .filter((sentence) => groupSentenceIndexes.includes(sentence.index))
          .map((sentence) => sentence.decision)
          .join(" ") || `Selected for the ${group.act} beat.`,
    };
    scenes.push(scene);
    allShots.push(...sceneShots);
  }

  if (allShots.length === 0) {
    throw new AutoReelPlanError("Auto Reel could not storyboard any visual shots from the selected speech.");
  }

  // Ensure contiguous output coverage before snapping.
  allShots.sort((a, b) => a.startMs - b.startMs);
  allShots[0].startMs = 0;
  allShots[allShots.length - 1].endMs = speech.durationMs;
  for (let i = 1; i < allShots.length; i += 1) {
    allShots[i].startMs = allShots[i - 1].endMs;
  }

  // Snap visual shot boundaries to the strongest nearby music beat. Speech is
  // never cut or moved, so lip sync stays exact; only the visual edit lands on
  // the beat (within ±150 ms while preserving minimum shot lengths).
  const beatSnappedShots = new Set<string>();
  let snappedBoundaries = 0;
  if (beatMap.source === "music" && beatMap.beatsMs.length > 0) {
    const minShotMs = 720;
    let previous = 0;
    for (let i = 1; i < allShots.length; i += 1) {
      const shot = allShots[i];
      const original = shot.startMs;
      const nextStart = i + 1 < allShots.length ? allShots[i + 1].startMs : speech.durationMs;
      const snap = nearestBeatMs(original, beatMap, 185);
      if (
        snap !== null &&
        snap >= previous + minShotMs &&
        snap <= Math.min(original + 185, nextStart - minShotMs) &&
        snap >= original - 185
      ) {
        shot.startMs = snap;
        if (Math.abs(snap - original) <= 185) {
          beatSnappedShots.add(shot.id);
          snappedBoundaries += 1;
        }
      }
      previous = shot.startMs;
    }
    for (let i = 0; i < allShots.length; i += 1) {
      const shot = allShots[i];
      const previousShot = i > 0 ? allShots[i - 1] : null;
      const nextShot = i + 1 < allShots.length ? allShots[i + 1] : null;
      const snappedStart = shot.startMs;
      const endMs = nextShot ? nextShot.startMs : speech.durationMs;
      shot.endMs = endMs;
      if (previousShot) previousShot.endMs = snappedStart;
      if (beatSnappedShots.has(shot.id)) {
        shot.beatSnapped = true;
        const scene = scenes.find((entry) => entry.id === shot.sceneId);
        if (scene) scene.outputStartMs = Math.min(scene.outputStartMs, shot.startMs);
      }
    }
    // Repairs shot ordering/edge values after boundary updates.
    allShots[0].startMs = 0;
    allShots[allShots.length - 1].endMs = speech.durationMs;
    for (const scene of scenes) {
      scene.outputStartMs = Math.max(0, Math.min(scene.shots[0].startMs, ...scene.shots.map((shot) => shot.startMs)));
      scene.outputEndMs = Math.min(speech.durationMs, Math.max(...scene.shots.map((shot) => shot.endMs)));
    }
  }

  // Global ASS layers/cue timings should never escape the final duration.
  const clampedScenes = scenes.map((scene) => ({
    ...scene,
    shots: scene.shots.map((shot) => clampShotVisualTimes(shot, speech.durationMs)),
  }));
  const shots = clampedScenes.flatMap((scene) => scene.shots);
  finalizeCaptionsForDuration(speech.captions, speech.durationMs);

  // Music/beat sync summary for this edit.
  const beatSyncNotes: string[] = [];
  if (beatMap.source === "music") {
    beatSyncNotes.push(...beatMap.notes);
    if (snappedBoundaries > 0) {
      beatSyncNotes.push(
        `${snappedBoundaries} visual shot boundar${snappedBoundaries === 1 ? "y was" : "ies were"} snapped to the detected beat grid; the speech master was untouched.`,
      );
    } else if (beatMap.beatsMs.length > 0) {
      beatSyncNotes.push(
        "No speech-driven visual boundary fell within 185 ms of the detected beat grid; cuts stayed on narrative timing and transition sound cues were placed against the nearest beat events.",
      );
    }
  } else {
    beatSyncNotes.push("No music supplied: timing follows speech phrases and intentional sound design (not a music bed).");
  }
  if (beatMap.source === "music" && beatMap.bpm === null) {
    warnings.push("Music was supplied but no stable BPM was detected; detected onsets are still used for sound cues.");
  }

  const cues = buildCues(shots, speech, beatMap);
  const musicInfo: AutoReelMusicInfo = {
    supplied: beatMap.source === "music",
    ...(beatMap.source === "music"
      ? { fileName: input.musicFileName }
      : {}),
    volume: beatMap.source === "music" ? 0.22 : 0,
    analysis: beatMap,
  };

  return {
    version: 1,
    sourceName: input.sourceName,
    brief,
    theme,
    width: AUTO_REEL_WIDTH,
    height: AUTO_REEL_HEIGHT,
    fps: AUTO_REEL_FPS,
    durationMs: speech.durationMs,
    speechDurationMs: speech.speechDurationMs,
    outroMs,
    transcriptModel: input.transcript.model || "local",
    transcriptLanguage: input.transcript.language || "en",
    analysis: narrative.analysis,
    speechRanges: speech.speechRanges,
    words: speech.words,
    captions: speech.captions,
    scenes: clampedScenes,
    shots,
    cues,
    music: musicInfo,
    soundMode: beatMap.source === "music" ? "music+sfx" : "sound-design",
    beatSyncNotes,
    warnings,
  };
}

function sceneTitle(act: AutoReelAct): string {
  switch (act) {
    case "hook":
      return "Hook";
    case "identity":
      return "Meet the speaker";
    case "growth":
      return "The shift";
    case "proof":
      return "The proof";
    case "payoff":
    default:
      return "Payoff";
  }
}

function finalizeCaptionsForDuration(captions: AutoReelCaptionChunk[], durationMs: number): void {
  for (const caption of captions) {
    caption.startMs = Math.max(0, Math.min(durationMs, caption.startMs));
    caption.endMs = Math.max(caption.startMs + 160, Math.min(durationMs, caption.endMs));
  }
}

function clampShotVisualTimes(shot: AutoReelShot, durationMs: number): AutoReelShot {
  const clampVisualLine = (line: AutoReelTimedLine): AutoReelTimedLine => ({
    ...line,
    atMs: clampMs(line.atMs, shot.startMs, shot.endMs, 90),
  });
  const visual = { ...shot.visual };
  if ("lines" in visual) {
    visual.lines = visual.lines.map(clampVisualLine);
  }
  if ("panelAtMs" in visual) visual.panelAtMs = clampMs(visual.panelAtMs, shot.startMs, shot.endMs, 50);
  if ("accentBarAtMs" in visual) visual.accentBarAtMs = clampMs(visual.accentBarAtMs, shot.startMs, shot.endMs, 40);
  if ("motifAtMs" in visual) visual.motifAtMs = clampMs(visual.motifAtMs, shot.startMs, shot.endMs, 100);
  if ("nameAtMs" in visual) visual.nameAtMs = clampMs(visual.nameAtMs, shot.startMs, shot.endMs, 120);
  if ("memberAtMs" in visual) visual.memberAtMs = clampMs(visual.memberAtMs, shot.startMs, shot.endMs, 120);
  if ("affiliationAtMs" in visual) visual.affiliationAtMs = clampMs(visual.affiliationAtMs, shot.startMs, shot.endMs, 120);
  if ("badgeAtMs" in visual) visual.badgeAtMs = clampMs(visual.badgeAtMs, shot.startMs, shot.endMs, 140);
  if ("cardBorderAtMs" in visual) visual.cardBorderAtMs = clampMs(visual.cardBorderAtMs, shot.startMs, shot.endMs, 60);
  if ("seriesAtMs" in visual) visual.seriesAtMs = visual.seriesAtMs.map((time) => clampMs(time, shot.startMs, shot.endMs, 80));
  if ("noteAtMs" in visual) visual.noteAtMs = clampMs(visual.noteAtMs, shot.startMs, shot.endMs, 120);
  if ("barsAtMs" in visual) visual.barsAtMs = clampMs(visual.barsAtMs, shot.startMs, shot.endMs, 250);
  if ("trendAtMs" in visual) visual.trendAtMs = clampMs(visual.trendAtMs, shot.startMs, shot.endMs, 160);
  if ("valueLabelAtMs" in visual) visual.valueLabelAtMs = clampMs(visual.valueLabelAtMs, shot.startMs, shot.endMs, 160);
  if ("contextAtMs" in visual) visual.contextAtMs = clampMs(visual.contextAtMs, shot.startMs, shot.endMs, 100);
  if ("causeAtMs" in visual) visual.causeAtMs = clampMs(visual.causeAtMs, shot.startMs, shot.endMs, 200);
  if ("ringAtMs" in visual) visual.ringAtMs = clampMs(visual.ringAtMs, shot.startMs, shot.endMs, 60);
  if ("stampAtMs" in visual) visual.stampAtMs = clampMs(visual.stampAtMs, shot.startMs, shot.endMs, 200);
  if ("chipAtMs" in visual) visual.chipAtMs = clampMs(visual.chipAtMs, shot.startMs, shot.endMs, 100);
  if ("wordRevealAtMs" in visual) visual.wordRevealAtMs = clampMs(visual.wordRevealAtMs, shot.startMs, shot.endMs, 120);
  if ("arrowAtMs" in visual) visual.arrowAtMs = clampMs(visual.arrowAtMs, shot.startMs, shot.endMs, 240);
  if ("endAtMs" in visual) {
    const maxEnd = Math.min(shot.endMs - 140, durationMs - 140);
    visual.endAtMs = Math.max(Math.max(shot.startMs + 100, maxEnd - 1300), Math.min(maxEnd, visual.endAtMs));
  }
  return { ...shot, visual };
}

function buildCues(
  shots: readonly AutoReelShot[],
  speech: SpeechBuildResult,
  beatMap: AutoReelBeatMap,
): AutoReelCue[] {
  const raw: Omit<AutoReelCue, "id">[] = [];
  const snapCue = (time: number, allowSnap = true): { atMs: number; beatSnapped: boolean } => {
    if (!allowSnap || beatMap.source !== "music" || beatMap.beatsMs.length === 0) {
      return { atMs: Math.max(0, Math.round(time)), beatSnapped: false };
    }
    const snapped = nearestBeatMs(time, beatMap, 95);
    return snapped !== null
      ? { atMs: snapped, beatSnapped: true }
      : { atMs: Math.max(0, Math.round(time)), beatSnapped: false };
  };
  const push = (
    atMs: number,
    type: AutoReelCue["type"],
    strength: number,
    reason: string,
    options: { allowSnap?: boolean } = {},
  ) => {
    if (atMs < 0 || atMs >= speech.durationMs) return;
    const snapped = snapCue(atMs, options.allowSnap ?? true);
    raw.push({
      atMs: snapped.atMs,
      type,
      strength: Math.max(0.2, Math.min(1, Math.round(strength * 100) / 100)),
      reason,
      ...(snapped.beatSnapped ? { beatSnapped: true } : {}),
    });
  };

  for (const shot of shots) {
    if (shot.transitionIn) {
      const boundaryMs = shot.startMs;
      push(boundaryMs - 130, "whoosh", 0.72, `Lead-in whoosh for ${shot.transitionIn.kind} transition`);
      push(boundaryMs, "transition", 0.9, `${shot.transitionIn.kind} transition${shot.beatSnapped ? " on the beat grid" : ""}`);
      if (shot.kind === "graphic-stat" || shot.kind === "graphic-chart") {
        push(boundaryMs + Math.min(110, shot.transitionIn.durationMs / 2), "impact", 1, `${shot.kind} hit`);
      }
    }
    const visual = shot.visual;
    if (visual.layout === "hook-panel") {
      visual.lines.forEach((line, index) => push(line.atMs, "pop", index === 0 ? 0.8 : 0.62, `Hook line "${line.text}"`, { allowSnap: false }));
      push(visual.motifAtMs, "tick", 0.45, "Hook motif begins");
    } else if (visual.layout === "identity-card") {
      push(visual.nameAtMs, "impact", 0.82, `Name reveal: ${visual.name}`, { allowSnap: false });
      push(visual.affiliationAtMs, "pop", 0.58, `Affiliation reveal: ${visual.affiliation}`, { allowSnap: false });
      push(visual.badgeAtMs, "tick", 0.55, `Badge reveal: ${visual.badge}`, { allowSnap: false });
    } else if (visual.layout === "growth-chart") {
      push(visual.barsAtMs, "rise", 0.78, "Growth bars rise");
      push(visual.trendAtMs, "pop", 0.7, `Trend callout: ${visual.trendLabel}`, { allowSnap: false });
    } else if (visual.layout === "proof-speaker") {
      push(visual.accentLineAtMs, "tick", 0.45, "Proof panel accent enters", { allowSnap: false });
    } else if (visual.layout === "proof-stat") {
      push(visual.ringAtMs, "rise", 0.9, `Stat ring animates to ${visual.valueText}`);
      push(visual.causeAtMs, "pop", 0.62, `Cause label: ${visual.causeLabel}`, { allowSnap: false });
      push(visual.stampAtMs, "stamp", 1, `Cause stamp: ${visual.cause}`, { allowSnap: false });
    } else if (visual.layout === "payoff-quote") {
      push(visual.wordRevealAtMs, "pop", 0.72, "Payoff quote reveal", { allowSnap: false });
      push(visual.chipAtMs, "tick", 0.42, `Quote chip: ${visual.chip}`, { allowSnap: false });
    } else if (visual.layout === "payoff-kinetic") {
      push(visual.arrowAtMs, "stamp", 0.86, "Payoff arrow and claim land");
      push(visual.endAtMs, "outro", 0.74, "End lockup lands after speech", { allowSnap: true });
    }
  }
  // Keep one strongest cue per ~70ms window and sort chronologically.
  raw.sort((a, b) => a.atMs - b.atMs || b.strength - a.strength);
  const kept: Omit<AutoReelCue, "id">[] = [];
  for (const cue of raw) {
    const previous = kept[kept.length - 1];
    if (previous && Math.abs(previous.atMs - cue.atMs) < 70) {
      if (cue.strength > previous.strength) kept[kept.length - 1] = cue;
      continue;
    }
    kept.push(cue);
  }
  return kept.map((cue, index) => ({
    ...cue,
    id: `cue-${String(index + 1).padStart(2, "0")}`,
  }));
}

/**
 * Serialisable plan summary helper for logs/tests. Not persisted into the
 * render record; the full plan goes into the API complete payload / proof
 * sidecar.
 */
export function summarizeAutoReelPlan(plan: AutoReelPlan): Record<string, unknown> {
  return {
    source: plan.sourceName,
    durationMs: plan.durationMs,
    speechDurationMs: plan.speechDurationMs,
    scenes: plan.scenes.map((scene) => ({
      act: scene.act,
      startMs: scene.outputStartMs,
      endMs: scene.outputEndMs,
      shots: scene.shots.map((shot) => ({
        id: shot.id,
        kind: shot.kind,
        startMs: shot.startMs,
        endMs: shot.endMs,
        transition: shot.transitionIn?.kind ?? null,
        beatSnapped: shot.beatSnapped ?? false,
      })),
    })),
    music: {
      supplied: plan.music.supplied,
      mode: plan.soundMode,
      bpm: plan.music.analysis.bpm,
      beatCount: plan.music.analysis.beatsMs.length,
      onsetCount: plan.music.analysis.onsetsMs.length,
    },
    cues: plan.cues.length,
    captions: plan.captions.length,
    warnings: plan.warnings,
  };
}

/** Helper used by tests and renderer metadata to report edit decisions. */
export function describePlanDecision(plan: AutoReelPlan): string {
  return plan.analysis.notes.join(" ");
}

export { themeAccentColor };

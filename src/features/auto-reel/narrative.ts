/**
 * Transparent heuristic narrative planning for Auto Reel.
 *
 * This is deliberately explainable editorial logic, not a pretend LLM: it
 * splits the local Whisper words into sentences, scores them for five story
 * roles, extracts concrete facts (name, affiliation, duration, numeric proof)
 * and selects a coherent hook -> identity -> growth -> proof -> payoff arc
 * under a duration budget. Every sentence gets a recorded score and decision.
 */

import type { Transcript } from "@/features/rendering/contracts";
import type {
  AutoReelAct,
  AutoReelCaptionChunk,
  AutoReelEntities,
  AutoReelNarrativeAnalysis,
  AutoReelSentence,
  AutoReelSpeechRange,
  AutoReelWord,
} from "./contracts";

export interface NarrativeWord {
  text: string;
  clean: string;
  startMs: number;
  endMs: number;
  sentenceIndex: number;
}

export interface NarrativeSentence {
  index: number;
  text: string;
  startMs: number;
  endMs: number;
  words: NarrativeWord[];
}

export interface SpeechBuildInput {
  selectedGroups: { act: AutoReelAct; sentenceIndexes: number[] }[];
  sentences: NarrativeSentence[];
  sourceDurationMs: number;
  outroMs: number;
  emphasisWords?: readonly string[];
}

export interface SpeechBuildResult {
  speechRanges: AutoReelSpeechRange[];
  words: AutoReelWord[];
  captions: AutoReelCaptionChunk[];
  speechDurationMs: number;
  durationMs: number;
  sceneTiming: {
    act: AutoReelAct;
    sentenceIndexes: number[];
    outputStartMs: number;
    outputEndMs: number;
    sourceStartMs: number;
    sourceEndMs: number;
  }[];
}

const CLEAN_EDGE = /^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu;
const SENTENCE_END = /[.!?…]["'”’)\]]*$/;

const STOP_WORDS = new Set([
  "a", "an", "the", "and", "or", "but", "so", "to", "of", "in", "on", "at",
  "for", "from", "with", "towards", "toward", "about", "as", "by", "is", "are",
  "was", "were", "be", "been", "being", "has", "have", "had", "do", "does",
  "did", "i", "my", "me", "we", "our", "you", "your", "it", "its", "this",
  "that", "these", "those", "they", "their", "he", "she", "his", "her", "them",
  "myself", "everyone", "all", "very", "really", "just", "also", "then", "than",
  "when", "where", "which", "who", "what", "how", "why", "can", "could", "will",
  "would", "should", "gradually", "increased", "increase", "managed", "last",
  "know", "bring", "said", "rightly",
]);

const NUMBER_WORDS: Record<string, number> = {
  one: 1, two: 2, three: 3, four: 4, five: 5, six: 6,
  seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12,
};

const HOOK_TERMS = [
  "good", "teachers", "bring", "best", "students", "secret", "truth", "why",
  "how", "never", "stop", "change", "imagine", "listen", "rule", "rules",
  "mistake", "lesson", "everyone", "nobody", "most", "people", "learn",
];
const IDENTITY_TERMS = [
  "myself", "name", "proud", "member", "family", "hello", "introduce",
  "represent", "belong", "years",
];
const GROWTH_TERMS = [
  "curiosity", "interest", "studies", "study", "learning", "improved",
  "improve", "increased", "increase", "grown", "growth", "changed", "positive",
  "brightest", "better", "skills", "confidence", "gradually",
];
const PROOF_TERMS = [
  "managed", "score", "scored", "percentage", "percent", "grade", "result",
  "marks", "achieved", "school", "class", "rank", "topper", "passed",
];
const PAYOFF_TERMS = [
  "helped", "help", "lot", "thinking", "ability", "increased", "changed",
  "confidence", "future", "dream", "became", "realized", "grateful", "thank",
  "believe", "transformed", "better",
];

const EMPHASIS_DEFAULT = new Set([
  "best", "teachers", "curiosity", "interest", "increased", "graduated",
  "helped", "thinking", "ability", "believe", "proud", "years", "because",
]);

export function cleanToken(text: string): string {
  return text.replace(CLEAN_EDGE, "").trim();
}

function normalizeText(text: string): string {
  return text
    .replace(/\s+/g, " ")
    .replace(/\s+([,.;:!?])/g, "$1")
    .trim();
}

function titleCase(value: string): string {
  return value
    .split(/\s+/)
    .filter(Boolean)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(" ");
}

function countMatches(tokens: string[], terms: readonly string[]): number {
  const set = new Set(tokens);
  return terms.reduce((sum, term) => (set.has(term) ? sum + 1 : sum), 0);
}

export interface FlattenedTranscript {
  words: NarrativeWord[];
  sentences: NarrativeSentence[];
  language: string;
  model: string;
}

/**
 * Flatten word-level Whisper segments, then group them into sentences by
 * punctuation and real pauses. This works for both one-word Whisper segments
 * and multi-word transcript fixtures.
 */
export function readNarrativeTranscript(transcript: Transcript): FlattenedTranscript {
  const rawWords: { text: string; clean: string; startMs: number; endMs: number }[] = [];
  for (const segment of transcript.segments) {
    if (segment.words.length > 0) {
      for (const word of segment.words) {
        const text = word.text.trim();
        const clean = cleanToken(text);
        if (!clean) continue;
        const startMs = Math.max(0, Math.round(word.startMs));
        const endMs = Math.max(startMs + 20, Math.round(word.endMs));
        rawWords.push({ text, clean, startMs, endMs });
      }
    } else {
      const tokens = segment.text.trim().split(/\s+/).filter(Boolean);
      if (tokens.length === 0) continue;
      const span = Math.max(40, segment.endMs - segment.startMs);
      tokens.forEach((text, index) => {
        const clean = cleanToken(text);
        if (!clean) return;
        const startMs = Math.round(segment.startMs + (span * index) / tokens.length);
        const endMs = Math.round(segment.startMs + (span * (index + 1)) / tokens.length);
        rawWords.push({ text, clean, startMs, endMs: Math.max(startMs + 20, endMs) });
      });
    }
  }
  rawWords.sort((a, b) => a.startMs - b.startMs);

  const sentences: NarrativeSentence[] = [];
  let current: NarrativeWord[] = [];
  const flush = () => {
    if (current.length === 0) return;
    const index = sentences.length;
    const words = current.map((word) => ({ ...word, sentenceIndex: index }));
    const text = normalizeText(words.map((word) => word.text).join(" "));
    sentences.push({
      index,
      text,
      startMs: words[0].startMs,
      endMs: words[words.length - 1].endMs,
      words,
    });
    current = [];
  };

  rawWords.forEach((word, index) => {
    current.push({ ...word, sentenceIndex: 0 });
    const next = rawWords[index + 1];
    const gap = next ? next.startMs - word.endMs : 0;
    const endsSentence = SENTENCE_END.test(word.text.trim());
    if (endsSentence || !next || gap > 1100 || current.length >= 26) {
      flush();
    }
  });
  flush();

  const words = sentences.flatMap((sentence) => sentence.words);
  return {
    words,
    sentences,
    language: transcript.language || "en",
    model: transcript.model || "local",
  };
}

function scoreSentence(sentence: NarrativeSentence, index: number, total: number): AutoReelSentence["scores"] {
  const tokens = sentence.words.map((word) => word.clean.toLowerCase());
  const text = sentence.text.toLowerCase();
  const wordCount = sentence.words.length;
  const durationSec = (sentence.endMs - sentence.startMs) / 1000;

  let hook = countMatches(tokens, HOOK_TERMS) * 1.25;
  if (index === 0) hook += 1.2;
  if (index <= 2) hook += 0.5;
  if (/\b(how to|know how|why|never|rules?|secret)\b/.test(text)) hook += 1.4;
  if (wordCount >= 5 && wordCount <= 18) hook += 0.6;

  let identity = countMatches(tokens, IDENTITY_TERMS) * 1.2;
  if (/\b(myself|my name is|proud member|proud to be)\b/.test(text)) identity += 3.2;
  if (/\bmember of\b/.test(text)) identity += 1.8;
  if (/\bfrom the last\b/.test(text)) identity += 0.7;
  if (/\bhello everyone\b/.test(text)) identity += 0.5;

  let growth = countMatches(tokens, GROWTH_TERMS) * 1.1;
  if (/\bcuriosit\w*|\binterest\b|\bstudies\b/.test(text)) growth += 1.4;
  if (/\b(gradually|steadily|positive)\b/.test(text)) growth += 1.2;
  if (/\bbrightest\b/.test(text)) growth += 0.3;
  if (/\bthinking ability\b/.test(text)) growth += 1.0;

  let proof = countMatches(tokens, PROOF_TERMS) * 1.1;
  if (/\b\d+(?:\.\d+)?\s*(?:%|percent|percentage|marks?)\b/.test(text)) proof += 4.5;
  if (/\b\d{1,2}(?:st|nd|rd|th)\s*(?:grade|class|standard)\b/.test(text)) proof += 1.6;
  if (/\bmanaged\b/.test(text)) proof += 1.2;
  if (/\bbecause of\b/.test(text)) proof += 0.8;

  let payoff = countMatches(tokens, PAYOFF_TERMS) * 1.05;
  if (/\bhelped me\b/.test(text)) payoff += 2.4;
  if (/\bthinking ability\b/.test(text)) payoff += 2.8;
  if (/\bability\b/.test(text)) payoff += 1.0;
  if (/\bincreased\b/.test(text)) payoff += 1.0;
  if (index >= Math.max(0, total - 2)) payoff += 2.0;
  if (durationSec <= 8) payoff += 0.3;

  return {
    hook: Math.round(hook * 100) / 100,
    identity: Math.round(identity * 100) / 100,
    growth: Math.round(growth * 100) / 100,
    proof: Math.round(proof * 100) / 100,
    payoff: Math.round(payoff * 100) / 100,
  };
}

function bestActFor(scores: AutoReelSentence["scores"]): AutoReelAct {
  const entries = Object.entries(scores) as [AutoReelAct, number][];
  entries.sort((a, b) => b[1] - a[1]);
  return entries[0][1] > 0 ? entries[0][0] : "growth";
}

function topCandidate(
  scores: AutoReelSentence[],
  act: AutoReelAct,
  predicate: (sentence: AutoReelSentence) => boolean,
  minimum: number,
): number | null {
  const candidates = scores
    .filter((sentence) => predicate(sentence) && sentence.scores[act] >= minimum)
    .sort((a, b) => b.scores[act] - a.scores[act]);
  return candidates[0]?.index ?? null;
}

function combineContiguous(
  indexes: number[],
  anchor: number,
  sentences: NarrativeSentence[],
  mode: "proof" | "payoff",
): number[] {
  const result = [...indexes];
  const anchorSentence = sentences[anchor];
  if (!anchorSentence) return result;
  if (mode === "proof") {
    const next = sentences[anchor + 1];
    const nextDuration = next ? next.endMs - next.startMs : 0;
    const gap = next ? next.startMs - anchorSentence.endMs : 0;
    if (
      next &&
      gap <= 600 &&
      nextDuration <= 3600 &&
      /\b(because of|this is all because|thanks to|that is why)\b/i.test(next.text) &&
      !result.includes(next.index)
    ) {
      result.push(next.index);
    }
  } else {
    const prev = sentences[anchor - 1];
    const prevDuration = prev ? prev.endMs - prev.startMs : 0;
    const gap = prev ? anchorSentence.startMs - prev.endMs : 0;
    if (
      prev &&
      gap <= 600 &&
      prevDuration <= 4800 &&
      /\b(helped|believe me|helped me a lot)\b/i.test(prev.text) &&
      !result.includes(prev.index)
    ) {
      result.unshift(prev.index);
    }
  }
  return result;
}

export interface PlanNarrativeOptions {
  maxDurationMs?: number;
  minDurationMs?: number;
}

export interface NarrativePlanResult {
  analysis: AutoReelNarrativeAnalysis;
  sentences: NarrativeSentence[];
  selectedGroups: { act: AutoReelAct; sentenceIndexes: number[] }[];
}

export function planNarrative(
  transcript: Transcript,
  options: PlanNarrativeOptions = {},
): NarrativePlanResult {
  const flattened = readNarrativeTranscript(transcript);
  const sentences = flattened.sentences;
  const maxDurationMs = options.maxDurationMs ?? 36_000;
  if (sentences.length === 0) {
    return {
      analysis: {
        sentences: [],
        entities: { growthTerms: [], payoffTerms: [] },
        selectedSentenceIndexes: [],
        omittedSentenceIndexes: [],
        notes: ["No words with timings were found in the transcript."],
        method: "heuristic-transparent",
      },
      sentences,
      selectedGroups: [],
    };
  }

  const scored: AutoReelSentence[] = sentences.map((sentence) => {
    const scores = scoreSentence(sentence, sentence.index, sentences.length);
    return {
      index: sentence.index,
      text: sentence.text,
      startMs: sentence.startMs,
      endMs: sentence.endMs,
      wordCount: sentence.words.length,
      scores,
      bestAct: bestActFor(scores),
      selected: false,
      decision: "",
    } satisfies AutoReelSentence;
  });

  const chosen = new Map<AutoReelAct, number[]>();

  // Hook: earliest strong opening, never a greeting if a real hook exists.
  const hookIndex = topCandidate(
    scored,
    "hook",
    (sentence) => sentence.index <= Math.min(4, sentences.length - 1) && !/\bhello everyone\b/i.test(sentence.text),
    2.2,
  ) ?? 0;
  chosen.set("hook", [hookIndex]);

  const identityIndex = topCandidate(
    scored,
    "identity",
    (sentence) => sentence.index !== hookIndex,
    2.6,
  );
  if (identityIndex !== null) chosen.set("identity", [identityIndex]);

  const growthIndex = topCandidate(
    scored,
    "growth",
    (sentence) =>
      sentence.index !== hookIndex &&
      sentence.index !== identityIndex &&
      !/because of/i.test(sentence.text) &&
      !/\b(helped me|thinking ability)\b/i.test(sentence.text),
    2.2,
  );
  if (growthIndex !== null) chosen.set("growth", [growthIndex]);

  const proofIndex = topCandidate(
    scored,
    "proof",
    (sentence) =>
      sentence.index !== hookIndex &&
      sentence.index !== identityIndex &&
      sentence.index !== growthIndex &&
      (/\d/.test(sentence.text) || /\bpercent|percentage\b/i.test(sentence.text)),
    2.4,
  );
  if (proofIndex !== null) {
    chosen.set("proof", combineContiguous([proofIndex], proofIndex, sentences, "proof"));
  }

  const payoffIndex = topCandidate(
    scored,
    "payoff",
    (sentence) =>
      sentence.index !== hookIndex &&
      sentence.index !== identityIndex &&
      sentence.index !== growthIndex &&
      !(proofIndex !== null && (sentence.index === proofIndex || sentence.index === proofIndex + 1)),
    2.2,
  );
  if (payoffIndex !== null) {
    chosen.set("payoff", combineContiguous([payoffIndex], payoffIndex, sentences, "payoff"));
  }

  // Guarantee useful story coverage from remaining sentences when a role is absent.
  const used = new Set<number>([...chosen.values()].flat());
  const fillOrder: AutoReelAct[] = ["growth", "payoff", "proof", "identity"];
  for (const act of fillOrder) {
    if (chosen.has(act)) continue;
    const fallback = scored
      .filter((sentence) => !used.has(sentence.index) && sentence.wordCount >= 4)
      .sort((a, b) => b.scores[act] - a.scores[act])[0];
    if (fallback) {
      chosen.set(act, [fallback.index]);
      used.add(fallback.index);
    }
  }

  // Keep the arc in chronological order and trim optional later roles if the
  // target duration is exceeded; the hook and proof are protected.
  const orderedActs: AutoReelAct[] = ["hook", "identity", "growth", "proof", "payoff"];
  const groupDuration = (indexes: number[]) => {
    if (indexes.length === 0) return 0;
    const first = sentences[Math.min(...indexes)];
    const last = sentences[Math.max(...indexes)];
    return last.endMs - first.startMs;
  };
  const orderedChosen = orderedActs.filter((act) => chosen.has(act));
  let totalDuration = orderedChosen.reduce((sum, act) => sum + groupDuration(chosen.get(act) ?? []), 0);
  const dropCandidates = orderedActs
    .filter((act) => act !== "hook" && act !== "proof" && chosen.has(act))
    .sort((a, b) => {
      const sa = Math.max(...(chosen.get(a) ?? []).map((index) => scored[index].scores[a]));
      const sb = Math.max(...(chosen.get(b) ?? []).map((index) => scored[index].scores[b]));
      return sa - sb;
    });
  while (totalDuration > maxDurationMs && dropCandidates.length > 0) {
    const drop = dropCandidates.shift();
    if (!drop) break;
    totalDuration -= groupDuration(chosen.get(drop) ?? []);
    chosen.delete(drop);
  }
  // If still long, drop the cause/payoff companion sentence from the last group.
  if (totalDuration > maxDurationMs && (chosen.get("proof")?.length ?? 0) > 1) {
    const trimmed = chosen.get("proof")!.slice(0, 1);
    totalDuration -= groupDuration(chosen.get("proof")!) - groupDuration(trimmed);
    chosen.set("proof", trimmed);
  }
  if (totalDuration > maxDurationMs && (chosen.get("payoff")?.length ?? 0) > 1) {
    const trimmed = chosen.get("payoff")!.slice(-1);
    totalDuration -= groupDuration(chosen.get("payoff")!) - groupDuration(trimmed);
    chosen.set("payoff", trimmed);
  }

  const selectedGroups = orderedActs
    .filter((act) => chosen.has(act))
    .map((act) => ({
      act,
      sentenceIndexes: [...new Set(chosen.get(act) ?? [])].sort((a, b) => a - b),
    }))
    .filter((group) => group.sentenceIndexes.length > 0)
    .sort((a, b) => {
      const firstA = sentences[a.sentenceIndexes[0]].startMs;
      const firstB = sentences[b.sentenceIndexes[0]].startMs;
      return firstA - firstB;
    });

  const selectedIndexes = new Set(selectedGroups.flatMap((group) => group.sentenceIndexes));
  const omitted = scored.filter((sentence) => !selectedIndexes.has(sentence.index));

  for (const sentence of scored) {
    const group = selectedGroups.find((entry) => entry.sentenceIndexes.includes(sentence.index));
    if (group) {
      sentence.selected = true;
      sentence.decision = `Selected as ${group.act.toUpperCase()} (${sentence.scores[group.act].toFixed(1)} role score).`;
    } else {
      const reason =
        totalDuration > maxDurationMs
          ? "omitted to fit the Reel duration budget"
          : sentence.index > 0 &&
              sentences[sentence.index - 1] &&
              sentence.index < sentences.length - 1 &&
              (sentence.scores.growth > 1 || sentence.scores.payoff > 1)
            ? "omitted as a lower-priority bridge; the selected arc stays coherent without it"
            : "omitted because it scored below the selected story beats";
      sentence.decision = `Not selected (${sentence.bestAct} ${sentence.scores[sentence.bestAct].toFixed(1)}): ${reason}.`;
    }
  }

  const entities = extractEntities(selectedGroups, sentences);
  const notes = [
    `Heuristic transcript planning scored ${sentences.length} sentences across hook / identity / growth / proof / payoff; no LLM or paid API is used.`,
    `Selected ${selectedGroups.length} beats in chronological order (${selectedGroups.map((group) => group.act).join(" → ")}) within a ${Math.round(maxDurationMs / 1000)}s target.`,
    omitted.length > 0
      ? `${omitted.length} lower-priority sentence${omitted.length === 1 ? "" : "s"} omitted: ${omitted
          .map((sentence) => `#${sentence.index + 1}`)
          .join(", ")}.`
      : "No sentences were omitted.",
  ];
  if (entities.metric) {
    notes.push(`Numeric proof extracted: ${entities.metric.display}${entities.metric.label ? ` (${entities.metric.label})` : ""}.`);
  } else {
    notes.push("No numeric proof was detected; the proof beat remains text-led rather than inventing a number.");
  }

  return {
    analysis: {
      sentences: scored,
      entities,
      selectedSentenceIndexes: [...selectedIndexes].sort((a, b) => a - b),
      omittedSentenceIndexes: omitted.map((sentence) => sentence.index),
      notes,
      method: "heuristic-transparent",
    },
    sentences,
    selectedGroups,
  };
}

function wordsOf(sentences: NarrativeSentence[], indexes: number[]): NarrativeWord[] {
  return indexes.flatMap((index) => sentences[index]?.words ?? []);
}

function allText(words: NarrativeWord[]): string {
  return normalizeText(words.map((word) => word.text).join(" "));
}

export function extractEntities(
  selectedGroups: { act: AutoReelAct; sentenceIndexes: number[] }[],
  sentences: NarrativeSentence[],
): AutoReelEntities {
  const selectedText = selectedGroups
    .map((group) => allText(wordsOf(sentences, group.sentenceIndexes)))
    .join(" ");
  const fullText = allText(sentences.flatMap((sentence) => sentence.words));
  const identityText = selectedGroups
    .filter((group) => group.act === "identity")
    .map((group) => allText(wordsOf(sentences, group.sentenceIndexes)))
    .join(" ");
  const proofText = selectedGroups
    .filter((group) => group.act === "proof")
    .map((group) => allText(wordsOf(sentences, group.sentenceIndexes)))
    .join(" ");
  const growthText = selectedGroups
    .filter((group) => group.act === "growth")
    .map((group) => allText(wordsOf(sentences, group.sentenceIndexes)))
    .join(" ");

  const entities: AutoReelEntities = { growthTerms: [], payoffTerms: [] };

  // Name after self-introduction words (case-insensitive; preserve spoken spelling).
  const identitySource = identityText || selectedText;
  const nameMatch =
    /\b(?:myself|my name is|i am|i'm|i am called)\s+([\p{L}][\p{L}'’-]+(?:\s+[\p{L}][\p{L}'’-]+)?)/iu.exec(
      identitySource,
    );
  if (nameMatch) {
    const raw = nameMatch[1].replace(/[.,!?]+$/g, "");
    const first = raw.split(/\s+/)[0];
    const blocked = new Set(["a", "an", "the", "proud", "member", "from", "here", "very", "so"]);
    if (!blocked.has(first.toLowerCase())) entities.name = titleCase(raw);
  }

  const causeMatch = /\bbecause of\s+([\p{L}][\p{L}'’-]+(?:\s+[\p{L}][\p{L}'’-]+)?)/iu.exec(
    proofText || selectedText || fullText,
  );
  if (causeMatch) {
    const raw = causeMatch[1].replace(/[.,!?]+$/g, "").split(/\s+/)[0];
    if (raw && raw.toLowerCase() !== (entities.name ?? "").toLowerCase()) {
      entities.cause = titleCase(raw);
    }
  }
  const familyMatch = /\bmember of (?:the\s+)?([\p{L}][\p{L}'’-]+)(?:\s+family)?/iu.exec(
    identitySource,
  );
  if (familyMatch) {
    const candidate = familyMatch[1].replace(/[.,!?]+$/g, "");
    if (candidate.toLowerCase() !== (entities.name ?? "").toLowerCase()) {
      entities.affiliation = titleCase(candidate);
    }
  }
  if (!entities.affiliation && entities.cause) entities.affiliation = entities.cause;

  const durationMatch = /\b(\d+|one|two|three|four|five|six|seven|eight|nine|ten)\s+years?\b/i.exec(
    selectedText || fullText,
  );
  if (durationMatch) {
    const raw = durationMatch[1].toLowerCase();
    const count = /^\d+$/.test(raw) ? Number(raw) : NUMBER_WORDS[raw];
    if (count) entities.duration = `${count} YEAR${count === 1 ? "" : "S"}`;
  }

  // Numeric proof.
  const metricMatch =
    /(\d+(?:\.\d+)?)\s*(%|percent|percentage|marks?|points?|k\b|lakh|crore)/i.exec(proofText) ??
    /(?:scored?|managed|achieved|got|secured|earned)\s+(\d+(?:\.\d+)?)\s*(%|percent|percentage|marks?)?/i.exec(
      proofText,
    );
  if (metricMatch) {
    const value = Number(metricMatch[1]);
    const unit = (metricMatch[2] ?? "").toLowerCase();
    const suffix = /%|percent|percentage/.test(unit) ? "%" : unit.includes("mark") ? " MARKS" : "";
    const gradeMatch =
      /\b(?:in|of)\s+(?:my\s+)?(\d{1,2}(?:st|nd|rd|th))\s*(?:grade|class|standard)\b/i.exec(proofText) ??
      /\b(\d{1,2}(?:st|nd|rd|th))\s*(?:grade|class|standard)\b/i.exec(proofText);
    const label = gradeMatch
      ? `${gradeMatch[1].toUpperCase()} GRADE`
      : /\b(?:board|exam|semester|test)\b/i.exec(proofText)?.[0]?.toUpperCase() ?? "RESULT";
    if (Number.isFinite(value) && value > 0) {
      entities.metric = {
        value,
        suffix: suffix.trim(),
        display: `${Number.isInteger(value) ? value : value.toFixed(1)}${suffix}`,
        label,
      };
    }
  }

  const growthTokens = growthText
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .split(/\s+/)
    .map((token) => token.toLowerCase())
    .filter((token) => token.length > 3 && !STOP_WORDS.has(token));
  const growthSeen = new Set<string>();
  for (const token of growthTokens) {
    if (growthSeen.has(token)) continue;
    growthSeen.add(token);
    entities.growthTerms.push(token.toUpperCase());
    if (entities.growthTerms.length >= 2) break;
  }
  if (entities.growthTerms.length === 0) {
    entities.growthTerms = ["GROWTH", "MOMENTUM"];
  }

  // Payoff terms prefer the concrete "thinking ability" style phrase.
  const payoffText = selectedGroups
    .filter((group) => group.act === "payoff")
    .map((group) => allText(wordsOf(sentences, group.sentenceIndexes)))
    .join(" ");
  const abilityMatch = /\b([\p{L}]+)\s+(ability|skills?|confidence|mindset)\b/iu.exec(payoffText);
  if (abilityMatch) {
    entities.payoffTerms = [
      abilityMatch[1].toUpperCase(),
      abilityMatch[2].toUpperCase(),
    ];
  } else {
    const payoffTokens = payoffText
      .replace(/[^\p{L}\p{N}\s]/gu, " ")
      .split(/\s+/)
      .map((token) => token.toLowerCase())
      .filter((token) => token.length > 4 && !STOP_WORDS.has(token));
    entities.payoffTerms = [...new Set(payoffTokens)].slice(0, 2).map((token) => token.toUpperCase());
    if (entities.payoffTerms.length === 0) entities.payoffTerms = ["THINKING", "ABILITY"];
  }

  return entities;
}

export function buildSpeechTimeline(input: SpeechBuildInput): SpeechBuildResult {
  const { selectedGroups, sentences, sourceDurationMs, outroMs } = input;
  const emphasis = new Set(
    [...EMPHASIS_DEFAULT, ...(input.emphasisWords ?? []).map((word) => word.toLowerCase())],
  );
  const speechRanges: AutoReelSpeechRange[] = [];
  const words: AutoReelWord[] = [];
  const sceneTiming: SpeechBuildResult["sceneTiming"] = [];
  let cursorOutMs = 0;
  const PAUSE_SPLIT_MS = 480;
  const EDGE_PAD_MS = 70;

  for (const group of selectedGroups) {
    const groupWords = wordsOf(sentences, group.sentenceIndexes).sort(
      (a, b) => a.startMs - b.startMs,
    );
    if (groupWords.length === 0) continue;
    const groupOutStart = cursorOutMs;
    const groupSourceStart = Math.max(0, groupWords[0].startMs - EDGE_PAD_MS);

    // Build source intervals, tightening any long internal pause to a small
    // bridge (or dropping it) without cutting through a word.
    const intervals: { sourceStartMs: number; sourceEndMs: number; outputStartMs: number }[] = [];
    let intervalStart = groupSourceStart;
    let prevWord = groupWords[0];
    for (let i = 1; i < groupWords.length; i += 1) {
      const word = groupWords[i];
      const gap = word.startMs - prevWord.endMs;
      if (gap > PAUSE_SPLIT_MS) {
        const intervalEnd = Math.min(sourceDurationMs, prevWord.endMs + EDGE_PAD_MS);
        const interval = {
          sourceStartMs: Math.round(intervalStart),
          sourceEndMs: Math.round(Math.max(intervalStart + 60, intervalEnd)),
          outputStartMs: cursorOutMs,
        };
        intervals.push(interval);
        cursorOutMs += interval.sourceEndMs - interval.sourceStartMs;
        intervalStart = Math.max(0, word.startMs - EDGE_PAD_MS);
      }
      prevWord = word;
    }
    {
      const intervalEnd = Math.min(sourceDurationMs, prevWord.endMs + EDGE_PAD_MS);
      const interval = {
        sourceStartMs: Math.round(intervalStart),
        sourceEndMs: Math.round(Math.max(intervalStart + 60, intervalEnd)),
        outputStartMs: cursorOutMs,
      };
      intervals.push(interval);
      cursorOutMs += interval.sourceEndMs - interval.sourceStartMs;
    }

    const rangesForGroup: AutoReelSpeechRange[] = intervals.map((interval) => ({
      sourceStartMs: interval.sourceStartMs,
      sourceEndMs: interval.sourceEndMs,
      outputStartMs: interval.outputStartMs,
      outputEndMs: interval.outputStartMs + (interval.sourceEndMs - interval.sourceStartMs),
    }));
    speechRanges.push(...rangesForGroup);

    for (const word of groupWords) {
      const containing =
        rangesForGroup.find(
          (range) => word.startMs >= range.sourceStartMs - 2 && word.startMs < range.sourceEndMs + 2,
        ) ??
        [...rangesForGroup].reverse().find((range) => word.startMs >= range.sourceStartMs - 2) ??
        rangesForGroup[rangesForGroup.length - 1];
      const mapTime = (sourceMs: number) =>
        Math.max(
          containing.outputStartMs,
          Math.min(
            containing.outputEndMs,
            containing.outputStartMs + (sourceMs - containing.sourceStartMs),
          ),
        );
      const startMs = Math.round(mapTime(word.startMs));
      const endMs = Math.round(Math.max(startMs + 40, mapTime(word.endMs)));
      words.push({
        text: word.text,
        clean: word.clean,
        startMs,
        endMs,
        sourceStartMs: word.startMs,
        sourceEndMs: word.endMs,
        sentenceIndex: word.sentenceIndex,
        ...(emphasis.has(word.clean.toLowerCase()) ? { emphasis: true } : {}),
      });
    }

    sceneTiming.push({
      act: group.act,
      sentenceIndexes: group.sentenceIndexes,
      outputStartMs: groupOutStart,
      outputEndMs: cursorOutMs,
      sourceStartMs: Math.round(groupSourceStart),
      sourceEndMs: Math.round(groupSourceStart),
    });
  }

  // Recompute exact source group end from final interval in case of pause tightening.
  for (const timing of sceneTiming) {
    const groupRanges = speechRanges.filter(
      (range) => range.outputStartMs >= timing.outputStartMs && range.outputEndMs <= timing.outputEndMs,
    );
    if (groupRanges.length > 0) {
      timing.sourceStartMs = groupRanges[0].sourceStartMs;
      timing.sourceEndMs = groupRanges[groupRanges.length - 1].sourceEndMs;
    }
  }

  words.sort((a, b) => a.startMs - b.startMs);
  const speechDurationMs = Math.max(0, cursorOutMs);
  const durationMs = speechDurationMs + Math.max(0, outroMs);

  // Caption chunks: short readable phrases with real word timings.
  const captions: AutoReelCaptionChunk[] = [];
  let chunkWords: AutoReelWord[] = [];
  const pushChunk = (nextStart: number | null) => {
    if (chunkWords.length === 0) return;
    const startMs = chunkWords[0].startMs;
    const last = chunkWords[chunkWords.length - 1];
    const naturalEnd = last.endMs + 240;
    const endMs = Math.max(startMs + 260, nextStart !== null ? Math.min(naturalEnd, nextStart - 20) : Math.min(durationMs, naturalEnd));
    captions.push({
      id: `cap-${String(captions.length + 1).padStart(2, "0")}`,
      startMs,
      endMs: Math.min(durationMs, endMs),
      text: normalizeText(chunkWords.map((word) => word.text).join(" ")),
      words: chunkWords.map((word) => ({ ...word })),
    });
    chunkWords = [];
  };
  for (let i = 0; i < words.length; i += 1) {
    const word = words[i];
    const prev = chunkWords[chunkWords.length - 1];
    const currentLength = normalizeText(chunkWords.map((entry) => entry.text).join(" ")).length;
    const gap = prev ? word.startMs - prev.endMs : 0;
    const sentenceBreak = prev && prev.sentenceIndex !== word.sentenceIndex;
    const shouldBreak =
      chunkWords.length >= 6 ||
      currentLength + word.text.length + 1 > 42 ||
      gap > 620 ||
      sentenceBreak;
    if (shouldBreak && chunkWords.length > 0) {
      pushChunk(word.startMs);
    }
    chunkWords.push(word);
  }
  pushChunk(null);
  // Avoid a lonely one-word trailing caption by merging it back when it fits.
  for (let i = captions.length - 1; i > 0; i -= 1) {
    const tail = captions[i];
    const prev = captions[i - 1];
    const tailWordCount = tail.words.length;
    if (tailWordCount === 1 && tail.words[0].sentenceIndex === prev.words[prev.words.length - 1].sentenceIndex) {
      const merged = normalizeText(`${prev.text} ${tail.text}`);
      if (merged.length <= 44) {
        prev.text = merged;
        prev.words = [...prev.words, ...tail.words];
        prev.endMs = tail.endMs;
        captions.splice(i, 1);
      }
    }
  }
  for (let i = 0; i < captions.length - 1; i += 1) {
    if (captions[i].endMs > captions[i + 1].startMs - 10) {
      captions[i].endMs = Math.max(captions[i].startMs + 180, captions[i + 1].startMs - 10);
    }
  }

  return {
    speechRanges,
    words,
    captions,
    speechDurationMs,
    durationMs,
    sceneTiming,
  };
}

/**
 * Map an output-clock time back to the raw source clock using the selected
 * speech intervals. Returns null when the time is in the outro (gaps never
 * exist on the speech master because intervals are concatenated).
 */
export function mapOutputToSource(
  outputMs: number,
  ranges: readonly AutoReelSpeechRange[],
): number | null {
  if (ranges.length === 0) return null;
  for (const range of ranges) {
    if (outputMs >= range.outputStartMs && outputMs < range.outputEndMs) {
      return range.sourceStartMs + (outputMs - range.outputStartMs);
    }
  }
  const first = ranges[0];
  if (outputMs < first.outputStartMs) return first.sourceStartMs;
  const last = ranges[ranges.length - 1];
  if (outputMs >= last.outputEndMs) return last.sourceEndMs;
  return null;
}

/** Split a visual shot's output range into source trim ranges. */
export function sourceTrimsForOutputRange(
  outputStartMs: number,
  outputEndMs: number,
  ranges: readonly AutoReelSpeechRange[],
  sourceDurationMs: number,
  trailingFreezeMs = 0,
): { sourceStartMs: number; sourceEndMs: number }[] {
  const trims: { sourceStartMs: number; sourceEndMs: number }[] = [];
  for (const range of ranges) {
    const start = Math.max(outputStartMs, range.outputStartMs);
    const end = Math.min(outputEndMs, range.outputEndMs);
    if (end <= start + 1) continue;
    const sourceStart = range.sourceStartMs + (start - range.outputStartMs);
    const sourceEnd = range.sourceStartMs + (end - range.outputStartMs);
    const clampedStart = Math.max(0, Math.min(sourceDurationMs - 20, Math.round(sourceStart)));
    const clampedEnd = Math.max(clampedStart + 20, Math.min(sourceDurationMs, Math.round(sourceEnd)));
    if (clampedEnd > clampedStart + 10) {
      trims.push({ sourceStartMs: clampedStart, sourceEndMs: clampedEnd });
    }
  }
  if (trims.length === 0) {
    const last = ranges[ranges.length - 1];
    if (last) {
      const fallbackStart = Math.max(0, Math.min(sourceDurationMs - 40, last.sourceEndMs - 300));
      trims.push({ sourceStartMs: fallbackStart, sourceEndMs: Math.min(sourceDurationMs, last.sourceEndMs) });
    }
  }
  return trims;
}

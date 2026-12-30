/**
 * Deterministic phrase planner shared by every Zetta editing style.
 *
 * Turns a manual phrase sheet (one phrase per line) or a Whisper transcript
 * into timed `TimelinePhrase[]`, including word-level timings used by the
 * kinetic caption renderer. Pure functions only: no DOM, no clock, no random.
 */

import type {
  TimelinePhrase,
  TimelinePhraseWord,
  Transcript,
  TranscriptSegment,
} from "@/features/rendering/contracts";
import type { PhraseEdit } from "@/features/studio/types";

export const MAX_SCRIPT_CHARS = 1200;
export const MAX_SCRIPT_PHRASES = 24;
export const MAX_CAPTION_CHARS = 96;
export const MAX_EMPHASIS_WORDS = 4;

export const BILLBOARD_SCRIPT_EXAMPLE = [
  "Make every *word* count",
  "Design is how it *works*",
  "Cut with *Zetta*",
].join("\n");

export const DEFAULT_PHRASE_PLAN_OPTIONS = {
  maxWordsPerPhrase: 5,
  maxPhraseDurationMs: 3000,
  pauseSplitMs: 700,
  /** Maximum tokens rendered in captions before the phrase is broken. */
  maxWords: 5,
} as const;

export interface PhrasePlanOptions {
  maxWordsPerPhrase?: number;
  maxPhraseDurationMs?: number;
  pauseSplitMs?: number;
}

export interface ParsedScriptLine {
  text: string;
  emphasis: readonly string[];
}

interface TimedWord {
  text: string;
  startMs: number;
  endMs: number;
}

const WORD_PATTERN = /[\p{L}\p{N}][\p{L}\p{N}'’-]*/gu;
const EMPHASIS_PATTERN = /\*([^*\n]+)\*/g;
const EDGE_PUNCTUATION_PATTERN = /^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu;
const SENTENCE_END_PATTERN = /[.!?…]["'”’)\]]*$/;

const STOP_WORDS = new Set([
  "a", "about", "after", "all", "also", "am", "an", "and", "are", "as", "at",
  "be", "been", "before", "being", "both", "but", "by", "can", "could", "did",
  "do", "does", "done", "each", "every", "few", "for", "from", "had", "has", "have",
  "he", "her", "here", "hers", "him", "his", "how", "i", "if", "in", "into",
  "is", "it", "its", "just", "me", "more", "most", "my", "no", "not", "of",
  "on", "one", "only", "or", "other", "our", "out", "over", "she", "should",
  "so", "some", "such", "than", "that", "the", "their", "them", "then",
  "there", "these", "they", "this", "those", "to", "too", "under", "up", "us",
  "very", "was", "we", "were", "what", "when", "where", "which", "who", "why",
  "will", "with", "would", "you", "your", "yours",
]);

function tokenLength(token: string): number {
  return Array.from(token).length;
}

function extractTokens(text: string): string[] {
  return text.match(WORD_PATTERN) ?? [];
}

function stripToken(token: string): string {
  return token.replace(EDGE_PUNCTUATION_PATTERN, "");
}

function truncateCaption(text: string, maxChars = MAX_CAPTION_CHARS): string {
  const collapsed = text.replace(/\s+/g, " ").trim();
  if (collapsed.length <= maxChars) return collapsed;
  return `${collapsed.slice(0, maxChars - 1).trimEnd()}…`;
}

function uniqueTokens(tokens: readonly string[]): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const token of tokens) {
    const cleaned = stripToken(token);
    if (!cleaned) continue;
    const key = cleaned.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(cleaned);
  }
  return result;
}

function longestToken(tokens: readonly string[]): string {
  let best = tokens[0] ?? "";
  for (const token of tokens) {
    if (tokenLength(token) > tokenLength(best)) best = token;
  }
  return best;
}

function parseLine(rawLine: string): ParsedScriptLine | null {
  const emphasis = uniqueTokens(
    Array.from(rawLine.matchAll(EMPHASIS_PATTERN)).flatMap((match) => extractTokens(match[1])),
  ).slice(0, MAX_EMPHASIS_WORDS);

  const withoutMarkers = rawLine.replace(/\*/g, "");
  const text = truncateCaption(withoutMarkers);
  if (!text || extractTokens(text).length === 0) return null;

  return { text, emphasis };
}

export function parseScriptLines(script: string): ParsedScriptLine[] {
  const lines: ParsedScriptLine[] = [];
  const bounded = script.slice(0, MAX_SCRIPT_CHARS);

  for (const rawLine of bounded.split(/\r?\n/)) {
    if (lines.length >= MAX_SCRIPT_PHRASES) break;
    const parsed = parseLine(rawLine);
    if (parsed) lines.push(parsed);
  }

  return lines;
}

export function chooseLeadWord(text: string, emphasis: readonly string[] = []): string {
  const tokens = extractTokens(text);
  if (tokens.length === 0) return "";

  if (emphasis.length > 0) {
    const tokenKeys = new Set(tokens.map((token) => token.toLowerCase()));
    const inCaption = emphasis
      .map(stripToken)
      .filter((token) => token.length > 0 && tokenKeys.has(token.toLowerCase()));
    const picked = longestToken(inCaption);
    if (picked) return picked;
  }

  const content = tokens.filter((token) => !STOP_WORDS.has(token.toLowerCase()));
  const pool = content.length > 0 ? content : tokens;
  return longestToken(pool);
}

function captionTokens(caption: string): string[] {
  return caption.match(/\S+/g) ?? [];
}

/** Spread a caption's tokens evenly across a phrase when real word timings are unavailable. */
export function spreadCaptionWords(
  caption: string,
  startMs: number,
  endMs: number,
): TimelinePhraseWord[] {
  const tokens = captionTokens(caption);
  if (tokens.length === 0) return [];
  const span = Math.max(0, endMs - startMs);
  return tokens.map((token, index) => ({
    text: token,
    startMs: Math.round(startMs + (span * index) / tokens.length),
    endMs: Math.round(startMs + (span * (index + 1)) / tokens.length),
  }));
}

function buildTimedWords(
  timed: readonly TimedWord[],
  fallbackCaption: string,
  startMs: number,
  endMs: number,
): TimelinePhraseWord[] {
  if (timed.length > 0) {
    return timed.map((word) => ({
      text: word.text,
      startMs: word.startMs,
      endMs: word.endMs,
    }));
  }
  return spreadCaptionWords(fallbackCaption, startMs, endMs);
}

function makePhrase(
  index: number,
  caption: string,
  emphasis: readonly string[],
  startMs: number,
  endMs: number,
  words?: readonly TimelinePhraseWord[],
): TimelinePhrase {
  const safeStart = Math.max(0, Math.round(startMs));
  const safeEnd = Math.max(safeStart, Math.round(endMs));
  const word = chooseLeadWord(caption, emphasis) || "Word";
  const emphasisTokens = uniqueTokens(emphasis);
  const phraseWords =
    words && words.length > 0
      ? words.map((item) => ({ ...item }))
      : spreadCaptionWords(caption, safeStart, safeEnd);

  return {
    id: `phrase-${String(index + 1).padStart(2, "0")}`,
    startMs: safeStart,
    endMs: safeEnd,
    word,
    lead: caption,
    caption,
    ...(emphasisTokens.length > 0 ? { emphasis: emphasisTokens } : {}),
    ...(phraseWords.length > 0 ? { words: phraseWords } : {}),
  };
}

export function planScriptPhrases(script: string, durationMs = 0): TimelinePhrase[] {
  const lines = parseScriptLines(script);
  if (lines.length === 0) return [];
  const span = Number.isFinite(durationMs) && durationMs > 0 ? durationMs : 0;

  return lines.map((line, index) => {
    const startMs = span > 0 ? (index / lines.length) * span : 0;
    const endMs = span > 0 ? ((index + 1) / lines.length) * span : 0;
    return makePhrase(index, line.text, line.emphasis, startMs, endMs);
  });
}

function segmentWords(segment: TranscriptSegment): TimedWord[] {
  const start = Math.max(0, segment.startMs);
  const end = Math.max(start, segment.endMs);
  const usableWords = segment.words.filter((word) => stripToken(word.text).length > 0);

  if (usableWords.length > 0) {
    return usableWords.map((word) => ({
      text: word.text.trim(),
      startMs: Math.min(Math.max(word.startMs, start), end),
      endMs: Math.min(Math.max(word.endMs, word.startMs), end),
    }));
  }

  const tokens = segment.text
    .trim()
    .split(/\s+/)
    .filter((token) => stripToken(token).length > 0);
  if (tokens.length === 0) return [];
  const step = (end - start) / tokens.length;

  return tokens.map((token, index) => ({
    text: token,
    startMs: start + index * step,
    endMs: start + (index + 1) * step,
  }));
}

function cleanTranscriptCaption(tokens: readonly string[]): string {
  return truncateCaption(
    tokens
      .join(" ")
      .replace(/\s+([,.;:!?…])/g, "$1")
      .replace(/([(\[])\s+/g, "$1"),
  );
}

export function planTranscriptPhrases(
  transcript: Transcript,
  durationMs = 0,
  options: PhrasePlanOptions = {},
): TimelinePhrase[] {
  const maxWords = Math.max(2, options.maxWordsPerPhrase ?? DEFAULT_PHRASE_PLAN_OPTIONS.maxWordsPerPhrase);
  const maxDuration = Math.max(
    900,
    options.maxPhraseDurationMs ?? DEFAULT_PHRASE_PLAN_OPTIONS.maxPhraseDurationMs,
  );
  const pauseSplit = Math.max(
    200,
    options.pauseSplitMs ?? DEFAULT_PHRASE_PLAN_OPTIONS.pauseSplitMs,
  );
  const maxEnd = Number.isFinite(durationMs) && durationMs > 0 ? durationMs : Number.POSITIVE_INFINITY;
  const phrases: TimelinePhrase[] = [];
  let current: TimedWord[] = [];

  const flush = () => {
    if (current.length === 0) return;
    const rawStart = current[0].startMs;
    const rawEnd = current[current.length - 1].endMs;
    const startMs = Math.min(Math.max(0, rawStart), maxEnd);
    const endMs = Math.min(Math.max(startMs, rawEnd), maxEnd);
    const caption = cleanTranscriptCaption(current.map((word) => word.text));
    const timed = current.map((word) => {
      const wordStart = Math.min(Math.max(0, word.startMs), maxEnd);
      const wordEnd = Math.min(Math.max(wordStart, word.endMs), maxEnd);
      return {
        text: word.text,
        startMs: Math.round(wordStart),
        endMs: Math.round(wordEnd),
      };
    });
    current = [];
    if (!caption) return;
    phrases.push(
      makePhrase(
        phrases.length,
        caption,
        [],
        startMs,
        endMs,
        buildTimedWords(timed, caption, startMs, endMs),
      ),
    );
  };

  for (const segment of transcript.segments) {
    for (const word of segmentWords(segment)) {
      if (current.length > 0) {
        const previous = current[current.length - 1];
        const phraseStart = current[0].startMs;
        const shouldSplit =
          SENTENCE_END_PATTERN.test(previous.text) ||
          current.length >= maxWords ||
          word.endMs - phraseStart > maxDuration ||
          word.startMs - previous.endMs > pauseSplit;
        if (shouldSplit) flush();
      }
      current.push(word);
    }
  }
  flush();

  return phrases;
}

export function extractCaptionTokens(text: string): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const token of extractTokens(text)) {
    const cleaned = stripToken(token);
    if (!cleaned) continue;
    const key = cleaned.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(cleaned);
  }
  return result;
}

export function applyPhraseEdits(
  phrases: readonly TimelinePhrase[],
  edits: Readonly<Record<string, PhraseEdit | undefined>>,
): TimelinePhrase[] {
  return phrases.map((phrase) => {
    const edit = edits[phrase.id];
    if (!edit) return phrase;

    const editedCaption = typeof edit.text === "string" ? truncateCaption(edit.text) : "";
    const caption =
      editedCaption && extractTokens(editedCaption).length > 0 ? editedCaption : phrase.caption;
    const textChanged = caption !== phrase.caption;

    const requestedEmphasis = Array.isArray(edit.emphasis)
      ? uniqueTokens(edit.emphasis).slice(0, MAX_EMPHASIS_WORDS)
      : [];
    const captionKeys = new Set(extractTokens(caption).map((token) => token.toLowerCase()));
    const validEmphasis = requestedEmphasis.filter((token) =>
      captionKeys.has(token.toLowerCase()),
    );
    const emphasis =
      validEmphasis.length > 0
        ? validEmphasis
        : edit.emphasis !== undefined
          ? []
          : (phrase.emphasis ?? []);

    const word = chooseLeadWord(caption, emphasis) || phrase.word;
    const words = textChanged
      ? spreadCaptionWords(caption, phrase.startMs, phrase.endMs)
      : phrase.words
        ? phrase.words.map((item) => ({ ...item }))
        : spreadCaptionWords(caption, phrase.startMs, phrase.endMs);

    return {
      id: phrase.id,
      startMs: phrase.startMs,
      endMs: phrase.endMs,
      word,
      lead: caption,
      caption,
      ...(emphasis.length > 0 ? { emphasis } : {}),
      ...(words.length > 0 ? { words } : {}),
    };
  });
}

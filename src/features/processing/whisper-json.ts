/**
 * Pure parser for whisper-cli's `--output-json-full` result.
 *
 * whisper-cli is run with `-ml 1 -sow` so each transcription entry is one
 * spoken word with token-level offsets. Segment offsets can run ahead of the
 * real token end, so word timing prefers the actual token offsets and only
 * falls back to segment offsets when tokens are missing.
 */

import type {
  Transcript,
  TranscriptSegment,
  TranscriptWord,
} from "@/features/rendering/contracts";

export class WhisperTranscriptParseError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "WhisperTranscriptParseError";
  }
}

export interface ParseWhisperJsonOptions {
  /** Model identifier stored on the transcript (e.g. tiny.en-q5_1). */
  model: string;
  languageFallback?: string;
}

const EDGE_OR_ONLY_PUNCTUATION = /^[\p{P}\p{S}]+$/u;
const SENTENCE_END = /[.!?…]["'”’)\]]*$/;

const MAX_SEGMENT_WORDS = 12;
const MAX_SEGMENT_DURATION_MS = 6000;
const SEGMENT_PAUSE_MS = 800;

type UnknownRecord = Record<string, unknown>;

function isRecord(value: unknown): value is UnknownRecord {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function finiteNumber(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

interface RawOffset {
  startMs: number;
  endMs: number;
}

function readOffset(record: UnknownRecord): RawOffset | null {
  const offsets = isRecord(record.offsets)
    ? {
        from: finiteNumber(record.offsets.from),
        to: finiteNumber(record.offsets.to),
      }
    : null;
  const from = offsets?.from ?? finiteNumber(record.start);
  const to = offsets?.to ?? finiteNumber(record.end);
  if (from === null || to === null || from < 0 || to < 0) return null;
  const startMs = Math.round(from);
  const endMs = Math.round(to);
  return { startMs, endMs: Math.max(startMs, endMs) };
}

interface RawToken {
  text: string;
  time: RawOffset | null;
  probability: number | null;
}

function readTokens(entry: UnknownRecord): RawToken[] {
  if (!Array.isArray(entry.tokens)) return [];
  const tokens: RawToken[] = [];
  for (const token of entry.tokens) {
    if (!isRecord(token) || typeof token.text !== "string") continue;
    const text = token.text.replace(/\[_[^\]]*\]/g, "");
    if (!text.trim()) continue;
    tokens.push({
      text,
      time: readOffset(token),
      probability: finiteNumber(token.p),
    });
  }
  return tokens;
}

function averageProbability(tokens: readonly RawToken[]): number | null {
  const values = tokens
    .map((token) => token.probability)
    .filter((value): value is number => value !== null && value >= 0 && value <= 1);
  if (values.length === 0) return null;
  const mean = values.reduce((sum, value) => sum + value, 0) / values.length;
  return Math.round(mean * 10000) / 10000;
}

type TimedWord = TranscriptWord;

function wordTiming(entry: UnknownRecord, tokens: readonly RawToken[]): RawOffset | null {
  const tokenTimes = tokens
    .map((token) => token.time)
    .filter((time): time is RawOffset => time !== null);
  if (tokenTimes.length > 0) {
    return {
      startMs: tokenTimes[0].startMs,
      endMs: Math.max(tokenTimes[0].startMs, tokenTimes[tokenTimes.length - 1].endMs),
    };
  }
  return readOffset(entry);
}

function appendPunctuation(words: TimedWord[], text: string, timing: RawOffset): void {
  const previous = words[words.length - 1];
  if (!previous) return;
  previous.text = `${previous.text}${text}`;
  previous.endMs = Math.max(previous.endMs, timing.endMs);
}

function extractWords(transcription: readonly unknown[]): TimedWord[] {
  const words: TimedWord[] = [];

  for (const entry of transcription) {
    if (!isRecord(entry)) continue;
    const rawText = typeof entry.text === "string" ? entry.text : "";
    const tokens = readTokens(entry);
    const text = rawText.replace(/\[_[^\]]*\]/g, "").trim();
    if (!text) continue;

    const timing = wordTiming(entry, tokens);
    if (!timing) continue;
    const confidence = averageProbability(tokens);

    if (EDGE_OR_ONLY_PUNCTUATION.test(text)) {
      appendPunctuation(words, text, timing);
      continue;
    }

    const parts = text.split(/\s+/).filter(Boolean);
    if (parts.length === 0) continue;

    if (parts.length === 1) {
      words.push({
        text: parts[0],
        startMs: timing.startMs,
        endMs: timing.endMs,
        ...(confidence !== null ? { confidence } : {}),
      });
      continue;
    }

    // whisper-cli normally returns one word per entry with -ml 1 -sow.
    // If a caller uses different CLI flags, spread the entry across its words.
    const span = timing.endMs - timing.startMs;
    const step = span / parts.length;
    parts.forEach((part, index) => {
      const startMs = Math.round(timing.startMs + step * index);
      const endMs = Math.max(startMs, Math.round(timing.startMs + step * (index + 1)));
      words.push({
        text: part,
        startMs,
        endMs,
        ...(confidence !== null ? { confidence } : {}),
      });
    });
  }

  return words;
}

function groupSegments(words: readonly TimedWord[]): TranscriptSegment[] {
  const segments: TranscriptSegment[] = [];
  let current: TimedWord[] = [];

  const flush = () => {
    if (current.length === 0) return;
    const text = current
      .map((word) => word.text)
      .join(" ")
      .replace(/\s+([,.;:!?…])/g, "$1")
      .replace(/([(\[])\s+/g, "$1")
      .trim();
    if (text) {
      segments.push({
        id: `segment-${String(segments.length + 1).padStart(2, "0")}`,
        text,
        startMs: current[0].startMs,
        endMs: current[current.length - 1].endMs,
        words: current,
      });
    }
    current = [];
  };

  for (const word of words) {
    if (current.length > 0) {
      const previous = current[current.length - 1];
      const first = current[0];
      const shouldFlush =
        SENTENCE_END.test(previous.text) ||
        current.length >= MAX_SEGMENT_WORDS ||
        word.endMs - first.startMs > MAX_SEGMENT_DURATION_MS ||
        word.startMs - previous.endMs > SEGMENT_PAUSE_MS;
      if (shouldFlush) flush();
    }
    current.push(word);
  }
  flush();

  return segments;
}

/**
 * Parse whisper-cli full JSON into the shared `Transcript` shape.
 * Throws `WhisperTranscriptParseError` when the payload is not a valid
 * whisper-cli result; an empty transcript is returned with `segments: []`.
 */
export function parseWhisperCliJson(
  raw: string,
  options: ParseWhisperJsonOptions,
): Transcript {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new WhisperTranscriptParseError("Whisper returned malformed JSON.");
  }
  if (!isRecord(parsed) || !Array.isArray(parsed.transcription)) {
    throw new WhisperTranscriptParseError("Whisper JSON is missing a transcription list.");
  }

  const result = isRecord(parsed.result) ? parsed.result : {};
  const language =
    typeof result.language === "string" && result.language.trim()
      ? result.language.trim()
      : (options.languageFallback ?? "en");

  const words = extractWords(parsed.transcription);
  const segments = groupSegments(words);

  return {
    language,
    model: options.model,
    segments,
  };
}

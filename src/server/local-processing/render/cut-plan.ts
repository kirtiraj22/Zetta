/**
 * Automatic dead-air cut plan.
 *
 * Takes word/segment activity from the local transcript, drops long pauses,
 * pads every kept segment slightly and produces a deterministic source → edit
 * clock mapping used to retime phrases and word-level captions.
 */

import type { TimelinePhrase, Transcript } from "@/features/rendering/contracts";

export interface CutSegment {
  sourceStartMs: number;
  sourceEndMs: number;
  outStartMs: number;
  outEndMs: number;
}

export interface CutPlan {
  segments: readonly CutSegment[];
  sourceDurationMs: number;
  outputDurationMs: number;
  cutCount: number;
}

export interface CutPlanOptions {
  /** Gaps longer than this are removed entirely. */
  gapThresholdMs: number;
  leadPadMs: number;
  tailPadMs: number;
  maxSegments?: number;
}

export const DEFAULT_CUT_OPTIONS: CutPlanOptions = {
  gapThresholdMs: 450,
  leadPadMs: 90,
  tailPadMs: 160,
  maxSegments: 60,
};

interface Interval {
  startMs: number;
  endMs: number;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function collectActiveIntervals(transcript: Transcript, durationMs: number): Interval[] {
  const intervals: Interval[] = [];
  for (const segment of transcript.segments) {
    if (segment.words.length > 0) {
      for (const word of segment.words) {
        const startMs = clamp(Math.round(word.startMs), 0, durationMs);
        const endMs = clamp(Math.round(word.endMs), 0, durationMs);
        if (endMs > startMs) intervals.push({ startMs, endMs });
      }
    } else if (segment.endMs > segment.startMs) {
      intervals.push({
        startMs: clamp(Math.round(segment.startMs), 0, durationMs),
        endMs: clamp(Math.round(segment.endMs), 0, durationMs),
      });
    }
  }
  intervals.sort((a, b) => a.startMs - b.startMs || a.endMs - b.endMs);

  // Merge overlaps and sub-threshold gaps into active runs.
  const merged: Interval[] = [];
  for (const interval of intervals) {
    const last = merged[merged.length - 1];
    if (last && interval.startMs - last.endMs <= 20) {
      last.endMs = Math.max(last.endMs, interval.endMs);
    } else {
      merged.push({ ...interval });
    }
  }
  return merged;
}

export function planCuts(
  transcript: Transcript | null,
  sourceDurationMs: number,
  options: CutPlanOptions = DEFAULT_CUT_OPTIONS,
): CutPlan {
  const duration = Math.max(1000, Math.round(sourceDurationMs));
  const fullSegment: CutSegment = {
    sourceStartMs: 0,
    sourceEndMs: duration,
    outStartMs: 0,
    outEndMs: duration,
  };

  if (!transcript) {
    return { segments: [fullSegment], sourceDurationMs: duration, outputDurationMs: duration, cutCount: 0 };
  }

  const active = collectActiveIntervals(transcript, duration);
  if (active.length === 0) {
    return { segments: [fullSegment], sourceDurationMs: duration, outputDurationMs: duration, cutCount: 0 };
  }

  const gapThreshold = Math.max(120, options.gapThresholdMs);
  const leadPad = Math.max(0, options.leadPadMs);
  const tailPad = Math.max(0, options.tailPadMs);
  const maxSegments = Math.max(1, options.maxSegments ?? 60);

  const runs: Interval[] = [];
  for (const interval of active) {
    const last = runs[runs.length - 1];
    if (last && interval.startMs - last.endMs <= gapThreshold) {
      last.endMs = Math.max(last.endMs, interval.endMs);
    } else {
      runs.push({ ...interval });
    }
  }

  const padded: Interval[] = [];
  for (const run of runs) {
    const startMs = clamp(run.startMs - leadPad, 0, duration);
    const endMs = clamp(run.endMs + tailPad, 0, duration);
    const previous = padded[padded.length - 1];
    if (previous && startMs <= previous.endMs) {
      previous.endMs = Math.max(previous.endMs, endMs);
    } else {
      padded.push({ startMs, endMs });
    }
  }

  // Long clips keep the strongest contiguous windows rather than hundreds of tiny edits.
  let kept = padded;
  if (padded.length > maxSegments) {
    const ranked = padded
      .map((interval, index) => ({ interval, index, weight: interval.endMs - interval.startMs }))
      .sort((a, b) => b.weight - a.weight || a.index - b.index)
      .slice(0, maxSegments)
      .sort((a, b) => a.index - b.index);
    kept = ranked.map((item) => item.interval);
  }

  const segments: CutSegment[] = [];
  let cursor = 0;
  for (const interval of kept) {
    const sourceStartMs = Math.round(interval.startMs);
    const sourceEndMs = Math.round(interval.endMs);
    const length = Math.max(1, sourceEndMs - sourceStartMs);
    if (length < 300 && kept.length > 1) continue;
    segments.push({
      sourceStartMs,
      sourceEndMs,
      outStartMs: cursor,
      outEndMs: cursor + length,
    });
    cursor += length;
  }

  if (segments.length === 0) {
    return { segments: [fullSegment], sourceDurationMs: duration, outputDurationMs: duration, cutCount: 0 };
  }

  return {
    segments,
    sourceDurationMs: duration,
    outputDurationMs: cursor,
    cutCount: Math.max(0, segments.length - 1),
  };
}

/** Map a source-clock timestamp onto the edited clock. */
export function mapSourceTime(plan: CutPlan, sourceMs: number): number {
  const segments = plan.segments;
  if (segments.length === 0) return 0;

  for (const segment of segments) {
    if (sourceMs < segment.sourceStartMs) return segment.outStartMs;
    if (sourceMs <= segment.sourceEndMs) {
      return Math.round(segment.outStartMs + (sourceMs - segment.sourceStartMs));
    }
  }
  return plan.outputDurationMs;
}

/** Retime a phrase and its word-level timings onto the edited clock. */
export function retimePhrases(
  phrases: readonly TimelinePhrase[],
  plan: CutPlan,
): TimelinePhrase[] {
  return phrases.map((phrase) => {
    const startMs = clamp(mapSourceTime(plan, phrase.startMs), 0, plan.outputDurationMs);
    const endMs = clamp(
      Math.max(startMs + 120, mapSourceTime(plan, phrase.endMs)),
      Math.min(plan.outputDurationMs, startMs + 120),
      plan.outputDurationMs,
    );
    const words = (phrase.words ?? []).map((word) => {
      const wordStart = clamp(mapSourceTime(plan, word.startMs), startMs, endMs);
      const wordEnd = clamp(
        Math.max(wordStart + 40, mapSourceTime(plan, word.endMs)),
        wordStart,
        endMs,
      );
      return { text: word.text, startMs: wordStart, endMs: wordEnd };
    });
    return {
      ...phrase,
      startMs,
      endMs,
      ...(words.length > 0 ? { words } : {}),
    };
  });
}

/**
 * Deterministic timeline compiler.
 *
 * `compileTimelineSpec` is the pure hand-off between the Studio draft and any
 * renderer: no DOM, no clock, no randomness. The hash covers the canonical
 * JSON serialisation of everything except the hash itself, so the same draft +
 * source + phrases always produce the same `TimelineSpec.hash` (and a changed
 * word, colour, output setting or phrase timing produces a new one).
 *
 * Hashing runs two independent 32-bit FNV-1a lanes over UTF-8 bytes (64 bits
 * total) — fast, synchronous and stable in both browsers and Node without
 * BigInt. It is an identity / cache key, not a security hash.
 */

import { getOutputDimensions } from "@/features/studio/constants";
import type { StudioProject } from "@/features/studio/types";
import {
  TIMELINE_SPEC_VERSION,
  type SourceDescriptor,
  type StyleRecipe,
  type TimelineOutput,
  type TimelinePhrase,
  type TimelineSpec,
  type Transcript,
} from "./contracts";

/* ------------------------------------------------------------------ */
/*  Phrase timing helper                                               */
/* ------------------------------------------------------------------ */

/**
 * Find the phrase that owns `timeMs`.
 * - Before the first phrase: returns the first phrase (anticipation).
 * - Inside a phrase: that phrase.
 * - In a gap between phrases: null (silence).
 * - At/after the last phrase end: returns the last phrase (hold through tail).
 */
export function findPhraseAt(
  phrases: readonly TimelinePhrase[],
  timeMs: number,
): TimelinePhrase | null {
  if (phrases.length === 0) return null;
  if (timeMs < phrases[0].startMs) return phrases[0];

  for (const phrase of phrases) {
    if (timeMs >= phrase.startMs && timeMs < phrase.endMs) return phrase;
  }

  const last = phrases[phrases.length - 1];
  return timeMs >= last.endMs ? last : null;
}

/* ------------------------------------------------------------------ */
/*  Timeline output                                                    */
/* ------------------------------------------------------------------ */

export function buildTimelineOutput(project: StudioProject): TimelineOutput {
  const { width, height } = getOutputDimensions(project.output.aspect, project.output.resolution);

  return {
    aspect: project.output.aspect,
    resolution: project.output.resolution,
    fps: project.output.fps,
    container: "mp4",
    width,
    height,
    videoCodec: "h264",
    audioCodec: "aac",
  };
}

function normalizeSource(source: SourceDescriptor): SourceDescriptor {
  return {
    kind: "local-file",
    fileName: source.fileName,
    sizeBytes: source.sizeBytes,
    mimeType: source.mimeType,
    ...(source.path ? { path: source.path } : {}),
    durationMs: source.durationMs,
    width: source.width,
    height: source.height,
    ...(source.fps !== undefined ? { fps: source.fps } : {}),
  };
}

/* ------------------------------------------------------------------ */
/*  Canonical serialisation + hash                                     */
/* ------------------------------------------------------------------ */

function canonicalize(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(canonicalize);
  if (value !== null && typeof value === "object") {
    const record = value as Record<string, unknown>;
    const sorted: Record<string, unknown> = {};
    for (const key of Object.keys(record).sort()) {
      const child = record[key];
      if (child !== undefined) sorted[key] = canonicalize(child);
    }
    return sorted;
  }
  return value;
}

/** Stable JSON string with object keys sorted recursively. */
export function canonicalJson(value: unknown): string {
  return JSON.stringify(canonicalize(value));
}

const FNV_PRIME = 0x01000193;
const TEXT_ENCODER = new TextEncoder();

function fnv1a32(bytes: Uint8Array, seed: number): number {
  let hash = seed >>> 0;
  for (const byte of bytes) {
    hash ^= byte;
    hash = Math.imul(hash, FNV_PRIME) >>> 0;
  }
  return hash >>> 0;
}

export function hashTimelineSpec(spec: Omit<TimelineSpec, "hash">): string {
  const bytes = TEXT_ENCODER.encode(canonicalJson(spec));
  const first = fnv1a32(bytes, 0x811c9dc5);
  const second = fnv1a32(bytes, 0x9e3779b9);
  return `${first.toString(16).padStart(8, "0")}${second.toString(16).padStart(8, "0")}`;
}

/* ------------------------------------------------------------------ */
/*  Compiler                                                           */
/* ------------------------------------------------------------------ */

export interface CompileTimelineInput {
  project: StudioProject;
  source: SourceDescriptor;
  phrases: readonly TimelinePhrase[];
  recipe: StyleRecipe;
}

export function compileTimelineSpec({
  project,
  source,
  phrases,
  recipe,
}: CompileTimelineInput): TimelineSpec {
  const sortedPhrases = [...phrases]
    .map((phrase) => ({
      ...phrase,
      ...(phrase.emphasis ? { emphasis: [...phrase.emphasis] } : {}),
    }))
    .sort(
      (a, b) =>
        a.startMs - b.startMs || a.endMs - b.endMs || a.id.localeCompare(b.id),
    );

  const base: Omit<TimelineSpec, "hash"> = {
    version: TIMELINE_SPEC_VERSION,
    projectName: project.name.trim() || "Untitled short",
    style: {
      styleId: recipe.manifest.id,
      recipeVersion: recipe.manifest.version,
      typography: { ...project.typography },
      palette: { ...project.palette },
    },
    source: normalizeSource(source),
    output: buildTimelineOutput(project),
    phrases: sortedPhrases,
  };

  return { ...base, hash: hashTimelineSpec(base) };
}

/** Plan phrases from a Whisper transcript through a recipe, then compile. */
export function planTimelineFromTranscript(
  input: Omit<CompileTimelineInput, "phrases"> & { transcript: Transcript },
): TimelineSpec {
  const output = buildTimelineOutput(input.project);
  const phrases = input.recipe.buildPhrases({
    source: input.source,
    transcript: input.transcript,
    project: input.project,
    output,
  });

  return compileTimelineSpec({
    project: input.project,
    source: input.source,
    phrases,
    recipe: input.recipe,
  });
}

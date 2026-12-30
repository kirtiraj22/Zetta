import type {
  TimelinePhrase,
  Transcript,
} from "@/features/rendering/contracts";
import { planStylePhrases } from "@/features/styles/catalog";
import { planScriptPhrases } from "@/features/styles/planning";
import type { StudioProject } from "./types";

export type ResolvedPhraseSource = "generated" | "manual";

export interface ResolvedPhrases {
  phrases: TimelinePhrase[];
  source: ResolvedPhraseSource | null;
  /** Number of generated phrase ids that currently have user overrides. */
  editCount: number;
}

/**
 * Single source of truth for which phrases drive preview, transport and the
 * phrase editor. Generated transcript phrases win in "auto" mode; the manual
 * sheet stays available as an explicit mode (or when no transcript exists).
 */
export function resolveStudioPhrases(
  project: StudioProject,
  options: { durationMs?: number; hasClip?: boolean } = {},
): ResolvedPhrases {
  const durationMs = options.hasClip ? Math.max(0, options.durationMs ?? 0) : 0;
  const generated = project.transcript
    ? planStylePhrases(project.styleId, project.transcript, durationMs, project)
    : [];
  const generatedBase = project.transcript
    ? planStylePhrases(project.styleId, project.transcript, durationMs, {
        ...project,
        phraseEdits: {},
      })
    : [];
  const manual = planScriptPhrases(project.script, durationMs);
  const generatedIds = new Set(generatedBase.map((phrase) => phrase.id));
  const editCount = Object.keys(project.phraseEdits).filter((id) =>
    generatedIds.has(id),
  ).length;

  if (project.phraseMode === "manual") {
    return {
      phrases: manual,
      source: manual.length > 0 ? "manual" : null,
      editCount,
    };
  }

  if (generated.length > 0) {
    return { phrases: generated, source: "generated", editCount };
  }

  if (manual.length > 0) {
    return { phrases: manual, source: "manual", editCount };
  }

  return { phrases: [], source: null, editCount };
}

export function videoSourceKey(
  file: Pick<File, "name" | "size" | "lastModified">,
): string {
  return `${file.name}:${file.size}:${file.lastModified}`;
}

export function countTranscriptWords(transcript: Transcript): number {
  return transcript.segments.reduce(
    (sum, segment) => sum + segment.words.length,
    0,
  );
}

export function transcriptPlainText(transcript: Transcript): string {
  return transcript.segments
    .map((segment) => segment.text.trim())
    .filter(Boolean)
    .join(" ")
    .replace(/\s+/g, " ");
}

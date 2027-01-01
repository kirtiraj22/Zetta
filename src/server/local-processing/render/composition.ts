/**
 * Multi-source composition planning.
 *
 * Turns a normalized StudioProject + probed workspace/uploaded media into a
 * deterministic FFmpeg timeline plan: ordered clips, transitions, external
 * audio layers, recipe phrases and title/graphic cues. Shared by the Studio
 * upload API and the MCP render service.
 */

import { createHash } from "node:crypto";
import type {
  MediaAsset,
  TimelineAudioLayer,
  TimelineGraphic,
  TimelinePlan,
  TimelineSegment,
  TimelineTitle,
  TransitionType,
} from "@/features/editing/contracts";
import { getEffectiveTimeline } from "@/features/editing/validation";
import {
  getStyleDefaults,
  getStyleManifest,
} from "@/features/styles/catalog";
import type { TimelinePhrase, TimelinePhraseWord } from "@/features/rendering/contracts";
import type { StudioProject, StyleId } from "@/features/studio/types";
import { getOutputDimensions } from "@/features/studio/constants";
import { resolveStudioPhrases } from "@/features/studio/phrases";
import { spreadCaptionWords } from "@/features/styles/planning";
import type { ProbedSource } from "./probe";

export interface CompositionMediaInput {
  asset: MediaAsset;
  filePath: string;
  probe: ProbedSource;
}

export interface CompositionClip {
  segmentId: string;
  mediaId: string;
  mediaIndex: number;
  kind: "video" | "image";
  sourceStartMs: number;
  sourceEndMs: number;
  outputDurationMs: number;
  transition: TransitionType;
  transitionDurationMs: number;
  fit: "cover" | "contain";
  volume: number;
  label?: string;
}

export interface CompositionAudioLayer {
  layerId: string;
  mediaId: string;
  mediaIndex: number;
  startMs: number;
  endMs: number;
  sourceStartMs: number;
  volume: number;
  fadeInMs: number;
  fadeOutMs: number;
  loop: boolean;
}

export interface CompositionPlan {
  styleId: StyleId;
  styleName: string;
  recipeVersion: number;
  specHash: string;
  width: number;
  height: number;
  fps: number;
  sourceDurationMs: number;
  outputDurationMs: number;
  phrases: TimelinePhrase[];
  palette: StudioProject["palette"];
  typography: StudioProject["typography"];
  output: StudioProject["output"];
  project: StudioProject;
  media: CompositionMediaInput[];
  clips: CompositionClip[];
  audioLayers: CompositionAudioLayer[];
  titles: TimelineTitle[];
  graphics: TimelineGraphic[];
  soundBed: boolean;
  intensity: number;
  sourceName: string;
}

export class CompositionPlanError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "CompositionPlanError";
  }
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function chooseCaptionWord(text: string, emphasis: readonly string[] = []): string {
  const tokens = text.split(/\s+/).map((token) => token.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, "")).filter(Boolean);
  if (tokens.length === 0) return "Word";
  const emphasisKeys = new Set(emphasis.map((item) => item.toLowerCase()));
  const emphasized = tokens.find((token) => emphasisKeys.has(token.toLowerCase()));
  if (emphasized) return emphasized;
  return tokens.reduce((longest, token) => (token.length > longest.length ? token : longest), tokens[0]);
}

export function compileCompositionPlan({
  project,
  media,
}: {
  project: StudioProject;
  media: CompositionMediaInput[];
}): CompositionPlan {
  const timeline = getEffectiveTimeline(project);
  if (!timeline || timeline.segments.length === 0) {
    throw new CompositionPlanError("This project has no visual timeline to render.");
  }
  const manifest = getStyleManifest(project.styleId);
  const dimensions = getOutputDimensions(project.output.aspect, project.output.resolution);
  const fps = project.output.fps;
  const mediaById = new Map(media.map((item, index) => [item.asset.id, { item, index }]));

  const clips: CompositionClip[] = [];
  let sourceDurationMs = 0;
  for (const segment of timeline.segments) {
    const found = mediaById.get(segment.mediaId);
    if (!found) {
      throw new CompositionPlanError(`Timeline segment references missing media "${segment.mediaId}".`);
    }
    const { item, index } = found;
    const kind = item.asset.kind;
    if (kind !== "video" && kind !== "image") {
      throw new CompositionPlanError(`Segment "${segment.id}" must reference video or image media.`);
    }
    const probeDurationMs = item.probe.durationMs;
    let sourceStartMs = 0;
    let sourceEndMs = 0;
    let outputDurationMs = 0;
    if (kind === "image") {
      outputDurationMs = Math.max(100, Math.round(segment.durationMs ?? 3000));
      sourceStartMs = 0;
      sourceEndMs = outputDurationMs;
    } else {
      const mediaDuration = Math.max(1, probeDurationMs || item.asset.durationMs || 0);
      sourceStartMs = clamp(Math.round(segment.sourceStartMs ?? 0), 0, Math.max(0, mediaDuration - 1));
      let end = segment.sourceEndMs ?? (segment.durationMs ? sourceStartMs + segment.durationMs : mediaDuration);
      end = clamp(Math.round(end), sourceStartMs + 1, mediaDuration);
      if (!Number.isFinite(end) || end <= sourceStartMs) {
        throw new CompositionPlanError(
          `Segment "${segment.id}" has an invalid source range (${sourceStartMs}–${end} ms).`,
        );
      }
      sourceEndMs = end;
      outputDurationMs = end - sourceStartMs;
    }
    sourceDurationMs += outputDurationMs;
    clips.push({
      segmentId: segment.id,
      mediaId: segment.mediaId,
      mediaIndex: index,
      kind,
      sourceStartMs,
      sourceEndMs,
      outputDurationMs,
      transition: segment.transition ?? "cut",
      transitionDurationMs: segment.transitionDurationMs ?? 400,
      fit: segment.fit ?? "cover",
      volume: clamp(segment.volume ?? 1, 0, 2),
      ...(segment.label ? { label: segment.label } : {}),
    });
  }

  // Group hard cuts into concatenated runs; transitions overlap between runs.
  // This mirrors buildCompositionGraph in engine.ts exactly so the planned
  // output duration, ASS cue clock and encoded -t match.
  const groups: { durationMs: number; transition?: { durationMs: number } }[] = [];
  clips.forEach((clip, index) => {
    if (index === 0) {
      groups.push({ durationMs: clip.outputDurationMs });
    } else if (clip.transition === "cut") {
      groups[groups.length - 1].durationMs += clip.outputDurationMs;
    } else {
      groups.push({
        durationMs: clip.outputDurationMs,
        transition: { durationMs: clip.transitionDurationMs },
      });
    }
  });
  let outputDurationMs = groups[0]?.durationMs ?? 0;
  for (let i = 1; i < groups.length; i += 1) {
    const group = groups[i];
    const overlap = Math.max(
      1,
      Math.floor(
        Math.min(
          group.transition?.durationMs ?? 250,
          outputDurationMs * 0.5,
          group.durationMs * 0.5,
        ),
      ),
    );
    outputDurationMs = outputDurationMs + group.durationMs - overlap;
  }
  if (outputDurationMs <= 0) {
    throw new CompositionPlanError("The timeline has no renderable duration.");
  }
  if (outputDurationMs > 10 * 60 * 1000) {
    throw new CompositionPlanError("Timelines longer than 10 minutes are not supported by the local engine.");
  }

  const audioLayers: CompositionAudioLayer[] = [];
  for (const layer of timeline.audio ?? []) {
    const found = mediaById.get(layer.mediaId);
    if (!found) {
      throw new CompositionPlanError(`Audio layer references missing media "${layer.mediaId}".`);
    }
    if (found.item.asset.kind !== "audio") {
      throw new CompositionPlanError(`Audio layer "${layer.id}" must reference an audio asset.`);
    }
    const startMs = clamp(Math.round(layer.startMs ?? 0), 0, outputDurationMs);
    const requestedEnd = layer.endMs ?? outputDurationMs;
    let endMs = clamp(Math.round(requestedEnd), startMs, outputDurationMs);
    const sourceStartMs = Math.max(0, Math.round(layer.sourceStartMs ?? 0));
    const loop = Boolean(layer.loop);
    if (!loop && found.item.probe.durationMs > 0) {
      // A non-looping track can only sound until its source runs out.
      const available = Math.max(0, found.item.probe.durationMs - sourceStartMs);
      if (available <= 0) continue;
      endMs = Math.min(endMs, startMs + available);
    }
    if (endMs <= startMs) continue;
    audioLayers.push({
      layerId: layer.id,
      mediaId: layer.mediaId,
      mediaIndex: found.index,
      startMs,
      endMs,
      sourceStartMs,
      volume: clamp(layer.volume ?? 0.35, 0, 2),
      fadeInMs: clamp(Math.round(layer.fadeInMs ?? 0), 0, endMs - startMs),
      fadeOutMs: clamp(Math.round(layer.fadeOutMs ?? 0), 0, endMs - startMs),
      loop,
    });
  }

  let phrases: TimelinePhrase[];
  if (timeline.captions && timeline.captions.length > 0) {
    phrases = timeline.captions.map((caption, index) => {
      const startMs = clamp(Math.round(caption.startMs), 0, outputDurationMs);
      const endMs = clamp(Math.round(caption.endMs), startMs + 40, outputDurationMs);
      const emphasis = caption.emphasis ?? [];
      const words: TimelinePhraseWord[] = spreadCaptionWords(caption.text, startMs, endMs);
      return {
        id: caption.id ?? `caption-${String(index + 1).padStart(2, "0")}`,
        startMs,
        endMs,
        word: chooseCaptionWord(caption.text, emphasis),
        lead: caption.text,
        caption: caption.text,
        ...(emphasis.length > 0 ? { emphasis } : {}),
        ...(words.length > 0 ? { words } : {}),
      };
    });
  } else {
    const resolved = resolveStudioPhrases(project, {
      durationMs: outputDurationMs,
      hasClip: true,
    });
    phrases = resolved.phrases.map((phrase) => ({
      ...phrase,
      startMs: clamp(phrase.startMs, 0, outputDurationMs),
      endMs: clamp(phrase.endMs, 0, outputDurationMs),
    }));
  }
  if (phrases.length === 0) {
    phrases = [
      {
        id: "phrase-01",
        startMs: 0,
        endMs: outputDurationMs,
        word: manifest.name,
        lead: manifest.tagline,
        caption: "",
      },
    ];
  }

  const titles = timeline.titles ?? [];
  const graphics = timeline.graphics ?? [];
  const soundBed = timeline.soundBed !== false;
  const intensity = clamp(project.recipeParams?.intensity ?? 1, 0.5, 1.5);
  const sourceName = (() => {
    const names = Array.from(new Set(clips.map((clip) => mediaById.get(clip.mediaId)?.item.asset.fileName ?? "").filter(Boolean)));
    if (names.length === 0) return "timeline";
    return names.length <= 2 ? names.join(" + ") : `${names[0]} + ${names.length - 1} more`;
  })();

  const hashInput = {
    version: 3,
    styleId: project.styleId,
    recipeVersion: manifest.version,
    projectName: project.name,
    typography: project.typography,
    palette: project.palette,
    output: { ...project.output, width: dimensions.width, height: dimensions.height },
    recipeParams: project.recipeParams ?? null,
    media: media.map((item) => ({
      id: item.asset.id,
      kind: item.asset.kind,
      fileName: item.asset.fileName,
      sizeBytes: item.asset.sizeBytes ?? 0,
      durationMs: item.probe.durationMs,
      width: item.probe.width,
      height: item.probe.height,
      hasAudio: item.probe.hasAudio,
    })),
    clips: clips.map((clip) => ({
      ...clip,
      sourceEndMs: clip.kind === "video" ? clip.sourceEndMs : clip.outputDurationMs,
    })),
    audioLayers,
    phrases,
    titles,
    graphics,
    soundBed,
  };
  const specHash = createHash("sha256")
    .update(JSON.stringify(hashInput))
    .digest("hex")
    .slice(0, 20);

  return {
    styleId: project.styleId,
    styleName: manifest.name,
    recipeVersion: manifest.version,
    specHash,
    width: dimensions.width,
    height: dimensions.height,
    fps,
    sourceDurationMs,
    outputDurationMs,
    phrases,
    palette: project.palette,
    typography: project.typography,
    output: project.output,
    project,
    media,
    clips,
    audioLayers,
    titles,
    graphics,
    soundBed,
    intensity,
    sourceName,
  };
}

export type { TimelineAudioLayer, TimelineGraphic, TimelinePlan, TimelineSegment, TimelineTitle };
export { getStyleDefaults };

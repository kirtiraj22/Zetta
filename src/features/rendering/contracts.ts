/**
 * Rendering contracts — the boundary between the browser Studio and the local
 * FFmpeg render engine. Type-only: nothing in this file executes or triggers a
 * download.
 *
 * Flow implemented by the local host (`src/server/local-processing/render`):
 *   StudioProject + local source + Transcript
 *     → StyleRecipe.buildPhrases (segmentation / phrase grouping)
 *     → TimelineSpec (deterministic, hashable)
 *     → cut plan + ASS typography/motion layers + sound design
 *     → FFmpeg H.264/AAC MP4 saved to .zetta/renders
 *
 * The browser UI never claims a render completed unless the server returned a
 * real render record backed by a file in the local render library.
 */

import type {
  OutputSettings,
  PaletteSettings,
  StudioProject,
  StyleId,
  TypographySettings,
} from "@/features/studio/types";

export const TIMELINE_SPEC_VERSION = 1 as const;

export type RenderEngineId = "ffmpeg-local";
export type RenderContainer = "mp4";
export type RenderVideoCodec = "h264";
export type RenderAudioCodec = "aac";

/* ------------------------------------------------------------------ */
/*  Source + transcript                                                */
/* ------------------------------------------------------------------ */

export interface SourceDescriptor {
  kind: "local-file";
  fileName: string;
  sizeBytes: number;
  mimeType: string;
  /** Absolute path on the user's machine, granted by the desktop host. */
  path?: string;
  durationMs: number;
  width: number;
  height: number;
  fps?: number;
}

export interface TranscriptWord {
  text: string;
  startMs: number;
  endMs: number;
  confidence?: number;
}

export interface TranscriptSegment {
  id: string;
  text: string;
  startMs: number;
  endMs: number;
  words: readonly TranscriptWord[];
}

export interface Transcript {
  language: string;
  /** Whisper model identifier used to produce the transcript. */
  model: string;
  segments: readonly TranscriptSegment[];
}

export interface TranscriptionOptions {
  signal?: AbortSignal;
  language?: string;
  model?: string;
}

export interface TranscriptionProvider {
  transcribe(source: SourceDescriptor, options?: TranscriptionOptions): Promise<Transcript>;
}

/* ------------------------------------------------------------------ */
/*  Deterministic timeline                                             */
/* ------------------------------------------------------------------ */

export interface TimelinePhraseWord {
  /** Spoken token, including trailing punctuation when available. */
  text: string;
  startMs: number;
  endMs: number;
}

export interface TimelinePhrase {
  id: string;
  /** Source in/out points in milliseconds. */
  startMs: number;
  endMs: number;
  /** Oversized word set behind the speaker in the Billboard recipe. */
  word: string;
  /** Thin lead caption above the lower edge. */
  lead: string;
  /** Full spoken caption for the phrase. */
  caption: string;
  /** Optional words to render in the accent colour. */
  emphasis?: readonly string[];
  /** Word-level timings (source clock) used by kinetic caption renderers. */
  words?: readonly TimelinePhraseWord[];
}

export interface TimelineStyle {
  styleId: StyleId;
  /** Version of the style recipe that produced these phrases. */
  recipeVersion: number;
  typography: TypographySettings;
  palette: PaletteSettings;
}

export interface TimelineOutput extends OutputSettings {
  width: number;
  height: number;
  videoCodec: RenderVideoCodec;
  audioCodec: RenderAudioCodec;
}

export interface TimelineSpec {
  version: typeof TIMELINE_SPEC_VERSION;
  projectName: string;
  style: TimelineStyle;
  source: SourceDescriptor;
  output: TimelineOutput;
  phrases: readonly TimelinePhrase[];
  /**
   * Hash of the canonical spec serialisation. Used for render caching and
   * to prove that a `RenderResult` belongs to this exact timeline.
   */
  hash: string;
}

/* ------------------------------------------------------------------ */
/*  Jobs + engine                                                      */
/* ------------------------------------------------------------------ */

export interface RenderRequest {
  project: StudioProject;
  source: SourceDescriptor;
  /** Optional cached transcript; the engine transcribes when omitted. */
  transcript?: Transcript;
  /** Destination path chosen by the user through the desktop host. */
  outputPath: string;
}

export type RenderStage =
  | "queued"
  | "probing"
  | "transcribing"
  | "planning"
  | "rendering"
  | "muxing"
  | "completed"
  | "failed"
  | "cancelled";

export interface RenderProgress {
  jobId: string;
  stage: RenderStage;
  /** 0 – 1 across the job, or null while indeterminate (model load, probe). */
  progress: number | null;
  message?: string;
}

export type RenderFailureCode =
  | "unsupported-source"
  | "transcription-failed"
  | "planning-failed"
  | "ffmpeg-failed"
  | "output-unwritable"
  | "cancelled"
  | "unknown";

export type RenderResult =
  | {
      jobId: string;
      status: "completed";
      outputPath: string;
      specHash: string;
      durationMs: number;
      fileSizeBytes?: number;
      engine: RenderEngineId;
    }
  | {
      jobId: string;
      status: "failed";
      specHash?: string;
      error: { code: RenderFailureCode; message: string; retryable: boolean };
    }
  | { jobId: string; status: "cancelled" };

export interface RenderEngineCapabilities {
  engine: RenderEngineId;
  containers: readonly RenderContainer[];
  videoCodecs: readonly RenderVideoCodec[];
  audioCodecs: readonly RenderAudioCodec[];
  maxResolution: { width: number; height: number };
  requiresLocalHost: boolean;
}

export interface RenderOptions {
  jobId: string;
  signal: AbortSignal;
  onProgress?: (progress: RenderProgress) => void;
}

export interface RenderEngine {
  readonly id: RenderEngineId;
  capabilities(): RenderEngineCapabilities;
  /** Compile a draft + transcript into a deterministic timeline spec. */
  plan(request: RenderRequest, transcript: Transcript): Promise<TimelineSpec>;
  /** Execute a previously planned timeline. */
  render(spec: TimelineSpec, options: RenderOptions): Promise<RenderResult>;
}

/* ------------------------------------------------------------------ */
/*  Reusable style recipes                                             */
/* ------------------------------------------------------------------ */

export interface StyleRecipeManifest {
  id: StyleId;
  version: number;
  name: string;
  status: "live" | "in-design" | "exploring";
  tagline: string;
  description: string;
  /** Short art-direction notes shown in style discovery. */
  bestFor: readonly string[];
  highlights: readonly string[];
  pacingNote: string;
  /** Draft defaults applied when a style is selected. */
  defaults: Pick<StudioProject, "typography" | "palette" | "output">;
  /** Descriptive recipe treatment that the renderer and style discovery share. */
  treatment?: {
    wordPlacement:
      | "behind-speaker-center"
      | "full-frame-quote"
      | "lower-third"
      | "editorial-panel"
      | "graphic-callout"
      | "letterbox-center"
      | "corner-index"
      | "centered-minimal";
    captionPlacement: "lower-edge";
    captionStyle:
      | "lead-line"
      | "word-pop"
      | "layer-cards"
      | "calm-serif"
      | "grid-cell"
      | "documentary-serif"
      | "news-ticker"
      | "sketch-note"
      | "cinema-subtitle"
      | "vhs-tag"
      | "explainer-step"
      | "minimal-line";
    motion:
      | "slow-camera-push"
      | "marquee-drift"
      | "card-stack"
      | "slow-drift"
      | "hard-snap"
      | "crossfade-push"
      | "hard-cut"
      | "hand-drawn-drift"
      | "anamorphic-push"
      | "scan-drift"
      | "diagram-build"
      | "quiet-fade";
  };
}

export interface StylePlanInput {
  source: SourceDescriptor;
  transcript: Transcript;
  project: StudioProject;
  output: TimelineOutput;
}

export interface StyleRecipe {
  manifest: StyleRecipeManifest;
  /** Group transcript segments and build styled phrases for this look. */
  buildPhrases(input: StylePlanInput): readonly TimelinePhrase[];
}

/* ------------------------------------------------------------------ */
/*  Local render API streams                                           */
/* ------------------------------------------------------------------ */

export type LocalRenderStage =
  | "preparing"
  | "probing"
  | "planning"
  | "cutting"
  | "compositing"
  | "mixing"
  | "finalizing";

export type RenderStreamErrorCode =
  | "invalid-request"
  | "source-too-large"
  | "empty-source"
  | "unsupported-source"
  | "ffmpeg-unavailable"
  | "render-failed"
  | "cancelled";

export type RenderStreamEvent =
  | { type: "stage"; stage: LocalRenderStage; message: string }
  | { type: "progress"; progress: number; message?: string }
  | { type: "complete"; render: import("@/features/studio/types").RenderRecord }
  | { type: "error"; code: RenderStreamErrorCode; message: string };

export interface RenderListResponse {
  renders: import("@/features/studio/types").RenderRecord[];
}

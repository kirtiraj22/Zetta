/**
 * Shared editing model used by both the Studio and the local MCP service.
 *
 * A project can still be a simple single-clip draft (all timeline fields are
 * optional) or a full multi-source composition made of ordered segments,
 * overlays, graphics and audio layers. The same schema is validated on the
 * browser side, in the render API and in the MCP project service.
 */

import type {
  OutputSettings,
  PaletteSettings,
  StyleId,
  TranscriptSource,
  TypographySettings,
} from "@/features/studio/types";
import type { Transcript } from "@/features/rendering/contracts";
import type { AutoReelProjectConfig } from "@/features/auto-reel/contracts";

export type MediaKind = "video" | "image" | "audio";

export interface MediaAsset {
  id: string;
  kind: MediaKind;
  fileName: string;
  mimeType?: string;
  sizeBytes?: number;
  /** Workspace-relative path for host/MCP projects. Browser uploads omit this. */
  path?: string;
  durationMs?: number;
  width?: number;
  height?: number;
  hasAudio?: boolean;
}

export type TransitionType =
  | "cut"
  | "fade"
  | "dip-black"
  | "slide-left"
  | "slide-up"
  | "zoom"
  | "flash"
  | "wipe";

export interface TimelineSegment {
  id: string;
  mediaId: string;
  /** Source in/out on the referenced media's original clock. */
  sourceStartMs?: number;
  sourceEndMs?: number;
  /** Output duration for still images (and optional video cap). */
  durationMs?: number;
  /** Transition from the previous segment into this one. */
  transition?: TransitionType;
  transitionDurationMs?: number;
  fit?: "cover" | "contain";
  /** Source audio level (0–2). */
  volume?: number;
  label?: string;
}

export interface TimelineAudioLayer {
  id: string;
  mediaId: string;
  /** Placement on the edited output clock. */
  startMs: number;
  endMs?: number;
  sourceStartMs?: number;
  volume?: number;
  fadeInMs?: number;
  fadeOutMs?: number;
  loop?: boolean;
}

export interface TimelineCaption {
  id?: string;
  text: string;
  startMs: number;
  endMs: number;
  emphasis?: string[];
}

export interface TimelineTitle {
  id?: string;
  text: string;
  startMs: number;
  endMs: number;
  kicker?: string;
  position?: "center" | "lower" | "upper" | "full";
}

export type GraphicKind =
  | "lower-third"
  | "stat-card"
  | "callout"
  | "checklist"
  | "chapter";

export interface TimelineGraphic {
  id?: string;
  kind: GraphicKind;
  text: string;
  subtitle?: string;
  value?: string;
  items?: string[];
  startMs: number;
  endMs: number;
}

export interface TimelinePlan {
  segments: TimelineSegment[];
  audio?: TimelineAudioLayer[];
  captions?: TimelineCaption[];
  titles?: TimelineTitle[];
  graphics?: TimelineGraphic[];
  /** Ambient procedural sound design, on by default. */
  soundBed?: boolean;
}

export interface RecipeParams {
  /** Controls camera amplitude and sound-bed presence (0.5–1.5). */
  intensity?: number;
}

/** A structured editing plan accepted by the MCP/API plan endpoint. */
export interface EditingPlan {
  recipe?: StyleId;
  recipeParams?: RecipeParams;
  output?: Partial<OutputSettings>;
  palette?: Partial<PaletteSettings>;
  typography?: Partial<TypographySettings>;
  script?: string;
  timeline?: Partial<TimelinePlan>;
  /** Convenience fields accepted at top level by MCP clients. */
  segments?: TimelineSegment[];
  audio?: TimelineAudioLayer[];
  captions?: TimelineCaption[];
  titles?: TimelineTitle[];
  graphics?: TimelineGraphic[];
  soundBed?: boolean;
  /** Optional shared Auto Reel configuration. When enabled, Studio/MCP renders use the Auto Reel engine. */
  autoReel?: Partial<AutoReelProjectConfig>;
}

export interface ValidationIssue {
  path: string;
  code: string;
  message: string;
  severity: "error" | "warning";
}

export interface ValidationResult {
  valid: boolean;
  issues: ValidationIssue[];
}

export interface ProjectSummary {
  id: string;
  name: string;
  styleId: StyleId;
  updatedAt: string;
  createdAt: string;
  mediaCount: number;
  segmentCount: number;
  durationMs: number;
  lastRenderId: string | null;
}

/** Normalized server-side project shape (shared with StudioProject). */
export interface EditableProject {
  version: 1;
  id?: string;
  name: string;
  styleId: StyleId;
  typography: TypographySettings;
  palette: PaletteSettings;
  output: OutputSettings;
  overlayEnabled: boolean;
  script: string;
  transcript: Transcript | null;
  transcriptSource: TranscriptSource | null;
  phraseMode: "auto" | "manual";
  phraseEdits: Record<string, { text?: string; emphasis?: string[] }>;
  lastRender: unknown | null;
  media?: MediaAsset[];
  timeline?: TimelinePlan | null;
  recipeParams?: RecipeParams;
  autoReel?: AutoReelProjectConfig;
  createdAt?: string;
  updatedAt?: string;
}

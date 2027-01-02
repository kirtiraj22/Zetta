/**
 * Shared types for the Studio foundation.
 *
 * A `StudioProject` is the editable description of what a short should look
 * like. Today it drives the live style study and is persisted to localStorage.
 * Once the local render engine lands, this same draft is compiled into a
 * `TimelineSpec` (see `src/features/rendering/contracts.ts`).
 */

import type { Transcript } from "@/features/rendering/contracts";
import type { MediaAsset, RecipeParams, TimelinePlan } from "@/features/editing/contracts";
import type { AutoReelProjectConfig, AutoReelSummary } from "@/features/auto-reel/contracts";

export type StyleId =
  | "billboard"
  | "eclipse"
  | "layercut"
  | "afterglow"
  | "gridlock"
  | "documentary"
  | "newsprint"
  | "sketchbook"
  | "cinematic"
  | "retro"
  | "explainer"
  | "minimal";
export type UpcomingStyleId = never;

export type FontId = "anton" | "archivo" | "serif";

export type AspectRatioId = "9:16" | "4:5" | "1:1" | "16:9";

export type ResolutionId = "1080p" | "720p";

export type FrameRate = 30 | 60;

export type PalettePresetId =
  | "ember"
  | "paper"
  | "cobalt"
  | "acid"
  | "mono"
  | "dusk"
  | "bone"
  | "lime"
  | "archival"
  | "newsprint"
  | "pencil"
  | "teal"
  | "vhs"
  | "sky"
  | "sage"
  | "custom";

export interface TypographySettings {
  fontId: FontId;
  uppercase: boolean;
  /** Relative size multiplier for the oversized Billboard word (0.8 – 1.2). */
  scale: number;
}

export interface PaletteSettings {
  presetId: PalettePresetId;
  background: string;
  foreground: string;
  accent: string;
}

export interface OutputSettings {
  aspect: AspectRatioId;
  resolution: ResolutionId;
  fps: FrameRate;
  /** Container only for now; kept in the draft so future formats slot in. */
  container: "mp4";
}

/** User overrides applied on top of generated transcript phrases, by phrase id. */
export interface PhraseEdit {
  /** Replacement caption; falls back to the generated caption when empty. */
  text?: string;
  /** Explicit emphasis tokens (max 4), matched case-insensitively to the caption. */
  emphasis?: readonly string[];
}

export type PhraseMode = "auto" | "manual";

export interface TranscriptSource {
  /** Identity of the imported source file: name + byte size + lastModified. */
  key: string;
  fileName: string;
}

export interface RenderRecord {
  id: string;
  fileName: string;
  url: string;
  styleId: StyleId;
  styleName: string;
  createdAt: string;
  durationMs: number;
  sourceDurationMs: number;
  width: number;
  height: number;
  fps: number;
  sizeBytes: number;
  specHash: string;
  sourceName: string;
  projectName: string;
  /** Present when the render came from the shared Auto Reel engine. */
  autoReel?: AutoReelSummary;
}

export interface StudioProject {
  version: 1;
  /** Stable server project id when this draft came from the shared host store. */
  id?: string;
  name: string;
  styleId: StyleId;
  typography: TypographySettings;
  palette: PaletteSettings;
  output: OutputSettings;
  /** Show the non-destructive type overlay on top of the source preview. */
  overlayEnabled: boolean;
  /**
   * Manual phrase sheet — one phrase per line. Kept as an alternative to
   * generated transcript phrases; never uploaded.
   */
  script: string;
  /** Locally generated transcript for the saved source clip, if any. */
  transcript: Transcript | null;
  /** Which clip the saved transcript belongs to. */
  transcriptSource: TranscriptSource | null;
  /** Per-phrase user overrides on top of generated transcript phrases. */
  phraseEdits: Record<string, PhraseEdit>;
  /** Generated transcript phrases ("auto") vs the manual phrase sheet. */
  phraseMode: PhraseMode;
  /** Most recent completed local render, if any. */
  lastRender: RenderRecord | null;
  /** Multi-source media library. Optional so v1 single-clip drafts stay valid. */
  media?: MediaAsset[];
  /** Ordered multi-source timeline. Absent keeps the original single-clip flow. */
  timeline?: TimelinePlan | null;
  /** Optional per-project recipe controls, e.g. camera/sound intensity. */
  recipeParams?: RecipeParams;
  /** Optional shared Auto Reel configuration (Studio/MCP render dispatch). */
  autoReel?: AutoReelProjectConfig;
  createdAt?: string;
  updatedAt?: string;
}

export interface VideoMeta {
  duration: number;
  width: number;
  height: number;
}

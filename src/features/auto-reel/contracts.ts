/**
 * Shared Auto Reel contracts.
 *
 * Auto Reel is one local editing engine: a raw talking-head clip (plus optional
 * music, supporting media and a short brief) is transcribed, analysed by a
 * transparent heuristic narrative planner, storyboarded into designed shots,
 * rendered through FFmpeg + ASS and inspected before export. Studio and the
 * workspace/MCP project path call the same modules.
 */

export const AUTO_REEL_WIDTH = 1080;
export const AUTO_REEL_HEIGHT = 1920;
export const AUTO_REEL_FPS = 30;

export interface AutoReelTheme {
  id: "ember" | "midnight" | "editorial";
  ink: string;
  inkRaised: string;
  paper: string;
  paperDeep: string;
  accent: string;
  accent2: string;
  accent3: string;
  muted: string;
}

export interface AutoReelWord {
  text: string;
  clean: string;
  startMs: number;
  endMs: number;
  sourceStartMs: number;
  sourceEndMs: number;
  sentenceIndex: number;
  emphasis?: boolean;
}

export interface AutoReelSpeechRange {
  sourceStartMs: number;
  sourceEndMs: number;
  outputStartMs: number;
  outputEndMs: number;
}

export interface AutoReelCaptionChunk {
  id: string;
  startMs: number;
  endMs: number;
  text: string;
  words: AutoReelWord[];
}

export interface AutoReelSentence {
  index: number;
  text: string;
  startMs: number;
  endMs: number;
  wordCount: number;
  scores: {
    hook: number;
    identity: number;
    growth: number;
    proof: number;
    payoff: number;
  };
  bestAct: AutoReelAct;
  selected: boolean;
  decision: string;
}

export interface AutoReelEntities {
  name?: string;
  affiliation?: string;
  duration?: string;
  metric?: {
    value: number;
    suffix: string;
    display: string;
    label: string;
  };
  cause?: string;
  growthTerms: string[];
  payoffTerms: string[];
}

export interface AutoReelNarrativeAnalysis {
  sentences: AutoReelSentence[];
  entities: AutoReelEntities;
  selectedSentenceIndexes: number[];
  omittedSentenceIndexes: number[];
  notes: string[];
  method: "heuristic-transparent";
}

export type AutoReelAct = "hook" | "identity" | "growth" | "proof" | "payoff";

export interface AutoReelBeatMap {
  source: "music" | "none";
  bpm: number | null;
  beatMs: number | null;
  beatsMs: number[];
  strongBeatsMs: number[];
  onsetsMs: number[];
  meanEnergy: number;
  peakEnergy: number;
  durationMs: number;
  notes: string[];
}

export type AutoReelTransitionKind = "slab-wipe" | "shutter" | "flash-cut" | "slide-up" | "ink-sweep";

export interface AutoReelTransition {
  kind: AutoReelTransitionKind;
  durationMs: number;
  label?: string;
}

export type AutoReelShotKind =
  | "speaker-full"
  | "speaker-card"
  | "graphic-chart"
  | "graphic-stat"
  | "supporting";

export interface AutoReelSpeakerRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export type AutoReelBackdropVariant =
  | "ink"
  | "paper"
  | "coral"
  | "ink-grid"
  | "paper-grid"
  | "coral-flat";

export interface AutoReelBackdropSpec {
  variant: AutoReelBackdropVariant;
  glow?: { x: number; y: number; radius: number; color: string; opacity: number };
  grid?: boolean;
  dots?: boolean;
}

export interface AutoReelTimedLine {
  text: string;
  atMs: number;
  size?: "xl" | "lg" | "md" | "sm";
  color?: "ink" | "paper" | "accent" | "accent2" | "accent3";
}

export interface AutoReelHookPanelVisual {
  layout: "hook-panel";
  kicker: string;
  chapter: string;
  lines: AutoReelTimedLine[];
  panelLabel: string;
  panelAtMs: number;
  accentBarAtMs: number;
  motifAtMs: number;
}

export interface AutoReelIdentityCardVisual {
  layout: "identity-card";
  kicker: string;
  chapter: string;
  name: string;
  nameAtMs: number;
  memberLabel: string;
  memberAtMs: number;
  affiliationLabel: string;
  affiliation: string;
  affiliationAtMs: number;
  badge: string;
  badgeAtMs: number;
  cardBorderAtMs: number;
  cardRect: AutoReelSpeakerRect;
}

export interface AutoReelGrowthChartVisual {
  layout: "growth-chart";
  kicker: string;
  chapter: string;
  titleLines: AutoReelTimedLine[];
  seriesLabels: string[];
  seriesAtMs: number[];
  note: string;
  noteAtMs: number;
  barsAtMs: number;
  trendAtMs: number;
  trendLabel: string;
  ticker: string;
}

export interface AutoReelProofSpeakerVisual {
  layout: "proof-speaker";
  kicker: string;
  chapter: string;
  lines: AutoReelTimedLine[];
  panelLabel: string;
  panelAtMs: number;
  accentLineAtMs: number;
}

export interface AutoReelProofStatVisual {
  layout: "proof-stat";
  kicker: string;
  chapter: string;
  valueText: string;
  numericValue: number;
  valueLabel: string;
  valueLabelAtMs: number;
  context: string;
  contextAtMs: number;
  causeLabel: string;
  cause: string;
  causeAtMs: number;
  ringAtMs: number;
  ringMs: number;
  stampAtMs: number;
  ticker: string;
}

export interface AutoReelPayoffQuoteVisual {
  layout: "payoff-quote";
  kicker: string;
  chapter: string;
  quoteLines: AutoReelTimedLine[];
  chip: string;
  chipAtMs: number;
  wordRevealAtMs: number;
  cardRect: AutoReelSpeakerRect;
  attributionName: string;
  attributionMeta: string;
}

export interface AutoReelPayoffKineticVisual {
  layout: "payoff-kinetic";
  kicker: string;
  chapter: string;
  lines: AutoReelTimedLine[];
  arrowAtMs: number;
  endTitle: string;
  endSubtitle: string;
  endAtMs: number;
  ticker: string;
}

export interface AutoReelSupportingVisual {
  layout: "supporting-card";
  kicker: string;
  chapter: string;
  title: string;
  caption: string;
  tag: string;
  cardRect: AutoReelSpeakerRect;
}

export type AutoReelVisual =
  | AutoReelHookPanelVisual
  | AutoReelIdentityCardVisual
  | AutoReelGrowthChartVisual
  | AutoReelProofSpeakerVisual
  | AutoReelProofStatVisual
  | AutoReelPayoffQuoteVisual
  | AutoReelPayoffKineticVisual
  | AutoReelSupportingVisual;

export interface AutoReelSupportingRef {
  assetId: string;
  fileName: string;
  kind: "image" | "video";
  sourceStartMs?: number;
}

export interface AutoReelShot {
  id: string;
  sceneId: string;
  kind: AutoReelShotKind;
  startMs: number;
  endMs: number;
  /** Transition from the previous shot into this one. First shot has null. */
  transitionIn: AutoReelTransition | null;
  backdrop: AutoReelBackdropSpec;
  speakerGrade?: "natural" | "warm" | "duotone";
  speakerRect?: AutoReelSpeakerRect;
  supporting?: AutoReelSupportingRef;
  visual: AutoReelVisual;
  beatSnapped?: boolean;
}

export interface AutoReelScene {
  id: string;
  act: AutoReelAct;
  title: string;
  narration: string;
  outputStartMs: number;
  outputEndMs: number;
  sourceStartMs: number;
  sourceEndMs: number;
  shots: AutoReelShot[];
  reason: string;
}

export interface AutoReelCue {
  id: string;
  atMs: number;
  type:
    | "transition"
    | "impact"
    | "whoosh"
    | "tick"
    | "pop"
    | "rise"
    | "stamp"
    | "outro";
  strength: number;
  reason: string;
  beatSnapped?: boolean;
}

export interface AutoReelMusicInfo {
  supplied: boolean;
  fileName?: string;
  volume: number;
  analysis: AutoReelBeatMap;
}

export interface AutoReelPlan {
  version: 1;
  sourceName: string;
  brief: string;
  theme: AutoReelTheme;
  width: number;
  height: number;
  fps: number;
  durationMs: number;
  speechDurationMs: number;
  outroMs: number;
  transcriptModel: string;
  transcriptLanguage: string;
  analysis: AutoReelNarrativeAnalysis;
  speechRanges: AutoReelSpeechRange[];
  words: AutoReelWord[];
  captions: AutoReelCaptionChunk[];
  scenes: AutoReelScene[];
  shots: AutoReelShot[];
  cues: AutoReelCue[];
  music: AutoReelMusicInfo;
  soundMode: "music+sfx" | "sound-design";
  beatSyncNotes: string[];
  warnings: string[];
}

export interface AutoReelInspectionIssue {
  id: string;
  severity: "error" | "warning";
  message: string;
}

export interface AutoReelInspectionCheck {
  id: string;
  label: string;
  passed: boolean;
  detail: string;
}

export interface AutoReelInspectionReport {
  passed: boolean;
  attempts: number;
  durationMs: number;
  width: number;
  height: number;
  fps: number;
  videoCodec: string;
  audioCodec: string;
  hasAudio: boolean;
  sizeBytes: number;
  checks: AutoReelInspectionCheck[];
  issues: AutoReelInspectionIssue[];
  fixesApplied: string[];
  sampledFrames: { atMs: number; meanLuma: number; contrast: number }[];
  loudness: {
    meanDb: number | null;
    maxDb: number | null;
    silenceMs: number;
    clipDetected: boolean;
  };
  blackSegments: { startMs: number; endMs: number }[];
  decodeOk: boolean;
}

export interface AutoReelSummary {
  engine: "auto-reel";
  soundMode: "music+sfx" | "sound-design";
  themeId: AutoReelTheme["id"];
  sceneCount: number;
  shotCount: number;
  musicSupplied: boolean;
  bpm: number | null;
  musicSync: boolean;
  inspection: AutoReelInspectionReport;
  narrative: {
    selected: AutoReelAct[];
    method: AutoReelNarrativeAnalysis["method"];
    notes: string[];
  };
  cues: number;
}

/** Optional shared project hook used by Studio/API and workspace MCP renders. */
export interface AutoReelProjectConfig {
  enabled: boolean;
  brief?: string;
  musicMediaId?: string;
  supportingMediaIds?: string[];
  /** Optional explicit talking-head video asset id; otherwise the first video is used. */
  mainMediaId?: string;
}

export interface AutoReelCompletePayload {
  plan: AutoReelPlan;
  inspection: AutoReelInspectionReport;
  summary: AutoReelSummary;
}

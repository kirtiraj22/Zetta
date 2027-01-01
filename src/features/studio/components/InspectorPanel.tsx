"use client";

import { useCallback, useRef, useState } from "react";
import { Captions, Download, Layers, Palette, RotateCcw, Type as TypeIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import { getStyleManifest } from "@/features/styles/catalog";
import type {
  TimelineAudioLayer,
  TimelineCaption,
  TimelineGraphic,
  TimelineSegment,
  TimelineTitle,
} from "@/features/editing/contracts";
import { ColorControls } from "./controls/ColorControls";
import { OutputControls } from "./controls/OutputControls";
import { PhrasesControls } from "./controls/PhrasesControls";
import { TimelineControls } from "./controls/TimelineControls";
import { TypeControls } from "./controls/TypeControls";
import type { ResolvedPhrases } from "../phrases";
import type { TranscriptionUiModel } from "../transcription-model";
import type {
  OutputSettings,
  PalettePresetId,
  PaletteSettings,
  PhraseEdit,
  PhraseMode,
  StudioProject,
  TypographySettings,
} from "../types";

export type InspectorTab = "type" | "color" | "phrases" | "edit" | "export";

const TABS = [
  { id: "type", label: "Type", icon: TypeIcon },
  { id: "color", label: "Colour", icon: Palette },
  { id: "phrases", label: "Phrases", icon: Captions },
  { id: "edit", label: "Edit", icon: Layers },
  { id: "export", label: "Output", icon: Download },
] as const satisfies readonly { id: InspectorTab; label: string; icon: typeof TypeIcon }[];

interface InspectorPanelProps {
  project: StudioProject;
  activeTab: InspectorTab;
  onTabChange: (tab: InspectorTab) => void;
  onUpdateTypography: (patch: Partial<TypographySettings>) => void;
  onUpdatePalette: (patch: Partial<Omit<PaletteSettings, "presetId">>) => void;
  onApplyPreset: (presetId: PalettePresetId) => void;
  onUpdateOutput: (patch: Partial<OutputSettings>) => void;
  onUpdateScript: (script: string) => void;
  hasClip: boolean;
  clipDurationMs: number;
  resolvedPhrases: ResolvedPhrases;
  transcription: TranscriptionUiModel;
  onSetPhraseMode: (mode: PhraseMode) => void;
  onSetPhraseEdit: (phraseId: string, edit: PhraseEdit | null) => void;
  onClearPhraseEdits: () => void;
  onSetupTranscription: () => void;
  onRetryTranscription: () => void;
  onCancelTranscription: () => void;
  onRefreshTranscription: () => void;
  onSeekPhrase: (timeMs: number) => void;
  onReset: () => void;
  onGenerate: () => void;
  canGenerate: boolean;
  rendering: boolean;
  hasRuntimeFile: (assetId: string) => boolean;
  onActivateTimeline: () => void;
  onAppendSegment: (mediaId: string) => void;
  onUpdateSegment: (segmentId: string, patch: Partial<Omit<TimelineSegment, "id">>) => void;
  onMoveSegment: (segmentId: string, direction: -1 | 1) => void;
  onRemoveSegment: (segmentId: string) => void;
  onAddAudioLayer: (mediaId: string) => void;
  onUpdateAudioLayer: (
    layerId: string,
    patch: Partial<Omit<TimelineAudioLayer, "id" | "mediaId">>,
  ) => void;
  onRemoveAudioLayer: (layerId: string) => void;
  onSetCaptions: (captions: TimelineCaption[]) => void;
  onSetTitles: (titles: TimelineTitle[]) => void;
  onSetGraphics: (graphics: TimelineGraphic[]) => void;
  onSetSoundBed: (enabled: boolean) => void;
  onUpdateRecipeParams: (patch: { intensity?: number }) => void;
}

export function InspectorPanel({
  project,
  activeTab,
  onTabChange,
  onUpdateTypography,
  onUpdatePalette,
  onApplyPreset,
  onUpdateOutput,
  onUpdateScript,
  hasClip,
  clipDurationMs,
  resolvedPhrases,
  transcription,
  onSetPhraseMode,
  onSetPhraseEdit,
  onClearPhraseEdits,
  onSetupTranscription,
  onRetryTranscription,
  onCancelTranscription,
  onRefreshTranscription,
  onSeekPhrase,
  onReset,
  onGenerate,
  canGenerate,
  rendering,
  hasRuntimeFile,
  onActivateTimeline,
  onAppendSegment,
  onUpdateSegment,
  onMoveSegment,
  onRemoveSegment,
  onAddAudioLayer,
  onUpdateAudioLayer,
  onRemoveAudioLayer,
  onSetCaptions,
  onSetTitles,
  onSetGraphics,
  onSetSoundBed,
  onUpdateRecipeParams,
}: InspectorPanelProps) {
  const styleName = getStyleManifest(project.styleId).name;
  const tabRefs = useRef<Record<InspectorTab, HTMLButtonElement | null>>({
    type: null,
    color: null,
    phrases: null,
    edit: null,
    export: null,
  });
  const [resetArmed, setResetArmed] = useState(false);

  const handleTabKeyDown = useCallback(
    (event: React.KeyboardEvent<HTMLDivElement>) => {
      if (event.key !== "ArrowRight" && event.key !== "ArrowLeft") return;
      event.preventDefault();
      const currentIndex = TABS.findIndex((tab) => tab.id === activeTab);
      const delta = event.key === "ArrowRight" ? 1 : -1;
      const next = TABS[(currentIndex + delta + TABS.length) % TABS.length];
      onTabChange(next.id);
      tabRefs.current[next.id]?.focus();
    },
    [activeTab, onTabChange],
  );

  return (
    <div className="flex flex-col">
      <div className="border-b border-line p-4 pb-3 sm:p-5 sm:pb-3">
        <div className="mb-3 flex items-center gap-2">
          <span className="font-mono text-[10.5px] font-medium tracking-[0.14em] text-faint">03</span>
          <h2 className="text-[13px] font-semibold tracking-[-0.01em] text-ink">Fine-tune</h2>
        </div>
        <p className="-mt-1 mb-3 text-[11.5px] leading-relaxed text-muted">
          Optional overrides on top of the <span className="font-medium text-ink-soft">{styleName}</span>{" "}
          recipe. Leave them alone and the style defaults still look finished.
        </p>

        <div
          role="tablist"
          aria-label="Style inspector"
          onKeyDown={handleTabKeyDown}
          className="grid grid-cols-5 gap-0.5 rounded-[12px] border border-line bg-paper-deep/70 p-1"
        >
          {TABS.map((tab) => {
            const Icon = tab.icon;
            const selected = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                ref={(node) => {
                  tabRefs.current[tab.id] = node;
                }}
                id={`studio-tab-${tab.id}`}
                type="button"
                role="tab"
                aria-selected={selected}
                aria-controls={`studio-panel-${tab.id}`}
                tabIndex={selected ? 0 : -1}
                onClick={() => onTabChange(tab.id)}
                className={cn(
                  "inline-flex h-8 items-center justify-center gap-0.5 rounded-[9px] px-0.5 text-[11px] font-medium leading-none transition-[background-color,color,box-shadow]",
                  selected
                    ? "bg-white text-ink shadow-[0_1px_3px_rgba(12,12,13,0.14)]"
                    : "text-muted hover:text-ink",
                )}
              >
                <Icon className="size-3" />
                {tab.label}
              </button>
            );
          })}
        </div>
      </div>

      <div
        id={`studio-panel-${activeTab}`}
        role="tabpanel"
        aria-labelledby={`studio-tab-${activeTab}`}
        className="p-4 sm:p-5"
      >
        {activeTab === "type" ? (
          <TypeControls typography={project.typography} onUpdate={onUpdateTypography} />
        ) : null}
        {activeTab === "color" ? (
          <ColorControls
            palette={project.palette}
            onUpdate={onUpdatePalette}
            onApplyPreset={onApplyPreset}
          />
        ) : null}
        {activeTab === "phrases" ? (
          <PhrasesControls
            script={project.script}
            transcript={project.transcript}
            transcriptSource={project.transcriptSource}
            phraseMode={project.phraseMode}
            phraseEdits={project.phraseEdits}
            resolvedPhrases={resolvedPhrases}
            hasClip={hasClip}
            clipDurationMs={clipDurationMs}
            transcription={transcription}
            onUpdateScript={onUpdateScript}
            onSetPhraseMode={onSetPhraseMode}
            onSetPhraseEdit={onSetPhraseEdit}
            onClearPhraseEdits={onClearPhraseEdits}
            onSetupTranscription={onSetupTranscription}
            onRetryTranscription={onRetryTranscription}
            onCancelTranscription={onCancelTranscription}
            onRefreshTranscription={onRefreshTranscription}
            onSeek={onSeekPhrase}
          />
        ) : null}
        {activeTab === "edit" ? (
          <TimelineControls
            project={project}
            hasRuntimeFile={hasRuntimeFile}
            onActivateTimeline={onActivateTimeline}
            onAppendSegment={onAppendSegment}
            onUpdateSegment={onUpdateSegment}
            onMoveSegment={onMoveSegment}
            onRemoveSegment={onRemoveSegment}
            onAddAudioLayer={onAddAudioLayer}
            onUpdateAudioLayer={onUpdateAudioLayer}
            onRemoveAudioLayer={onRemoveAudioLayer}
            onSetCaptions={onSetCaptions}
            onSetTitles={onSetTitles}
            onSetGraphics={onSetGraphics}
            onSetSoundBed={onSetSoundBed}
            onUpdateRecipeParams={onUpdateRecipeParams}
          />
        ) : null}
        {activeTab === "export" ? (
          <OutputControls
            output={project.output}
            onUpdate={onUpdateOutput}
            onGenerate={onGenerate}
            canGenerate={canGenerate}
            rendering={rendering}
          />
        ) : null}
      </div>

      <div className="border-t border-line px-4 py-3 sm:px-5">
        <button
          type="button"
          onClick={() => {
            if (resetArmed) {
              onReset();
              setResetArmed(false);
            } else {
              setResetArmed(true);
            }
          }}
          onBlur={() => setResetArmed(false)}
          className={cn(
            "inline-flex h-8 w-full items-center justify-center gap-1.5 rounded-[10px] text-[12px] font-medium transition-colors",
            resetArmed
              ? "bg-accent-soft text-accent-deep"
              : "text-muted hover:bg-ink/5 hover:text-ink",
          )}
        >
          <RotateCcw className="size-3.5" />
          {resetArmed ? "Click again to reset the draft" : "Reset draft to defaults"}
        </button>
      </div>
    </div>
  );
}

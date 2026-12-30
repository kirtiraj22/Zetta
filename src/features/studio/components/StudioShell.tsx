"use client";

import { useCallback, useEffect, useState } from "react";
import type { Transcript } from "@/features/rendering/contracts";
import type { TranscriptionCompleteMeta } from "@/features/processing/contracts";
import { usePlayback } from "../hooks/usePlayback";
import { useLocalVideo } from "../hooks/useLocalVideo";
import { useLocalTranscription } from "../hooks/useLocalTranscription";
import { useStudioProject } from "../store";
import { resolveStudioPhrases, videoSourceKey } from "../phrases";
import { buildTranscriptionUiModel } from "../transcription-model";
import { PreviewStage } from "./PreviewStage";
import { SourcePanel } from "./SourcePanel";
import { InspectorPanel, type InspectorTab } from "./InspectorPanel";
import { StudioTopbar } from "./StudioTopbar";

/**
 * Studio shell: local media, automatic local transcription, live Billboard
 * preview and draft settings. Everything destined for the future local render
 * engine lives in `project` (persisted draft), edited through pure store actions.
 */
export function StudioShell() {
  const studio = useStudioProject();
  const {
    project,
    applyTranscript,
    clearTranscript,
    setPhraseEdit,
    clearPhraseEdits,
    setPhraseMode,
    setOverlayEnabled,
    resetProject,
  } = studio;
  const localVideo = useLocalVideo();
  const playback = usePlayback();
  const { reset: resetPlayback, seek, toggle: toggleVideo } = playback;

  const [studyPlaying, setStudyPlaying] = useState(true);
  const [inspectorTab, setInspectorTab] = useState<InspectorTab>("type");

  const handleTranscriptReady = useCallback(
    (
      transcript: Transcript,
      _meta: TranscriptionCompleteMeta,
      source: { key: string; fileName: string },
    ) => {
      applyTranscript(transcript, source);
      setPhraseMode("auto");
      setOverlayEnabled(true);
    },
    [applyTranscript, setPhraseMode, setOverlayEnabled],
  );

  const transcription = useLocalTranscription({ onTranscript: handleTranscriptReady });
  const {
    startForFile,
    cancelJob,
    retry,
    refreshRuntime,
    setupRuntime,
    runtime,
    runtimeLoading,
    runtimeError,
    job,
    setup,
  } = transcription;

  const hasUsableVideo = Boolean(localVideo.video) && !localVideo.playbackFailed;
  const hasClip = Boolean(localVideo.video);
  const clipDurationMs = localVideo.meta
    ? Math.max(0, Math.round(localVideo.meta.duration * 1000))
    : 0;
  const sourceKey = localVideo.video ? videoSourceKey(localVideo.video.file) : null;

  const transcriptionModel = buildTranscriptionUiModel({
    runtime,
    runtimeLoading,
    runtimeError,
    job,
    setup,
    transcript: project.transcript,
    transcriptSource: project.transcriptSource,
    hasClip,
    sourceKey,
  });

  const resolvedPhrases = resolveStudioPhrases(project, {
    hasClip: hasUsableVideo,
    durationMs: clipDurationMs,
  });

  const handleSelectFile = useCallback(
    (file: File | null | undefined) => {
      const accepted = localVideo.selectFile(file);
      if (!accepted || !file) return;
      resetPlayback();
      setStudyPlaying(true);
      setInspectorTab("phrases");

      const key = videoSourceKey(file);
      if (project.transcript && project.transcriptSource?.key === key) {
        cancelJob();
        setOverlayEnabled(true);
      } else {
        clearTranscript();
        startForFile(file, key);
      }
    },
    [
      localVideo,
      resetPlayback,
      project.transcript,
      project.transcriptSource,
      cancelJob,
      setOverlayEnabled,
      clearTranscript,
      startForFile,
    ],
  );

  const handleClearVideo = useCallback(() => {
    cancelJob();
    localVideo.clear();
    resetPlayback();
    setStudyPlaying(true);
  }, [cancelJob, localVideo, resetPlayback]);

  const handleReset = useCallback(() => {
    cancelJob();
    resetProject();
  }, [cancelJob, resetProject]);

  const handlePhraseSeek = useCallback(
    (timeMs: number) => {
      seek(timeMs / 1000);
    },
    [seek],
  );

  const handleExportClick = useCallback(() => {
    setInspectorTab("export");
    if (typeof window !== "undefined" && window.matchMedia("(max-width: 1023px)").matches) {
      document.getElementById("studio-inspector")?.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  }, []);

  // Space toggles playback unless the visitor is typing or focused on a control.
  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.code !== "Space") return;
      const target = event.target as HTMLElement | null;
      if (target?.closest("input, textarea, select, button, a, [contenteditable='true'], [role='switch']")) {
        return;
      }
      event.preventDefault();
      if (hasUsableVideo) {
        toggleVideo();
      } else {
        setStudyPlaying((current) => !current);
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [hasUsableVideo, toggleVideo]);

  return (
    <div className="min-h-dvh bg-[linear-gradient(180deg,#f1eee8_0%,#e8e3da_100%)] text-ink">
      <StudioTopbar
        projectName={project.name}
        hydrated={studio.hydrated}
        saveStatus={studio.saveStatus}
        onNameChange={studio.setName}
        onExportClick={handleExportClick}
      />

      <div className="mx-auto grid w-full max-w-[1760px] gap-3 p-3 sm:p-4 lg:h-[calc(100dvh-60px)] lg:grid-cols-[292px_minmax(0,1fr)_332px] lg:gap-4 lg:overflow-hidden xl:grid-cols-[306px_minmax(0,1fr)_348px]">
        <aside
          aria-label="Source and style"
          className="studio-scroll order-2 min-h-0 rounded-[22px] border border-line bg-paper-soft lg:order-1 lg:overflow-y-auto"
        >
          <SourcePanel
            video={localVideo.video}
            meta={localVideo.meta}
            error={localVideo.error}
            isLoading={localVideo.isLoading}
            onSelectFile={handleSelectFile}
            onClear={handleClearVideo}
            transcription={transcriptionModel}
            onSetupTranscription={() => {
              void setupRuntime();
            }}
            onRetryTranscription={retry}
            onCancelTranscription={cancelJob}
            onRefreshTranscription={() => {
              void refreshRuntime();
            }}
          />
        </aside>

        <main className="order-1 min-h-0 min-w-0 lg:order-2">
          <PreviewStage
            project={project}
            video={localVideo.video}
            videoError={localVideo.error}
            videoFailed={localVideo.playbackFailed}
            videoLoading={localVideo.isLoading}
            studyPlaying={studyPlaying}
            overlayEnabled={project.overlayEnabled}
            playback={playback}
            phrases={resolvedPhrases.phrases}
            phraseSource={resolvedPhrases.source}
            onClearVideo={handleClearVideo}
            onToggleStudy={() => setStudyPlaying((current) => !current)}
            onToggleOverlay={setOverlayEnabled}
            onLoadedMetadata={localVideo.handleLoadedMetadata}
            onVideoError={localVideo.handleVideoError}
          />
        </main>

        <aside
          id="studio-inspector"
          aria-label="Look and output"
          className="studio-scroll order-3 min-h-0 scroll-mt-[76px] rounded-[22px] border border-line bg-paper-soft lg:overflow-y-auto"
        >
          <InspectorPanel
            project={project}
            activeTab={inspectorTab}
            onTabChange={setInspectorTab}
            onUpdateTypography={studio.updateTypography}
            onUpdatePalette={studio.updatePalette}
            onApplyPreset={studio.applyPalettePreset}
            onUpdateOutput={studio.updateOutput}
            onUpdateScript={studio.setScript}
            hasClip={hasUsableVideo}
            clipDurationMs={clipDurationMs}
            resolvedPhrases={resolvedPhrases}
            transcription={transcriptionModel}
            onSetPhraseMode={setPhraseMode}
            onSetPhraseEdit={setPhraseEdit}
            onClearPhraseEdits={clearPhraseEdits}
            onSetupTranscription={() => {
              void setupRuntime();
            }}
            onRetryTranscription={retry}
            onCancelTranscription={cancelJob}
            onRefreshTranscription={() => {
              void refreshRuntime();
            }}
            onSeekPhrase={handlePhraseSeek}
            onReset={handleReset}
          />
        </aside>
      </div>
    </div>
  );
}

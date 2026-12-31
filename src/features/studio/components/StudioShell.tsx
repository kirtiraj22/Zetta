"use client";

import { useCallback, useEffect, useState } from "react";
import type { Transcript } from "@/features/rendering/contracts";
import type { TranscriptionCompleteMeta } from "@/features/processing/contracts";
import { getStyleManifest, isStyleId } from "@/features/styles/catalog";
import { usePlayback } from "../hooks/usePlayback";
import { useLocalVideo } from "../hooks/useLocalVideo";
import { useLocalTranscription } from "../hooks/useLocalTranscription";
import { useLocalRender } from "../hooks/useLocalRender";
import { useStudioProject } from "../store";
import { resolveStudioPhrases, videoSourceKey } from "../phrases";
import { buildTranscriptionUiModel } from "../transcription-model";
import type { RenderRecord, StyleId } from "../types";
import { PreviewStage } from "./PreviewStage";
import { SourcePanel } from "./SourcePanel";
import { InspectorPanel, type InspectorTab } from "./InspectorPanel";
import { OutputShelf } from "./OutputShelf";
import { StudioTopbar } from "./StudioTopbar";

/**
 * Studio shell: local media, automatic local transcription, style recipes,
 * live preview, a real local FFmpeg render and the finished MP4 shelf.
 * Everything persists as a draft in localStorage; media stays on this machine.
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
    selectStyle,
    setLastRender,
    resetProject,
  } = studio;
  const localVideo = useLocalVideo();
  const playback = usePlayback();
  const { reset: resetPlayback, seek, toggle: toggleVideo } = playback;

  const [studyPlaying, setStudyPlaying] = useState(true);
  const [inspectorTab, setInspectorTab] = useState<InspectorTab>("type");
  const [showResult, setShowResult] = useState(false);

  const handleRenderComplete = useCallback(
    (record: RenderRecord) => {
      setLastRender(record);
      setShowResult(true);
      setOverlayEnabled(true);
    },
    [setLastRender, setOverlayEnabled],
  );

  const localRender = useLocalRender({ onComplete: handleRenderComplete });
  const {
    renders,
    rendersLoading,
    libraryError,
    job: renderJob,
    startRender,
    cancelRender,
    refreshRenders,
    deleteRender,
  } = localRender;

  const resultRecord = project.lastRender;
  const activeResultId = showResult && resultRecord ? resultRecord.id : null;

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

  // Deep-link support: /studio?style=eclipse applies the style once on load.
  useEffect(() => {
    if (!studio.hydrated) return;
    const params = new URLSearchParams(window.location.search);
    const requested = params.get("style");
    if (isStyleId(requested)) {
      selectStyle(requested as StyleId);
      const clean = new URL(window.location.href);
      clean.searchParams.delete("style");
      window.history.replaceState(null, "", clean.toString());
    }
    // Only run for the first hydrated pass.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [studio.hydrated]);

  const hasUsableVideo = Boolean(localVideo.video) && !localVideo.playbackFailed;
  const hasClip = Boolean(localVideo.video);
  const clipDurationMs = localVideo.meta
    ? Math.max(0, Math.round(localVideo.meta.duration * 1000))
    : 0;
  const sourceKey = localVideo.video ? videoSourceKey(localVideo.video.file) : null;
  const styleName = getStyleManifest(project.styleId).name;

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
      setShowResult(false);
      setInspectorTab("type");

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
    cancelRender();
    localVideo.clear();
    resetPlayback();
    setStudyPlaying(true);
    setShowResult(false);
  }, [cancelJob, cancelRender, localVideo, resetPlayback]);

  const handleReset = useCallback(() => {
    cancelJob();
    cancelRender();
    resetProject();
    setShowResult(false);
  }, [cancelJob, cancelRender, resetProject]);

  const handleStyleSelect = useCallback(
    (styleId: StyleId) => {
      selectStyle(styleId);
      setShowResult(false);
    },
    [selectStyle],
  );

  const handleGenerate = useCallback(() => {
    if (!localVideo.video || localVideo.playbackFailed || renderJob.phase === "running") return;
    setShowResult(false);
    startRender({ file: localVideo.video.file, project });
  }, [localVideo.video, localVideo.playbackFailed, renderJob.phase, startRender, project]);

  const handleOpenRender = useCallback(
    (record: RenderRecord) => {
      setLastRender(record);
      setShowResult(true);
    },
    [setLastRender],
  );

  const handleDeleteRender = useCallback(
    (id: string) => {
      void deleteRender(id).then((deleted) => {
        if (!deleted) return;
        if (project.lastRender?.id === id) {
          setLastRender(null);
          setShowResult(false);
        }
      });
    },
    [deleteRender, project.lastRender, setLastRender],
  );

  const handlePhraseSeek = useCallback(
    (timeMs: number) => {
      setShowResult(false);
      seek(timeMs / 1000);
    },
    [seek],
  );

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
    <div className="min-h-dvh bg-[linear-gradient(180deg,#f1eee8_0%,#e8e3da_125%)] text-ink">
      <StudioTopbar
        projectName={project.name}
        hydrated={studio.hydrated}
        saveStatus={studio.saveStatus}
        styleId={project.styleId}
        onNameChange={studio.setName}
        onGenerate={handleGenerate}
        canGenerate={hasUsableVideo}
        rendering={renderJob.phase === "running"}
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
            styleId={project.styleId}
            onSelectStyle={handleStyleSelect}
          />
        </aside>

        <main className="order-1 flex min-h-0 min-w-0 flex-col gap-3 lg:order-2">
          <div className="min-h-0 flex-1">
            <PreviewStage
              project={project}
              styleName={styleName}
              video={localVideo.video}
              videoError={localVideo.error}
              videoFailed={localVideo.playbackFailed}
              videoLoading={localVideo.isLoading}
              studyPlaying={studyPlaying}
              overlayEnabled={project.overlayEnabled}
              playback={playback}
              phrases={resolvedPhrases.phrases}
              phraseSource={resolvedPhrases.source}
              result={resultRecord}
              showResult={showResult}
              renderJob={renderJob}
              onShowResult={() => setShowResult(true)}
              onShowPreview={() => setShowResult(false)}
              onCancelRender={cancelRender}
              onClearVideo={handleClearVideo}
              onToggleStudy={() => setStudyPlaying((current) => !current)}
              onToggleOverlay={setOverlayEnabled}
              onLoadedMetadata={localVideo.handleLoadedMetadata}
              onVideoError={localVideo.handleVideoError}
            />
          </div>
          <div className="shrink-0">
            <OutputShelf
              renders={renders}
              loading={rendersLoading}
              error={libraryError}
              activeId={activeResultId}
              onOpen={handleOpenRender}
              onDelete={handleDeleteRender}
              onRefresh={() => {
                void refreshRenders();
              }}
            />
          </div>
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
            onGenerate={handleGenerate}
            canGenerate={hasUsableVideo}
            rendering={renderJob.phase === "running"}
          />
        </aside>
      </div>
    </div>
  );
}

"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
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
import {
  estimateTimelineDuration,
  getEffectiveTimeline,
} from "@/features/editing/validation";
import type { RenderRecord, StyleId } from "../types";
import {
  createMediaAssetFromFile,
  isSupportedMediaFile,
  mediaKindForFile,
  probeClientMedia,
} from "../media";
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
    setSingleMedia,
    addMediaAssets,
    updateMediaAsset,
    removeMediaAsset,
    clearMedia,
    setAutoReelConfig,
  } = studio;
  const localVideo = useLocalVideo();
  const playback = usePlayback();
  const { reset: resetPlayback, seek, toggle: toggleVideo } = playback;

  const [studyPlaying, setStudyPlaying] = useState(true);
  const [inspectorTab, setInspectorTab] = useState<InspectorTab>("type");
  const [showResult, setShowResult] = useState(false);
  const [primaryAssetId, setPrimaryAssetId] = useState<string | null>(null);
  const [mediaError, setMediaError] = useState<string | null>(null);
  const [runtimeFiles, setRuntimeFiles] = useState<Record<string, File>>({});
  const runtimeFilesRef = useRef<Record<string, File>>({});
  const previewUrlsRef = useRef<Map<string, string>>(new Map());
  const [previewUrls, setPreviewUrls] = useState<Record<string, string>>({});

  const hasRuntimeFile = useCallback(
    (assetId: string) => Boolean(runtimeFiles[assetId]),
    [runtimeFiles],
  );

  const releaseAllRuntime = useCallback(() => {
    for (const url of previewUrlsRef.current.values()) URL.revokeObjectURL(url);
    previewUrlsRef.current.clear();
    setPreviewUrls({});
    runtimeFilesRef.current = {};
    setRuntimeFiles({});
    setPrimaryAssetId(null);
  }, []);

  const releaseAssetRuntime = useCallback((assetId: string) => {
    const previewUrl = previewUrlsRef.current.get(assetId);
    if (previewUrl) {
      URL.revokeObjectURL(previewUrl);
      previewUrlsRef.current.delete(assetId);
      setPreviewUrls(Object.fromEntries(previewUrlsRef.current));
    }
    if (assetId in runtimeFilesRef.current) {
      const next = { ...runtimeFilesRef.current };
      delete next[assetId];
      runtimeFilesRef.current = next;
      setRuntimeFiles(next);
    }
  }, []);

  useEffect(
    () => () => {
      for (const url of previewUrlsRef.current.values()) URL.revokeObjectURL(url);
      previewUrlsRef.current.clear();
    },
    [],
  );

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
    startAutoReel,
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
  const media = useMemo(() => project.media ?? [], [project.media]);
  const activeTimeline = useMemo(
    () => project.timeline ?? getEffectiveTimeline(project),
    [project],
  );
  const mediaById = useMemo(() => new Map(media.map((asset) => [asset.id, asset])), [media]);
  const timelineEstimate = useMemo(
    () =>
      activeTimeline
        ? estimateTimelineDuration(activeTimeline, mediaById)
        : { durationMs: 0, hasUnknown: false, segmentDurations: new Map<string, number>() },
    [activeTimeline, mediaById],
  );
  const visualMedia = media.filter((asset) => asset.kind !== "audio");
  const hasVisualMedia = visualMedia.length > 0;
  const hasClip = Boolean(localVideo.video) || hasVisualMedia;
  const clipDurationMs = localVideo.meta
    ? Math.max(0, Math.round(localVideo.meta.duration * 1000))
    : 0;
  const phraseDurationMs = project.timeline
    ? timelineEstimate.durationMs
    : clipDurationMs || timelineEstimate.durationMs;
  const requiredFileIds = useMemo(() => {
    const ids = new Set<string>();
    if (activeTimeline) {
      for (const segment of activeTimeline.segments) ids.add(segment.mediaId);
      for (const layer of activeTimeline.audio ?? []) ids.add(layer.mediaId);
    } else {
      for (const asset of media) {
        if (asset.kind !== "audio") ids.add(asset.id);
      }
    }
    return [...ids];
  }, [activeTimeline, media]);
  const missingFileIds = requiredFileIds.filter((id) => !runtimeFiles[id]);
  const missingFileNames = missingFileIds.map(
    (id) => media.find((asset) => asset.id === id)?.fileName ?? id,
  );
  const legacySingleEligible =
    !project.timeline &&
    media.length === 1 &&
    media[0].kind === "video" &&
    hasUsableVideo &&
    Boolean(localVideo.video) &&
    runtimeFiles[media[0].id] === localVideo.video?.file;
  const compositionMode =
    Boolean(project.timeline) ||
    media.some((asset) => asset.kind !== "video") ||
    media.length > 1;
  const canGenerate = legacySingleEligible
    ? true
    : Boolean(project.timeline) || compositionMode
      ? hasVisualMedia && missingFileIds.length === 0 && media.length > 0
      : hasUsableVideo;
  const hasReelSource = media.some(
    (asset) => asset.kind === "video" && Boolean(runtimeFiles[asset.id]),
  ) || Boolean(localVideo.video?.file);
  const canMakeReel = hasReelSource && !localVideo.isLoading;
  const primaryImageUrl = useMemo(() => {
    if (hasUsableVideo) return null;
    const firstImage = visualMedia.find((asset) => asset.kind === "image");
    return firstImage ? previewUrls[firstImage.id] ?? null : null;
  }, [hasUsableVideo, visualMedia, previewUrls]);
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
    hasClip,
    durationMs: phraseDurationMs,
  });

  const startPrimaryTranscription = useCallback(
    (file: File) => {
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
      cancelJob,
      clearTranscript,
      project.transcript,
      project.transcriptSource,
      setOverlayEnabled,
      startForFile,
    ],
  );

  const handleSelectFiles = useCallback(
    (files: File[]) => {
      if (files.length === 0) return;
      const nonEmpty = files.filter((file) => file.size > 0);
      const accepted = nonEmpty.filter((file) => isSupportedMediaFile(file));
      const skipped = nonEmpty.length - accepted.length;
      if (accepted.length === 0) {
        setMediaError(
          nonEmpty.length === 0
            ? "The selected file is empty. Choose a video, image or audio file with content."
            : "Only video, image and audio files are supported.",
        );
        return;
      }
      setMediaError(
        skipped > 0
          ? `Skipped ${skipped} unsupported file${skipped === 1 ? "" : "s"}. Use video, image or audio.`
          : null,
      );

      const existing = project.media ?? [];
      const legacySingleMode =
        !project.timeline &&
        existing.length <= 1 &&
        existing.every((asset) => asset.kind === "video");
      const firstKind = mediaKindForFile(accepted[0]);

      // Single video in legacy auto mode replaces the current single clip.
      if (accepted.length === 1 && legacySingleMode && firstKind === "video") {
        const file = accepted[0];
        if (!localVideo.selectFile(file)) return;
        releaseAllRuntime();
        const asset = createMediaAssetFromFile(file);
        runtimeFilesRef.current = { [asset.id]: file };
        setRuntimeFiles({ ...runtimeFilesRef.current });
        setPrimaryAssetId(asset.id);
        setSingleMedia(asset);
        resetPlayback();
        setStudyPlaying(true);
        setShowResult(false);
        setInspectorTab("type");
        startPrimaryTranscription(file);
        void probeClientMedia(file, "video").then((meta) => {
          if (Object.keys(meta).length > 0) updateMediaAsset(asset.id, meta);
        });
        return;
      }

      // Additive multi-source path: append files to the media library and
      // activate/materialize the composition timeline when needed.
      const newAssets = accepted.map((file) => createMediaAssetFromFile(file));
      const nextRuntime = { ...runtimeFilesRef.current };
      const nextPreviewUrls = new Map(previewUrlsRef.current);
      newAssets.forEach((asset, index) => {
        const file = accepted[index];
        nextRuntime[asset.id] = file;
        if (asset.kind === "image") {
          const previousUrl = nextPreviewUrls.get(asset.id);
          if (previousUrl) URL.revokeObjectURL(previousUrl);
          nextPreviewUrls.set(asset.id, URL.createObjectURL(file));
        }
      });
      runtimeFilesRef.current = nextRuntime;
      previewUrlsRef.current = nextPreviewUrls;
      setRuntimeFiles({ ...nextRuntime });
      setPreviewUrls(Object.fromEntries(nextPreviewUrls));

      const visualBefore = existing.filter((asset) => asset.kind !== "audio").length;
      const visualNew = newAssets.filter((asset) => asset.kind !== "audio").length;
      const activateTimeline =
        Boolean(project.timeline) ||
        newAssets.some((asset) => asset.kind !== "video") ||
        existing.some((asset) => asset.kind !== "video") ||
        visualBefore + visualNew > 1;
      addMediaAssets(newAssets, { activateTimeline });
      newAssets.forEach((asset, index) => {
        void probeClientMedia(accepted[index], asset.kind).then((meta) => {
          if (Object.keys(meta).length > 0) updateMediaAsset(asset.id, meta);
        });
      });

      if (!localVideo.video) {
        const videoIndex = newAssets.findIndex((asset) => asset.kind === "video");
        if (videoIndex >= 0) {
          const videoFile = accepted[videoIndex];
          if (localVideo.selectFile(videoFile)) {
            setPrimaryAssetId(newAssets[videoIndex].id);
            resetPlayback();
            setStudyPlaying(true);
            startPrimaryTranscription(videoFile);
          }
        }
      }
      setShowResult(false);
      if (activateTimeline) setInspectorTab("edit");
    },
    [
      addMediaAssets,
      localVideo,
      project.media,
      project.timeline,
      resetPlayback,
      setSingleMedia,
      startPrimaryTranscription,
      updateMediaAsset,
      releaseAllRuntime,
    ],
  );

  const handleReattachMedia = useCallback(
    (assetId: string, file: File) => {
      const asset = (project.media ?? []).find((entry) => entry.id === assetId);
      if (!asset) return;
      if (file.size <= 0) {
        setMediaError(`"${file.name}" is empty and cannot be attached.`);
        return;
      }
      if (!isSupportedMediaFile(file)) {
        setMediaError(`"${file.name}" is not a supported video, image or audio file.`);
        return;
      }
      const incomingKind = mediaKindForFile(file);
      if (incomingKind !== asset.kind) {
        setMediaError(
          `"${file.name}" is ${incomingKind}, but "${asset.fileName}" expects ${asset.kind}. Choose a matching file.`,
        );
        return;
      }
      const nextRuntime = { ...runtimeFilesRef.current, [assetId]: file };
      runtimeFilesRef.current = nextRuntime;
      setRuntimeFiles(nextRuntime);
      if (asset.kind === "image") {
        const previousUrl = previewUrlsRef.current.get(assetId);
        if (previousUrl) URL.revokeObjectURL(previousUrl);
        previewUrlsRef.current.set(assetId, URL.createObjectURL(file));
        setPreviewUrls(Object.fromEntries(previewUrlsRef.current));
      }
      if (asset.kind === "video" && !localVideo.video) {
        if (localVideo.selectFile(file)) {
          setPrimaryAssetId(assetId);
          resetPlayback();
          startPrimaryTranscription(file);
        }
      }
      void probeClientMedia(file, asset.kind).then((meta) => {
        if (Object.keys(meta).length > 0) updateMediaAsset(assetId, meta);
      });
      setMediaError(null);
    },
    [
      localVideo,
      project.media,
      resetPlayback,
      startPrimaryTranscription,
      updateMediaAsset,
    ],
  );

  const handleRemoveMedia = useCallback(
    (assetId: string) => {
      const wasPrimary = assetId === primaryAssetId;
      const removedAsset = (project.media ?? []).find((asset) => asset.id === assetId);
      releaseAssetRuntime(assetId);
      removeMediaAsset(assetId);
      setMediaError(null);
      if (!wasPrimary) return;
      cancelJob();
      const nextPrimary = (project.media ?? []).find(
        (asset) =>
          asset.id !== assetId &&
          asset.kind === "video" &&
          Boolean(runtimeFilesRef.current[asset.id]),
      );
      if (nextPrimary && runtimeFilesRef.current[nextPrimary.id]) {
        const nextFile = runtimeFilesRef.current[nextPrimary.id];
        if (localVideo.selectFile(nextFile)) {
          setPrimaryAssetId(nextPrimary.id);
          resetPlayback();
          startPrimaryTranscription(nextFile);
        } else {
          setPrimaryAssetId(null);
        }
      } else {
        localVideo.clear();
        setPrimaryAssetId(null);
        if (removedAsset?.kind === "video") clearTranscript();
      }
    },
    [
      cancelJob,
      clearTranscript,
      localVideo,
      primaryAssetId,
      project.media,
      releaseAssetRuntime,
      removeMediaAsset,
      resetPlayback,
      startPrimaryTranscription,
    ],
  );

  const handleLoadedMetadata = useCallback(
    (meta: { duration: number; width: number; height: number }) => {
      localVideo.handleLoadedMetadata(meta);
      if (primaryAssetId) {
        updateMediaAsset(primaryAssetId, {
          durationMs: Math.max(0, Math.round(meta.duration * 1000)),
          width: Math.max(0, meta.width),
          height: Math.max(0, meta.height),
        });
      }
    },
    [localVideo, primaryAssetId, updateMediaAsset],
  );

  const handleClearVideo = useCallback(() => {
    cancelJob();
    cancelRender();
    localVideo.clear();
    clearMedia();
    releaseAllRuntime();
    resetPlayback();
    setStudyPlaying(true);
    setShowResult(false);
    setMediaError(null);
  }, [cancelJob, cancelRender, clearMedia, localVideo, releaseAllRuntime, resetPlayback]);

  const handleReset = useCallback(() => {
    cancelJob();
    cancelRender();
    localVideo.clear();
    releaseAllRuntime();
    resetPlayback();
    resetProject();
    setShowResult(false);
    setMediaError(null);
  }, [cancelJob, cancelRender, localVideo, releaseAllRuntime, resetPlayback, resetProject]);

  const handleStyleSelect = useCallback(
    (styleId: StyleId) => {
      selectStyle(styleId);
      setShowResult(false);
    },
    [selectStyle],
  );

  const handleGenerate = useCallback(() => {
    if (renderJob.phase === "running") return;
    setShowResult(false);
    if (legacySingleEligible && localVideo.video) {
      setMediaError(null);
      startRender({ file: localVideo.video.file, project });
      return;
    }
    if (!project.timeline && media.length === 1 && media[0].kind === "video") {
      const soleFile = runtimeFiles[media[0].id];
      if (soleFile) {
        setMediaError(null);
        startRender({ file: soleFile, project });
        return;
      }
    }
    if (missingFileIds.length > 0) {
      setMediaError(
        `Re-attach missing local file${missingFileIds.length === 1 ? "" : "s"} before rendering: ${missingFileNames.join(", ")}.`,
      );
      setInspectorTab("edit");
      return;
    }
    const files = new Map<string, File>();
    for (const asset of media) {
      const file = runtimeFiles[asset.id];
      if (file) files.set(asset.id, file);
    }
    setMediaError(null);
    startRender({ files, project });
  }, [
    legacySingleEligible,
    localVideo.video,
    media,
    missingFileIds.length,
    missingFileNames,
    project,
    renderJob.phase,
    runtimeFiles,
    startRender,
  ]);

  const handleMakeReel = useCallback(() => {
    if (renderJob.phase === "running") return;
    const missing = (project.media ?? []).filter((asset) => !runtimeFiles[asset.id]);
    if (missing.length > 0) {
      setMediaError(
        `Re-attach missing local file${missing.length === 1 ? "" : "s"} before making a Reel: ${missing
          .map((asset) => asset.fileName)
          .join(", ")}.`,
      );
      return;
    }
    const assets = project.media ?? [];
    const sourceAsset = assets.find((asset) => asset.kind === "video" && runtimeFiles[asset.id]);
    const sourceFile = sourceAsset ? runtimeFiles[sourceAsset.id] : localVideo.video?.file ?? null;
    if (!sourceFile) {
      setMediaError("Add a raw talking-head video before making a Reel.");
      return;
    }
    const musicAsset = assets.find((asset) => asset.kind === "audio" && runtimeFiles[asset.id]);
    const supportingAssets = assets.filter(
      (asset) =>
        asset.id !== sourceAsset?.id &&
        (asset.kind === "image" || asset.kind === "video") &&
        runtimeFiles[asset.id],
    );
    const musicFile = musicAsset ? runtimeFiles[musicAsset.id] : null;
    const supportingFiles = supportingAssets.map((asset) => runtimeFiles[asset.id]);
    const brief = project.autoReel?.brief ?? "";
    setAutoReelConfig({
      enabled: true,
      brief,
      ...(sourceAsset ? { mainMediaId: sourceAsset.id } : {}),
      ...(musicAsset ? { musicMediaId: musicAsset.id } : {}),
      ...(supportingAssets.length > 0
        ? { supportingMediaIds: supportingAssets.map((asset) => asset.id) }
        : { supportingMediaIds: [] }),
    });
    setMediaError(null);
    setShowResult(false);
    startAutoReel({
      source: sourceFile,
      music: musicFile,
      supporting: supportingFiles,
      brief,
      projectName: project.name,
      transcript: project.transcript,
    });
  }, [
    localVideo.video,
    project.autoReel?.brief,
    project.media,
    project.name,
    project.transcript,
    renderJob.phase,
    runtimeFiles,
    setAutoReelConfig,
    startAutoReel,
  ]);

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
        canGenerate={canGenerate}
        onMakeReel={handleMakeReel}
        canMakeReel={canMakeReel}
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
            mediaError={mediaError}
            isLoading={localVideo.isLoading}
            media={media}
            hasRuntimeFile={hasRuntimeFile}
            onSelectFiles={handleSelectFiles}
            onReattachMedia={handleReattachMedia}
            onRemoveMedia={handleRemoveMedia}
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
            autoReelBrief={project.autoReel?.brief ?? ""}
            onAutoReelBriefChange={(value) => setAutoReelConfig({ brief: value })}
          />
        </aside>

        <main className="order-1 flex min-h-0 min-w-0 flex-col gap-3 lg:order-2">
          <div className="min-h-0 flex-1">
            <PreviewStage
              project={project}
              styleName={styleName}
              video={localVideo.video}
              imageUrl={primaryImageUrl}
              compositionSummary={
                project.timeline || compositionMode
                  ? {
                      segments: activeTimeline?.segments.length ?? 0,
                      audioLayers: activeTimeline?.audio?.length ?? 0,
                      durationMs: timelineEstimate.durationMs,
                      missingFiles: missingFileIds.length,
                    }
                  : null
              }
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
              onLoadedMetadata={handleLoadedMetadata}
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
            hasClip={hasClip}
            clipDurationMs={phraseDurationMs}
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
            canGenerate={canGenerate}
            rendering={renderJob.phase === "running"}
            hasRuntimeFile={hasRuntimeFile}
            onActivateTimeline={studio.activateTimeline}
            onAppendSegment={studio.appendSegment}
            onUpdateSegment={studio.updateSegment}
            onMoveSegment={studio.moveSegment}
            onRemoveSegment={studio.removeSegment}
            onAddAudioLayer={studio.addAudioLayer}
            onUpdateAudioLayer={studio.updateAudioLayer}
            onRemoveAudioLayer={studio.removeAudioLayer}
            onSetCaptions={studio.setCaptions}
            onSetTitles={studio.setTitles}
            onSetGraphics={studio.setGraphics}
            onSetSoundBed={studio.setSoundBed}
            onUpdateRecipeParams={studio.updateRecipeParams}
          />
        </aside>
      </div>
    </div>
  );
}

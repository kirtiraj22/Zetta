"use client";

import { useState } from "react";
import { Blend, Check, Download, Grid3x3, LoaderCircle, Play, Square, TriangleAlert } from "lucide-react";
import { AnimatePresence, motion } from "framer-motion";
import { cn, formatBytes, formatDuration } from "@/lib/utils";
import { Badge } from "@/components/ui/primitives";
import { Button } from "@/components/ui/Button";
import { findPhraseAt } from "@/features/rendering/timeline";
import type { TimelinePhrase } from "@/features/rendering/contracts";
import { PHRASE_DURATION_MS, STUDY_PHRASES, getAspectOption } from "../constants";
import type { ResolvedPhraseSource } from "../phrases";
import type { RenderRecord, StudioProject } from "../types";
import type { LocalVideo } from "../hooks/useLocalVideo";
import type { usePlayback } from "../hooks/usePlayback";
import type { RenderJobSnapshot } from "../hooks/useLocalRender";
import { useFitDimensions } from "../hooks/useFitDimensions";
import { useStudyCycle } from "../preview/useStudyCycle";
import { StyleComposition, StyleStudy } from "../preview/StyleComposition";
import { TransportBar } from "./TransportBar";

interface PreviewStageProps {
  project: StudioProject;
  styleName: string;
  video: LocalVideo | null;
  /** First image asset in the timeline, when no video preview is available. */
  imageUrl?: string | null;
  /** Summary shown while the composition timeline is active. */
  compositionSummary?: {
    segments: number;
    audioLayers: number;
    durationMs: number;
    missingFiles: number;
  } | null;
  /** Message for validation or playback failures (shown in the source panel). */
  videoError: string | null;
  /** True only when the browser failed to decode the current clip. */
  videoFailed: boolean;
  videoLoading: boolean;
  studyPlaying: boolean;
  overlayEnabled: boolean;
  playback: ReturnType<typeof usePlayback>;
  /** Resolved phrases for the loaded clip (generated transcript or manual sheet). */
  phrases: readonly TimelinePhrase[];
  phraseSource: ResolvedPhraseSource | null;
  result: RenderRecord | null;
  showResult: boolean;
  renderJob: RenderJobSnapshot;
  onShowResult: () => void;
  onShowPreview: () => void;
  onCancelRender: () => void;
  onClearVideo: () => void;
  onToggleStudy: () => void;
  onToggleOverlay: (enabled: boolean) => void;
  onLoadedMetadata: (meta: { duration: number; width: number; height: number }) => void;
  onVideoError: () => void;
}

const chipClasses =
  "inline-flex h-8 items-center gap-1.5 rounded-full border px-3 text-[12px] font-medium leading-none transition-colors";

export function PreviewStage({
  project,
  styleName,
  video,
  imageUrl,
  compositionSummary,
  videoError,
  videoFailed,
  videoLoading,
  studyPlaying,
  overlayEnabled,
  playback,
  phrases,
  phraseSource,
  result,
  showResult,
  renderJob,
  onShowResult,
  onShowPreview,
  onCancelRender,
  onClearVideo,
  onToggleStudy,
  onToggleOverlay,
  onLoadedMetadata,
  onVideoError,
}: PreviewStageProps) {
  const aspect = getAspectOption(project.output.aspect);
  const frameRatio = showResult && result && result.height > 0 ? result.width / result.height : aspect.ratio;
  const { containerRef, size } = useFitDimensions(frameRatio);
  const [showGuides, setShowGuides] = useState(false);

  const {
    videoRef,
    isPlaying: isVideoPlaying,
    currentTime,
    duration,
    muted,
    events: videoEvents,
    toggle: toggleVideo,
    seek,
    toggleMuted,
  } = playback;

  const hasUsableVideo = Boolean(video) && !videoFailed;
  const hasUsableImage = !hasUsableVideo && Boolean(imageUrl);
  const mode: "study" | "video" = hasUsableVideo ? "video" : "study";
  const resultActive = Boolean(showResult && result);

  const clipPhrases = hasUsableVideo && duration > 0 ? phrases : [];
  const activeClipPhrase =
    clipPhrases.length > 0 ? findPhraseAt(clipPhrases, currentTime * 1000) : null;

  const studyActive = !hasUsableVideo
    ? studyPlaying
    : overlayEnabled && isVideoPlaying && clipPhrases.length === 0;
  const overlayCycle = useStudyCycle(STUDY_PHRASES.length, PHRASE_DURATION_MS, studyActive);
  const studyPhrase = STUDY_PHRASES[overlayCycle.index];
  const overlayPhrase = clipPhrases.length > 0 ? activeClipPhrase : studyPhrase;
  const overlayWord = overlayPhrase?.word ?? "";
  const overlayLead = overlayPhrase?.lead ?? "";
  const overlayCaption: string =
    (clipPhrases.length > 0 && activeClipPhrase?.caption) ||
    `${overlayLead} ${overlayWord}`.trim();
  const overlayLabel =
    clipPhrases.length > 0
      ? phraseSource === "generated"
        ? "Generated phrases · live style preview"
        : "Manual phrases · live style preview"
      : "Style study · live style preview";

  const rendering = renderJob.phase === "running";
  const renderPercent =
    renderJob.progress === null ? null : Math.round(Math.min(1, Math.max(0, renderJob.progress)) * 100);

  function handleMetadata(event: React.SyntheticEvent<HTMLVideoElement>) {
    const element = event.currentTarget;
    onLoadedMetadata({
      duration: Number.isFinite(element.duration) ? element.duration : 0,
      width: element.videoWidth,
      height: element.videoHeight,
    });
  }

  return (
    <section
      aria-label="Preview canvas"
      className="flex h-full min-h-0 flex-col rounded-[22px] border border-line bg-white/55 p-3 sm:p-4"
    >
      {/* Stage header: honest state labels + preview/result switching */}
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2 px-0.5">
        <div className="flex flex-wrap items-center gap-1.5">
          {resultActive && result ? (
            <>
              <Badge tone="live" dot>
                Finished MP4 · {result.styleName}
              </Badge>
              <span className="hidden font-mono text-[10px] uppercase tracking-[0.12em] text-faint sm:inline">
                {result.width}×{result.height} · {result.fps} fps
              </span>
            </>
          ) : videoFailed && video ? (
            <Badge tone="accent" dot>
              Clip could not be previewed
            </Badge>
          ) : hasUsableVideo ? (
            <>
              <Badge tone="live" dot>
                Source preview
              </Badge>
              {overlayEnabled ? (
                <Badge tone="progress" dot>
                  {styleName} live preview
                </Badge>
              ) : null}
            </>
          ) : hasUsableImage ? (
            <>
              <Badge tone="live" dot>
                Still preview · first image
              </Badge>
              {overlayEnabled ? (
                <Badge tone="progress" dot>
                  {styleName} live preview
                </Badge>
              ) : null}
            </>
          ) : (
            <Badge tone="accent" dot>
              {styleName} style study · no clip loaded
            </Badge>
          )}
          {compositionSummary && compositionSummary.segments > 0 ? (
            <span className="rounded-full border border-line bg-white/70 px-2.5 py-1 font-mono text-[9.5px] uppercase tracking-[0.1em] text-muted">
              Timeline · {compositionSummary.segments} seg
              {compositionSummary.audioLayers > 0
                ? ` · ${compositionSummary.audioLayers} audio`
                : ""}
              {compositionSummary.durationMs > 0
                ? ` · ${(compositionSummary.durationMs / 1000).toFixed(1)}s`
                : ""}
            </span>
          ) : null}
          {compositionSummary && compositionSummary.missingFiles > 0 ? (
            <Badge tone="accent" dot>
              {compositionSummary.missingFiles} file{compositionSummary.missingFiles === 1 ? "" : "s"}{" "}
              to re-attach
            </Badge>
          ) : null}
          {rendering ? (
            <Badge tone="progress" dot>
              {renderPercent === null ? "Rendering locally…" : `Rendering ${renderPercent}%`}
            </Badge>
          ) : null}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {result ? (
            <div
              role="tablist"
              aria-label="Canvas view"
              className="flex h-8 items-center gap-0.5 rounded-full border border-line bg-white/70 p-0.5"
            >
              <button
                type="button"
                role="tab"
                aria-selected={!showResult}
                onClick={onShowPreview}
                className={cn(
                  "inline-flex h-7 items-center gap-1 rounded-full px-2.5 text-[11.5px] font-medium transition-colors",
                  !showResult ? "bg-ink text-paper" : "text-muted hover:text-ink",
                )}
              >
                <Play className="size-3" />
                Preview
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={showResult}
                onClick={onShowResult}
                className={cn(
                  "inline-flex h-7 items-center gap-1 rounded-full px-2.5 text-[11.5px] font-medium transition-colors",
                  showResult ? "bg-ink text-paper" : "text-muted hover:text-ink",
                )}
              >
                <Check className="size-3" />
                Finished cut
              </button>
            </div>
          ) : null}
          <button
            type="button"
            onClick={() => setShowGuides((current) => !current)}
            aria-pressed={showGuides}
            className={cn(
              chipClasses,
              showGuides
                ? "border-ink bg-ink text-paper"
                : "border-line bg-white/70 text-muted hover:border-line-strong hover:text-ink",
            )}
          >
            <Grid3x3 className="size-3.5" />
            Safe guides
          </button>
          {(hasUsableVideo || hasUsableImage) && !resultActive ? (
            <button
              type="button"
              onClick={() => onToggleOverlay(!overlayEnabled)}
              aria-pressed={overlayEnabled}
              className={cn(
                chipClasses,
                overlayEnabled
                  ? "border-ink bg-ink text-paper"
                  : "border-line bg-white/70 text-muted hover:border-line-strong hover:text-ink",
              )}
            >
              <Blend className="size-3.5" />
              Type preview
            </button>
          ) : null}
        </div>
      </div>

      {/* Render progress / error */}
      {rendering ? (
        <div className="mb-3 rounded-[14px] border border-line bg-white/85 px-3 py-2.5">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="flex items-center gap-2 text-[12px] font-medium text-ink">
                <LoaderCircle className="size-3.5 shrink-0 animate-spin text-accent" />
                <span className="truncate">
                  {renderJob.message ?? "Rendering on this machine…"}
                </span>
              </p>
              <p className="mt-0.5 pl-5 text-[11px] leading-snug text-muted">
                FFmpeg runs locally · {renderPercent === null ? "starting" : `${renderPercent}%`} ·
                you can keep this tab open
              </p>
            </div>
            <button
              type="button"
              onClick={onCancelRender}
              className="inline-flex h-7 shrink-0 items-center gap-1 rounded-lg border border-line-strong bg-white px-2 text-[11px] font-medium text-ink-soft transition-colors hover:border-ink/30 hover:text-ink"
            >
              <Square className="size-3" />
              Cancel
            </button>
          </div>
          <div
            className="mt-2 h-1.5 overflow-hidden rounded-full bg-line"
            role="progressbar"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={renderPercent ?? undefined}
          >
            <div
              className={cn(
                "h-full rounded-full bg-accent transition-[width] duration-300",
                renderPercent === null && "w-1/4 animate-pulse",
              )}
              style={renderPercent === null ? undefined : { width: `${renderPercent}%` }}
            />
          </div>
        </div>
      ) : null}

      {renderJob.phase === "error" ? (
        <div className="mb-3 flex items-start justify-between gap-3 rounded-[14px] border border-accent/25 bg-accent-soft/55 px-3 py-2.5">
          <p className="flex items-start gap-2 text-[12px] leading-snug text-ink">
            <TriangleAlert className="mt-0.5 size-3.5 shrink-0 text-accent-deep" />
            <span>
              <span className="block font-medium">Render didn&apos;t finish</span>
              <span className="text-ink-soft/85">{renderJob.error ?? "The local render failed."}</span>
            </span>
          </p>
        </div>
      ) : null}

      {renderJob.phase === "idle" && renderJob.message && !resultActive ? (
        <p className="mb-3 rounded-[12px] border border-line bg-white/60 px-3 py-2 text-[11.5px] text-muted">
          {renderJob.message}
        </p>
      ) : null}

      {/* Fit-to-space frame */}
      <div
        ref={containerRef}
        className="relative flex h-[min(58vh,560px)] min-h-[340px] w-full flex-1 items-center justify-center lg:h-auto lg:min-h-0"
      >
        {size ? (
          <div
            className="relative overflow-hidden rounded-[20px] bg-night shadow-[0_36px_80px_-36px_rgba(12,12,13,0.6)] ring-1 ring-black/10"
            style={{ width: size.width, height: size.height }}
          >
            {resultActive && result ? (
              <>
                <video
                  key={result.id}
                  src={result.url}
                  className="h-full w-full object-cover"
                  controls
                  playsInline
                  preload="metadata"
                />
                <span className="pointer-events-none absolute left-3 top-3 rounded-full bg-black/60 px-2.5 py-1 font-mono text-[9px] uppercase tracking-[0.16em] text-white/85 backdrop-blur-sm">
                  Real MP4 · {result.styleName}
                </span>
              </>
            ) : hasUsableVideo && video ? (
              <>
                <video
                  key={video.url}
                  ref={videoRef}
                  src={video.url}
                  className="h-full w-full cursor-pointer object-cover"
                  playsInline
                  preload="metadata"
                  onClick={toggleVideo}
                  onLoadedMetadata={handleMetadata}
                  onError={onVideoError}
                  {...videoEvents}
                />

                <AnimatePresence>
                  {overlayEnabled && overlayPhrase ? (
                    <motion.div
                      className="pointer-events-none absolute inset-0 z-20"
                      initial={{ opacity: 0 }}
                      animate={{ opacity: 1 }}
                      exit={{ opacity: 0 }}
                    >
                      <StyleComposition
                        styleId={project.styleId}
                        variant="overlay"
                        word={overlayWord}
                        lead={overlayLead}
                        caption={overlayCaption}
                        palette={project.palette}
                        typography={project.typography}
                        animateWord={isVideoPlaying}
                        index={
                          clipPhrases.length > 0
                            ? clipPhrases.findIndex((phrase) => phrase.id === activeClipPhrase?.id)
                            : overlayCycle.index
                        }
                        total={clipPhrases.length > 0 ? clipPhrases.length : STUDY_PHRASES.length}
                        label="Concept overlay"
                      />
                    </motion.div>
                  ) : null}
                </AnimatePresence>

                {overlayEnabled && overlayPhrase ? (
                  <span className="pointer-events-none absolute bottom-2.5 left-1/2 z-30 -translate-x-1/2 whitespace-nowrap rounded-full bg-black/60 px-2.5 py-1 font-mono text-[9px] uppercase tracking-[0.16em] text-white/80 backdrop-blur-sm">
                    {overlayLabel}
                  </span>
                ) : null}

                {videoLoading ? (
                  <div className="absolute inset-0 z-30 flex items-center justify-center bg-night/70 text-paper">
                    <span className="flex items-center gap-2 text-[13px]">
                      <LoaderCircle className="size-4 animate-spin" />
                      Reading clip…
                    </span>
                  </div>
                ) : null}
              </>
            ) : hasUsableImage && imageUrl ? (
              <>
                {/* First still image preview; the video element above holds the primary video when present. */}
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={imageUrl}
                  alt="First image in the composition timeline"
                  className="h-full w-full object-cover"
                />
                <AnimatePresence>
                  {overlayEnabled && studyPhrase ? (
                    <motion.div
                      className="pointer-events-none absolute inset-0 z-20"
                      initial={{ opacity: 0 }}
                      animate={{ opacity: 1 }}
                      exit={{ opacity: 0 }}
                    >
                      <StyleComposition
                        styleId={project.styleId}
                        variant="overlay"
                        word={studyPhrase.word}
                        lead={studyPhrase.lead}
                        caption={`${studyPhrase.lead} ${studyPhrase.word}`.trim()}
                        palette={project.palette}
                        typography={project.typography}
                        animateWord={studyPlaying}
                        index={overlayCycle.index}
                        total={STUDY_PHRASES.length}
                        label="Still concept overlay"
                      />
                    </motion.div>
                  ) : null}
                </AnimatePresence>
                <span className="pointer-events-none absolute bottom-2.5 left-1/2 z-30 -translate-x-1/2 whitespace-nowrap rounded-full bg-black/60 px-2.5 py-1 font-mono text-[9px] uppercase tracking-[0.16em] text-white/80 backdrop-blur-sm">
                  Still preview · first image · final render includes all segments
                </span>
              </>
            ) : videoFailed && video ? (
              <div className="flex h-full w-full flex-col items-center justify-center gap-3 bg-night px-6 text-center text-paper">
                <span className="flex size-11 items-center justify-center rounded-full bg-white/10 text-accent">
                  <TriangleAlert className="size-5" />
                </span>
                <div>
                  <p className="text-[15px] font-medium">This clip could not be played here</p>
                  <p className="mt-1.5 max-w-[260px] text-[12.5px] leading-relaxed text-paper/65">
                    {videoError ??
                      "This browser could not decode that clip. Try an MP4 (H.264) or WebM file."}
                  </p>
                </div>
                <Button variant="light" size="sm" onClick={onClearVideo}>
                  Remove clip
                </Button>
              </div>
            ) : (
              <StyleStudy
                styleId={project.styleId}
                palette={project.palette}
                typography={project.typography}
                word={studyPhrase.word}
                lead={studyPhrase.lead}
                index={overlayCycle.index}
                total={STUDY_PHRASES.length}
                playing={studyPlaying}
                chrome
                label="Style study"
                className="absolute inset-0"
              />
            )}

            {/* Composition guides — layout aid only */}
            {showGuides && !resultActive ? (
              <div className="pointer-events-none absolute inset-0 z-40" aria-hidden="true">
                <div className="absolute inset-[5%] rounded-[4px] border border-dashed border-white/60">
                  <span className="absolute left-1/3 top-0 h-full w-px bg-white/30" />
                  <span className="absolute left-2/3 top-0 h-full w-px bg-white/30" />
                  <span className="absolute left-0 top-1/3 h-px w-full bg-white/30" />
                  <span className="absolute left-0 top-2/3 h-px w-full bg-white/30" />
                </div>
                <span className="absolute bottom-[6.5%] left-1/2 -translate-x-1/2 rounded bg-black/65 px-1.5 py-0.5 font-mono text-[8.5px] uppercase tracking-[0.16em] text-white/85">
                  Safe area 5% · 3×3 grid
                </span>
              </div>
            ) : null}
          </div>
        ) : null}
      </div>

      {resultActive && result ? (
        <div className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-[14px] border border-line bg-white/70 px-3 py-2.5">
          <div className="min-w-0">
            <p className="truncate text-[12.5px] font-semibold text-ink">
              {result.projectName}
              <span className="ml-2 font-normal text-muted">· {result.styleName}</span>
            </p>
            <p className="mt-0.5 font-mono text-[10px] uppercase tracking-[0.1em] text-faint">
              {formatDuration(result.durationMs / 1000)} · {result.width}×{result.height} ·{" "}
              {result.fps} fps · {formatBytes(result.sizeBytes)} · local MP4
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <button
              type="button"
              onClick={onShowPreview}
              className="inline-flex h-8 items-center gap-1.5 rounded-[9px] border border-line-strong bg-white px-2.5 text-[11.5px] font-medium text-ink-soft transition-colors hover:border-ink/30 hover:text-ink"
            >
              <Play className="size-3.5" />
              Live preview
            </button>
            <a
              href={result.url}
              download={result.fileName}
              className="inline-flex h-8 items-center gap-1.5 rounded-[9px] bg-ink px-3 text-[11.5px] font-medium text-paper transition-colors hover:bg-ink-soft"
            >
              <Download className="size-3.5" />
              Download MP4
            </a>
          </div>
        </div>
      ) : hasUsableImage ? (
        <div className="mt-3 rounded-[16px] border border-line bg-white/75 px-3 py-2.5 text-center">
          <p className="font-mono text-[10px] uppercase tracking-[0.14em] text-muted">
            Still image preview · {styleName}
          </p>
          <p className="mt-1 text-[11.5px] leading-snug text-muted">
            This canvas shows the first still image. Generate renders the full timeline, motion,
            titles, captions, graphics and audio locally.
          </p>
        </div>
      ) : (
        <TransportBar
          mode={mode}
          isPlaying={mode === "video" ? isVideoPlaying : studyPlaying}
          currentTime={mode === "video" ? currentTime : 0}
          duration={mode === "video" ? duration : 0}
          muted={muted}
          phrases={mode === "video" ? clipPhrases : undefined}
          phraseSource={mode === "video" ? phraseSource : null}
          onToggle={mode === "video" ? toggleVideo : onToggleStudy}
          onSeek={seek}
          onToggleMuted={toggleMuted}
        />
      )}

      <p className="mt-2.5 px-1 text-center text-[11.5px] leading-snug text-muted">
        <span className="mr-1.5 inline-block size-1.5 rounded-full bg-faint align-middle" aria-hidden="true" />
        {resultActive
          ? "This is the finished MP4 rendered locally by FFmpeg. Download it or open it from your shelf below."
          : compositionSummary && compositionSummary.segments > 0
            ? compositionSummary.missingFiles > 0
              ? "Re-attach the missing local files in Source before rendering. The timeline preview is approximate; Generate composes all segments on this machine."
              : `Timeline preview is approximate and shows the first visual only. Generate composes all ${compositionSummary.segments} segment${compositionSummary.segments === 1 ? "" : "s"}, transitions, titles, graphics and audio layers into a local MP4.`
            : mode === "video"
              ? "Browser preview is approximate. Generate renders the exact style, grade, captions and sound to a local MP4."
              : "A designed style study, not rendered footage. Import a clip to preview it here, then Generate."}
      </p>
    </section>
  );
}

"use client";

import { useState } from "react";
import { Blend, Grid3x3, LoaderCircle, TriangleAlert } from "lucide-react";
import { AnimatePresence, motion } from "framer-motion";
import { cn } from "@/lib/utils";
import { Badge } from "@/components/ui/primitives";
import { Button } from "@/components/ui/Button";
import { findPhraseAt } from "@/features/rendering/timeline";
import type { TimelinePhrase } from "@/features/rendering/contracts";
import { PHRASE_DURATION_MS, STUDY_PHRASES, getAspectOption } from "../constants";
import type { ResolvedPhraseSource } from "../phrases";
import type { StudioProject } from "../types";
import type { LocalVideo } from "../hooks/useLocalVideo";
import type { usePlayback } from "../hooks/usePlayback";
import { useFitDimensions } from "../hooks/useFitDimensions";
import { useStudyCycle } from "../preview/useStudyCycle";
import { BillboardStudy } from "../preview/BillboardStudy";
import { BillboardComposition } from "../preview/BillboardComposition";
import { TransportBar } from "./TransportBar";

interface PreviewStageProps {
  project: StudioProject;
  video: LocalVideo | null;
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
  video,
  videoError,
  videoFailed,
  videoLoading,
  studyPlaying,
  overlayEnabled,
  playback,
  phrases,
  phraseSource,
  onClearVideo,
  onToggleStudy,
  onToggleOverlay,
  onLoadedMetadata,
  onVideoError,
}: PreviewStageProps) {
  const aspect = getAspectOption(project.output.aspect);
  const { containerRef, size } = useFitDimensions(aspect.ratio);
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
  const mode: "study" | "video" = hasUsableVideo ? "video" : "study";

  // Phrases come pre-resolved from the Studio: generated transcript phrases keep
  // real speech timing; manual sheets stay evenly spread. Without any phrases
  // (or without a clip) the built-in study loop drives the style preview.
  const clipPhrases = hasUsableVideo && duration > 0 ? phrases : [];
  const activeClipPhrase =
    clipPhrases.length > 0 ? findPhraseAt(clipPhrases, currentTime * 1000) : null;

  // The concept overlay shares the playback clock so type moves with the clip.
  const overlayCycle = useStudyCycle(
    STUDY_PHRASES.length,
    PHRASE_DURATION_MS,
    hasUsableVideo && isVideoPlaying && clipPhrases.length === 0,
  );
  const studyPhrase = STUDY_PHRASES[overlayCycle.index];
  const overlayPhrase =
    clipPhrases.length > 0 ? activeClipPhrase : studyPhrase;
  const overlayWord = overlayPhrase?.word ?? "";
  const overlayLead = overlayPhrase?.lead ?? "";
  const overlayLabel =
    clipPhrases.length > 0
      ? phraseSource === "generated"
        ? "Generated phrases overlay · preview only"
        : "Manual phrases overlay · preview only"
      : "Style study overlay · preview only";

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
      {/* Stage header: honest state labels + preview-only toggles */}
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2 px-0.5">
        <div className="flex flex-wrap items-center gap-1.5">
          {videoFailed && video ? (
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
                  Concept overlay — not rendered
                </Badge>
              ) : null}
            </>
          ) : (
            <Badge tone="accent" dot>
              Billboard style study · no clip loaded
            </Badge>
          )}
        </div>

        <div className="flex items-center gap-1.5">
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
          {hasUsableVideo ? (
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
            {hasUsableVideo && video ? (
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
                      <BillboardComposition
                        variant="overlay"
                        word={overlayWord}
                        lead={overlayLead}
                        palette={project.palette}
                        typography={project.typography}
                        animateWord={isVideoPlaying}
                        label="Concept overlay"
                      />
                    </motion.div>
                  ) : null}
                </AnimatePresence>

                {overlayEnabled && overlayPhrase ? (
                  <span className="pointer-events-none absolute bottom-2.5 left-1/2 z-30 -translate-x-1/2 whitespace-nowrap rounded-full bg-black/60 px-2.5 py-1 font-mono text-[9px] uppercase tracking-[0.18em] text-white/80 backdrop-blur-sm">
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
              <BillboardStudy
                palette={project.palette}
                typography={project.typography}
                playing={studyPlaying}
                chrome
                label="Style study"
                className="absolute inset-0"
              />
            )}

            {/* Composition guides — layout aid only */}
            {showGuides ? (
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

      <p className="mt-2.5 px-1 text-center text-[11.5px] leading-snug text-muted">
        <span className="mr-1.5 inline-block size-1.5 rounded-full bg-faint align-middle" aria-hidden="true" />
        {mode === "video"
          ? "Previewing your local file. Nothing is uploaded; the rendering engine is not connected yet."
          : "A designed style study, not rendered footage. Import a clip to preview it here."}
      </p>
    </section>
  );
}

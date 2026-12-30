"use client";

import { Pause, Play, Volume2, VolumeX } from "lucide-react";
import { cn, formatTimecode } from "@/lib/utils";
import { findPhraseAt } from "@/features/rendering/timeline";
import type { TimelinePhrase } from "@/features/rendering/contracts";
import type { ResolvedPhraseSource } from "../phrases";
import { PHRASE_DURATION_MS, STUDY_PHRASES } from "../constants";

interface TransportBarProps {
  mode: "study" | "video";
  isPlaying: boolean;
  currentTime: number;
  duration: number;
  muted: boolean;
  /** Resolved phrases for the loaded clip; omitted in study mode. */
  phrases?: readonly TimelinePhrase[];
  phraseSource?: ResolvedPhraseSource | null;
  onToggle: () => void;
  onSeek: (time: number) => void;
  onToggleMuted: () => void;
}

export function TransportBar({
  mode,
  isPlaying,
  currentTime,
  duration,
  muted,
  phrases,
  phraseSource = null,
  onToggle,
  onSeek,
  onToggleMuted,
}: TransportBarProps) {
  const isVideo = mode === "video";
  const safeDuration = isVideo && duration > 0 ? duration : 1;
  const plannedPhrases = isVideo && duration > 0 && phrases ? phrases : [];
  const activePhrase =
    plannedPhrases.length > 0 ? findPhraseAt(plannedPhrases, currentTime * 1000) : null;

  return (
    <div className="mt-3 rounded-[16px] border border-line bg-white/75 px-3 py-2.5">
      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={onToggle}
          aria-label={isPlaying ? "Pause preview" : "Play preview"}
          className="inline-flex size-10 shrink-0 items-center justify-center rounded-full bg-ink text-paper transition-colors hover:bg-ink-soft"
        >
          {isPlaying ? (
            <Pause className="size-4" fill="currentColor" />
          ) : (
            <Play className="ml-0.5 size-4" fill="currentColor" />
          )}
        </button>

        {isVideo ? (
          <>
            <span className="hidden w-[58px] shrink-0 font-mono text-[11.5px] tabular-nums text-ink-soft sm:inline">
              {formatTimecode(currentTime)}
            </span>
            <input
              type="range"
              className="zetta-range min-w-0 flex-1"
              min={0}
              max={safeDuration}
              step={0.01}
              value={Math.min(currentTime, safeDuration)}
              onChange={(event) => onSeek(Number(event.target.value))}
              aria-label="Seek source clip"
              aria-valuetext={`${formatTimecode(currentTime)} of ${formatTimecode(duration)}`}
            />
            <span className="shrink-0 font-mono text-[11.5px] tabular-nums text-muted">
              {formatTimecode(duration)}
            </span>
            <button
              type="button"
              onClick={onToggleMuted}
              aria-label={muted ? "Unmute source clip" : "Mute source clip"}
              aria-pressed={muted}
              className="inline-flex size-8 shrink-0 items-center justify-center rounded-full text-muted transition-colors hover:bg-ink/5 hover:text-ink"
            >
              {muted ? <VolumeX className="size-4" /> : <Volume2 className="size-4" />}
            </button>
          </>
        ) : (
          <>
            <div className="flex min-w-0 flex-1 gap-1" aria-hidden="true">
              {STUDY_PHRASES.map((phrase) => (
                <span key={phrase.word} className="h-1 flex-1 rounded-full bg-line-strong" />
              ))}
            </div>
            <span
              className={cn(
                "shrink-0 font-mono text-[10.5px] uppercase tracking-[0.14em] text-muted",
              )}
            >
              Study loop · {PHRASE_DURATION_MS / 1000}s
            </span>
          </>
        )}
      </div>

      {plannedPhrases.length > 0 ? (
        <div className="mt-2.5 border-t border-line pt-2">
          <div className="mb-1.5 flex items-center justify-between gap-2">
            <span className="font-mono text-[9px] uppercase tracking-[0.14em] text-faint">
              {phraseSource === "generated"
                ? "Generated phrases · speech-timed"
                : "Manual phrases · evenly timed"}
            </span>
            <span className="font-mono text-[9px] tabular-nums text-faint">
              {plannedPhrases.length} phrases
            </span>
          </div>
          <div
            role="group"
            aria-label={
              phraseSource === "generated"
                ? "Generated phrase timeline"
                : "Manual phrase timeline"
            }
            className="flex gap-1"
          >
            {plannedPhrases.map((phrase, index) => {
              const active = activePhrase?.id === phrase.id;
              return (
                <button
                  key={phrase.id}
                  type="button"
                  onClick={() => onSeek(phrase.startMs / 1000)}
                  aria-label={`Jump to phrase ${index + 1}: ${phrase.word}`}
                  aria-current={active ? "true" : undefined}
                  title={phrase.caption}
                  style={{ flexGrow: Math.max(phrase.endMs - phrase.startMs, 1) }}
                  className={cn(
                    "h-6 min-w-0 basis-0 overflow-hidden rounded-[7px] px-1.5 text-center font-mono text-[9px] font-medium uppercase tracking-[0.08em] transition-colors",
                    active
                      ? "bg-ink text-paper"
                      : "bg-paper-deep text-muted hover:bg-line hover:text-ink",
                  )}
                >
                  <span className="block truncate">{phrase.word}</span>
                </button>
              );
            })}
          </div>
        </div>
      ) : null}
    </div>
  );
}

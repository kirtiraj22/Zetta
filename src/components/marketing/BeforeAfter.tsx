"use client";

import { useState } from "react";
import { Pause, Play } from "lucide-react";
import { cn } from "@/lib/utils";
import { DEFAULT_PROJECT, PHRASE_DURATION_MS, STUDY_PHRASES } from "@/features/studio/constants";
import { BillboardComposition } from "@/features/studio/preview/BillboardComposition";
import { SpeakerSilhouette } from "@/features/studio/preview/SpeakerSilhouette";
import { useStudyCycle } from "@/features/studio/preview/useStudyCycle";

/** Plain talking-head illustration used as the "before" frame. */
function RawClipFrame() {
  return (
    <div
      className="relative aspect-[9/16] w-full overflow-hidden rounded-[20px] bg-[#2a2522] shadow-[0_24px_50px_-30px_rgba(12,12,13,0.5)] ring-1 ring-black/10"
      role="img"
      aria-label="Illustration of an unedited talking-head clip: a speaker in a plain studio with no titles, captions or graphics."
    >
      <div
        className="absolute inset-0"
        style={{
          background: "radial-gradient(110% 70% at 50% 24%, #93867a 0%, #524840 52%, #211d1a 100%)",
        }}
      />
      <div className="absolute -left-[12%] top-[2%] h-[64%] w-[34%] rotate-[22deg] bg-white/10 blur-2xl" />
      <div
        className="absolute inset-0 z-10"
        style={{ background: "linear-gradient(180deg, transparent 58%, rgba(10,8,7,0.78))" }}
      />
      <SpeakerSilhouette accent="#e6c8a6" />
      <span className="absolute left-4 top-4 z-30 rounded-full bg-black/45 px-2.5 py-1 font-mono text-[9px] uppercase tracking-[0.16em] text-white/85">
        Raw clip
      </span>
      <span className="absolute bottom-4 left-4 z-30 font-mono text-[9px] uppercase tracking-[0.16em] text-white/55">
        No type · no captions
      </span>
    </div>
  );
}

/**
 * Side-by-side, synchronised before/after study. Both frames are designed
 * illustrations — no footage is implied and no rendering is simulated.
 */
export function BeforeAfter() {
  const [playing, setPlaying] = useState(true);
  const { index, reduced } = useStudyCycle(STUDY_PHRASES.length, PHRASE_DURATION_MS, playing);
  const phrase = STUDY_PHRASES[index];
  const isPlaying = playing && !reduced;

  return (
    <div>
      <div className="grid grid-cols-2 gap-3 sm:gap-6">
        {/* Before */}
        <figure className="mx-auto w-full max-w-[252px]">
          <figcaption className="mb-3 flex items-center justify-center gap-2">
            <span className="rounded-full border border-line bg-white/70 px-2.5 py-1 font-mono text-[9.5px] font-medium uppercase tracking-[0.16em] text-muted">
              Before
            </span>
            <span className="text-[12px] text-muted">Raw source</span>
          </figcaption>
          <RawClipFrame />
          <p className="mt-3 text-center font-mono text-[10px] uppercase tracking-[0.14em] text-faint">
            Plain talking head · 0:12
          </p>
        </figure>

        {/* After */}
        <figure className="mx-auto w-full max-w-[252px]">
          <figcaption className="mb-3 flex items-center justify-center gap-2">
            <span className="rounded-full bg-ink px-2.5 py-1 font-mono text-[9.5px] font-medium uppercase tracking-[0.16em] text-paper">
              After
            </span>
            <span className="text-[12px] text-ink-soft">Billboard</span>
          </figcaption>
          <div className="relative aspect-[9/16] w-full overflow-hidden rounded-[20px] shadow-[0_28px_60px_-30px_rgba(255,74,31,0.55)] ring-2 ring-accent/80 ring-offset-2 ring-offset-[#ebe6dc]">
            <BillboardComposition
              word={phrase.word}
              lead={phrase.lead}
              palette={DEFAULT_PROJECT.palette}
              typography={DEFAULT_PROJECT.typography}
              chrome={false}
              index={index}
              total={STUDY_PHRASES.length}
              animateWord={isPlaying}
              label="Billboard edit"
              className="absolute inset-0"
            />
          </div>
          <p className="mt-3 text-center font-mono text-[10px] uppercase tracking-[0.14em] text-faint">
            Billboard edit · 0:12
          </p>
        </figure>
      </div>

      {/* Shared transport */}
      <div className="mt-6 flex flex-wrap items-center justify-center gap-x-4 gap-y-3">
        <button
          type="button"
          onClick={() => setPlaying((current) => !current)}
          aria-label={isPlaying ? "Pause both frames" : "Play both frames"}
          className="inline-flex h-10 items-center gap-2 rounded-full bg-ink pl-3.5 pr-4 text-[12.5px] font-medium text-paper transition-colors hover:bg-ink-soft"
        >
          {isPlaying ? (
            <Pause className="size-3.5" fill="currentColor" />
          ) : (
            <Play className="ml-0.5 size-3.5" fill="currentColor" />
          )}
          {isPlaying ? "Pause" : "Play both"}
        </button>

        <div className="flex items-center gap-1.5" aria-hidden="true">
          {STUDY_PHRASES.map((item, step) => (
            <span
              key={item.word}
              className={cn(
                "h-1.5 rounded-full transition-[width,background-color] duration-300",
                step === index ? "w-6 bg-accent" : "w-1.5 bg-line-strong",
              )}
            />
          ))}
        </div>

        <span className="font-mono text-[10px] uppercase tracking-[0.14em] text-muted">
          Phrase {String(index + 1).padStart(2, "0")} / {String(STUDY_PHRASES.length).padStart(2, "0")}
        </span>
      </div>

      <p className="mt-4 text-center text-[11.5px] leading-relaxed text-muted">
        Designed studies with synced phrases. Real footage demos drop in when the local engine
        renders.
      </p>
    </div>
  );
}

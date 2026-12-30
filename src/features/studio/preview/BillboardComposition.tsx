"use client";

import { useEffect } from "react";
import {
  AnimatePresence,
  motion,
  useAnimationControls,
  useReducedMotion,
} from "framer-motion";
import { clamp, cn } from "@/lib/utils";
import { getFontOption } from "../constants";
import type { PaletteSettings, TypographySettings } from "../types";
import { hexToRgba, isLightHex, mixHex, shadeHex } from "./color";
import { SpeakerSilhouette } from "./SpeakerSilhouette";

const EASE_OUT: [number, number, number, number] = [0.16, 1, 0.3, 1];

export interface BillboardCompositionProps {
  word: string;
  lead: string;
  palette: PaletteSettings;
  typography: TypographySettings;
  /**
   * `scene` renders the full studio backdrop with the word behind a speaker.
   * `overlay` renders only the type, for a non-destructive look over footage.
   */
  variant?: "scene" | "overlay";
  chrome?: boolean;
  index?: number;
  total?: number;
  animateWord?: boolean;
  className?: string;
  label?: string;
}

function useWordStyle(word: string, typography: TypographySettings) {
  const font = getFontOption(typography.fontId);
  const displayWord = typography.uppercase ? word.toUpperCase() : word;
  const longest = displayWord
    .trim()
    .split(/\s+/)
    .reduce((longestWord, part) => (part.length > longestWord.length ? part : longestWord), "");
  const fitted = clamp(90 / (Math.max(longest.length, 1) * font.advance), 3, 54);
  const sizeCqw = fitted * typography.scale;
  // Tall words are capped by frame height so landscape and square frames keep
  // the word behind the speaker instead of pushing it off the canvas.
  const heightCappedSize = sizeCqw * 1.05;

  const style = {
    fontFamily: font.stack,
    fontSize: `min(${sizeCqw.toFixed(2)}cqw, ${heightCappedSize.toFixed(2)}cqh)`,
    fontStyle: typography.fontId === "serif" ? "italic" : "normal",
    lineHeight: 0.86,
    letterSpacing: typography.fontId === "serif" ? "-0.025em" : "-0.012em",
  } as const;

  return { displayWord, font, style };
}

export function BillboardComposition({
  word,
  lead,
  palette,
  typography,
  variant = "scene",
  chrome = true,
  index = 0,
  total = 4,
  animateWord = true,
  className,
  label = "Style study",
}: BillboardCompositionProps) {
  const prefersReducedMotion = useReducedMotion();
  const shouldAnimate = animateWord && !prefersReducedMotion;
  const { displayWord, style } = useWordStyle(word, typography);
  const camera = useAnimationControls();

  useEffect(() => {
    if (!shouldAnimate || variant !== "scene") {
      camera.set({ scale: 1, x: 0 });
      return;
    }
    void camera.start({
      scale: [1, 1.055],
      x: [0, -1.2, 0.6],
      transition: { duration: 2.9, ease: "easeInOut" },
    });
  }, [camera, shouldAnimate, variant, word]);

  // `satisfies` keeps the targets typed while letting Framer Motion accept
  // numeric easing tuples.
  const wordMotion = {
    initial: shouldAnimate ? { opacity: 0, y: "14%", scale: 1.06, filter: "blur(0.06em)" } : false,
    animate: { opacity: 1, y: "0%", scale: 1, filter: "blur(0em)" },
    exit: shouldAnimate
      ? { opacity: 0, y: "-10%", scale: 0.97, filter: "blur(0.04em)" }
      : { opacity: 0 },
    transition: { duration: shouldAnimate ? 0.55 : 0, ease: EASE_OUT },
  };

  const leadMotion = {
    initial: shouldAnimate ? { opacity: 0, y: "40%" } : false,
    animate: { opacity: 1, y: "0%" },
    exit: shouldAnimate ? { opacity: 0, y: "-30%" } : { opacity: 0 },
    transition: { duration: shouldAnimate ? 0.4 : 0, delay: shouldAnimate ? 0.12 : 0, ease: EASE_OUT },
  };

  /* ---------------------------------------------------------------- */
  /*  Overlay variant: type only, sits on top of a source video        */
  /* ---------------------------------------------------------------- */

  if (variant === "overlay") {
    return (
      <div
        className={cn("pointer-events-none absolute inset-0 overflow-hidden", className)}
        style={{ containerType: "size" }}
        aria-hidden="true"
      >
        <AnimatePresence mode="wait" initial={shouldAnimate}>
          <motion.div
            key={`${displayWord}-${lead}`}
            className="absolute inset-x-0 top-[36%] z-10 flex -translate-y-1/2 justify-center px-[3cqw]"
            {...wordMotion}
          >
            <span
              className="relative inline-block max-w-full whitespace-nowrap text-center"
              style={{ ...style, color: palette.foreground, textShadow: "0 0.8cqw 2.6cqw rgba(0,0,0,0.6)" }}
            >
              {displayWord}
            </span>
          </motion.div>
        </AnimatePresence>

        <AnimatePresence mode="wait" initial={shouldAnimate}>
          <motion.div
            key={`${displayWord}-${lead}-lead`}
            className="absolute bottom-[9%] left-1/2 z-20 max-w-[88cqw] -translate-x-1/2"
            {...leadMotion}
          >
            <div
              className="flex max-w-full items-center gap-[2.2cqw] rounded-full px-[4.2cqw] py-[1.9cqw] shadow-[0_1.2cqw_3cqw_rgba(0,0,0,0.35)]"
              style={{ backgroundColor: palette.foreground, color: palette.background }}
            >
              <span
                className="h-[2.2cqw] w-[2.2cqw] shrink-0 rounded-full"
                style={{ backgroundColor: palette.accent }}
              />
              <span className="min-w-0 max-w-[66cqw] truncate font-mono text-[3.1cqw] font-medium uppercase tracking-[0.22em]">
                {lead}
              </span>
            </div>
          </motion.div>
        </AnimatePresence>
      </div>
    );
  }

  /* ---------------------------------------------------------------- */
  /*  Scene variant: full Billboard style study                       */
  /* ---------------------------------------------------------------- */

  const light = isLightHex(palette.background);
  const deep = shadeHex(palette.background, light ? -0.18 : -0.38);
  const lifted = mixHex(palette.background, palette.accent, light ? 0.1 : 0.16);
  const backdrop = `radial-gradient(120% 78% at 50% 18%, ${lifted} 0%, ${palette.background} 50%, ${deep} 100%)`;
  const ghostStroke = typography.fontId === "serif" ? "0.22cqw" : "0.38cqw";

  return (
    <div
      className={cn(
        "grain relative isolate h-full w-full overflow-hidden select-none",
        className,
      )}
      style={{ containerType: "size", backgroundColor: palette.background }}
      role="img"
      aria-label={`${label}: the word ${word} set in oversized type behind a speaker, with the caption ${lead}.`}
    >
      {/* Backdrop */}
      <div className="absolute inset-0" style={{ background: backdrop }} aria-hidden="true" />
      <div
        className="absolute left-1/2 top-[26%] aspect-square w-[86%] -translate-x-1/2 -translate-y-1/2 rounded-full"
        style={{
          background: `radial-gradient(circle, ${hexToRgba(palette.accent, light ? 0.24 : 0.3)} 0%, transparent 62%)`,
        }}
        aria-hidden="true"
      />
      {/* Slanted studio light shaft */}
      <div
        className="pointer-events-none absolute -left-[18%] -top-[14%] h-[92%] w-[34%] rotate-[24deg] blur-2xl"
        style={{
          background: `linear-gradient(180deg, ${hexToRgba(palette.foreground, light ? 0.2 : 0.22)} 0%, transparent 78%)`,
        }}
        aria-hidden="true"
      />
      <div
        className="pointer-events-none absolute right-[12%] top-0 h-[64%] w-[7%] blur-lg"
        style={{
          background: `linear-gradient(180deg, ${hexToRgba(palette.accent, 0.28)} 0%, transparent 85%)`,
        }}
        aria-hidden="true"
      />

      {/* Camera layer: backdrop subject, word, foreground subject */}
      <motion.div className="absolute inset-0" animate={camera} style={{ transformOrigin: "50% 44%" }}>
        {/* Oversized word — behind the speaker */}
        <div className="absolute inset-x-0 top-[42%] z-10 -translate-y-1/2 px-[3cqw]" aria-hidden="true">
          <AnimatePresence mode="wait" initial={shouldAnimate}>
            <motion.div key={`${displayWord}-${lead}`} className="flex justify-center" {...wordMotion}>
              <span className="relative inline-block whitespace-nowrap text-center" style={style}>
                <span
                  className="absolute inset-0 translate-x-[0.85cqw] translate-y-[0.85cqw]"
                  style={{
                    color: "transparent",
                    WebkitTextStroke: `${ghostStroke} ${palette.accent}`,
                    opacity: light ? 0.9 : 0.8,
                  }}
                >
                  {displayWord}
                </span>
                <span className="relative" style={{ color: palette.foreground }}>
                  {displayWord}
                </span>
              </span>
            </motion.div>
          </AnimatePresence>
        </div>

        {/* Foreground speaker silhouette — keeps 9:16 proportions in any frame */}
        <motion.div
          className="pointer-events-none absolute inset-x-0 bottom-0 z-20 flex h-full justify-center"
          initial={shouldAnimate ? { y: "1.5%", opacity: 0.001 } : false}
          animate={{ y: "0%", opacity: 1 }}
          transition={{ duration: 0.7, ease: EASE_OUT }}
        >
          <div className="relative h-full" style={{ width: "min(100%, 56.25cqh)" }}>
            <SpeakerSilhouette accent={palette.accent} />
          </div>
        </motion.div>

        {/* Lead caption */}
        <div className="absolute inset-x-0 bottom-[8.5%] z-30 flex justify-center px-[6cqw]" aria-hidden="true">
          <AnimatePresence mode="wait" initial={shouldAnimate}>
            <motion.div key={`${displayWord}-${lead}-lead`} className="max-w-full" {...leadMotion}>
              <div
                className="flex max-w-full items-center gap-[2.2cqw] rounded-full px-[4.2cqw] py-[1.9cqw] shadow-[0_1cqw_2.6cqw_rgba(0,0,0,0.35)]"
                style={{ backgroundColor: palette.foreground, color: palette.background }}
              >
                <span
                  className="h-[2.2cqw] w-[2.2cqw] shrink-0 rounded-full"
                  style={{ backgroundColor: palette.accent }}
                />
                <span className="min-w-0 max-w-[66cqw] truncate font-mono text-[3.1cqw] font-medium uppercase tracking-[0.22em]">
                  {lead}
                </span>
              </div>
            </motion.div>
          </AnimatePresence>
        </div>
      </motion.div>

      {/* Bottom vignette for chrome legibility */}
      <div
        className="pointer-events-none absolute inset-x-0 bottom-0 z-30 h-[18%]"
        style={{ background: `linear-gradient(180deg, transparent, ${hexToRgba(deep, 0.55)})` }}
        aria-hidden="true"
      />

      {/* Frame chrome */}
      {chrome ? (
        <div
          className="absolute inset-x-0 top-0 z-40 flex items-center justify-between px-[5cqw] pt-[4.6cqw] font-mono text-[2.6cqw] font-medium uppercase tracking-[0.2em]"
          style={{ color: palette.foreground }}
          aria-hidden="true"
        >
          <span className="flex items-center gap-[1.6cqw]">
            <span className="h-[1.8cqw] w-[1.8cqw]" style={{ backgroundColor: palette.accent }} />
            Zetta
          </span>
          <span className="opacity-75">
            {label} · {String(index + 1).padStart(2, "0")}/{String(total).padStart(2, "0")}
          </span>
        </div>
      ) : null}

      {/* Corner registration marks */}
      <div className="pointer-events-none absolute inset-[3.6cqw] z-30" aria-hidden="true">
        {(
          [
            ["left-0 top-0", "border-l border-t"],
            ["right-0 top-0", "border-r border-t"],
            ["bottom-0 left-0", "border-b border-l"],
            ["bottom-0 right-0", "border-b border-r"],
          ] as const
        ).map(([position, border]) => (
          <span
            key={position}
            className={cn("absolute h-[3.4cqw] w-[3.4cqw]", position, border)}
            style={{ borderColor: hexToRgba(palette.foreground, 0.35) }}
          />
        ))}
      </div>
    </div>
  );
}

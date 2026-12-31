"use client";

import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { clamp, cn } from "@/lib/utils";
import { getFontOption } from "../constants";
import type { PaletteSettings, StyleId, TypographySettings } from "../types";
import { hexToRgba, isLightHex, mixHex, shadeHex } from "./color";
import { BillboardComposition } from "./BillboardComposition";

const EASE_OUT: [number, number, number, number] = [0.16, 1, 0.3, 1];

export interface StyleCompositionProps {
  styleId: StyleId;
  word: string;
  lead: string;
  caption?: string;
  palette: PaletteSettings;
  typography: TypographySettings;
  variant?: "scene" | "overlay";
  chrome?: boolean;
  index?: number;
  total?: number;
  animateWord?: boolean;
  className?: string;
  label?: string;
}

function displayText(text: string, typography: TypographySettings): string {
  return typography.uppercase ? text.toUpperCase() : text;
}

function splitWords(text: string): string[] {
  return text
    .replace(/\s+/g, " ")
    .trim()
    .split(" ")
    .filter(Boolean)
    .slice(0, 6);
}

function useDisplaySize(word: string, typography: TypographySettings, maxCqw = 90) {
  const font = getFontOption(typography.fontId);
  const display = displayText(word, typography);
  const longest = display
    .trim()
    .split(/\s+/)
    .reduce((max, part) => (part.length > max.length ? part : max), "");
  const fitted = clamp(maxCqw / (Math.max(longest.length, 1) * font.advance), 4.5, 64);
  return {
    display,
    font,
    style: {
      fontFamily: font.stack,
      fontSize: `${(fitted * typography.scale).toFixed(2)}cqw`,
      fontStyle: typography.fontId === "serif" ? "italic" : "normal",
      lineHeight: 0.86,
      letterSpacing: typography.fontId === "serif" ? "-0.025em" : "-0.015em",
    } as const,
  };
}

function BackdropTint({
  palette,
  variant,
  strength = 0.5,
}: {
  palette: PaletteSettings;
  variant: "scene" | "overlay";
  strength?: number;
}) {
  if (variant === "overlay") {
    return (
      <div
        className="absolute inset-0"
        style={{
          background: `linear-gradient(180deg, ${hexToRgba(palette.background, strength * 0.65)} 0%, transparent 30%, transparent 62%, ${hexToRgba(palette.background, strength * 0.9)} 100%)`,
        }}
        aria-hidden="true"
      />
    );
  }
  const light = isLightHex(palette.background);
  const lifted = mixHex(palette.background, palette.accent, light ? 0.08 : 0.14);
  return (
    <div
      className="absolute inset-0"
      style={{
        background: `radial-gradient(115% 80% at 50% 20%, ${lifted} 0%, ${palette.background} 52%, ${shadeHex(palette.background, light ? -0.12 : -0.34)} 100%)`,
      }}
      aria-hidden="true"
    />
  );
}

/* ------------------------------------------------------------------ */
/*  Eclipse — cobalt slam type, word pops, marquee                     */
/* ------------------------------------------------------------------ */

function EclipseComposition({
  word,
  lead,
  caption,
  palette,
  typography,
  variant,
  index,
  total,
  animateWord,
  className,
}: StyleCompositionProps & { caption: string }) {
  const reduced = useReducedMotion();
  const animate = animateWord && !reduced;
  const { display, style } = useDisplaySize(word, typography, 86);
  const words = splitWords(caption || `${lead} ${word}`);
  const marquee = "ZETTA / ECLIPSE / ONE WORD AT A TIME / ";
  const light = isLightHex(palette.background);

  return (
    <div
      className={cn(
        "relative h-full w-full select-none overflow-hidden",
        variant === "scene" ? "grain" : "pointer-events-none absolute inset-0",
        className,
      )}
      style={{ containerType: "size" }}
      aria-hidden="true"
    >
      {variant === "scene" ? (
        <>
          <div
            className="absolute inset-0"
            style={{
              background: `linear-gradient(155deg, ${mixHex(palette.background, palette.accent, 0.24)} 0%, ${palette.background} 48%, ${shadeHex(palette.background, 0.28)} 100%)`,
            }}
          />
          <div
            className="absolute -right-[22%] top-[8%] h-[52%] w-[72%] rotate-[24deg] opacity-70"
            style={{
              background: `linear-gradient(90deg, transparent, ${hexToRgba(palette.accent, 0.22)}, transparent)`,
            }}
          />
          <div
            className="absolute inset-x-0 top-[16%] h-px"
            style={{ backgroundColor: hexToRgba(palette.accent, 0.45) }}
          />
          <div
            className="absolute inset-x-0 top-[58%] h-px"
            style={{ backgroundColor: hexToRgba(palette.foreground, 0.16) }}
          />
        </>
      ) : (
        <BackdropTint palette={palette} variant="overlay" strength={0.55} />
      )}

      <div
        className="absolute inset-x-0 top-0 z-20 flex h-[4.4cqw] items-center overflow-hidden border-b font-mono text-[1.85cqw] font-medium uppercase tracking-[0.22em]"
        style={{
          backgroundColor: hexToRgba(palette.background, variant === "scene" ? 0.75 : 0.55),
          borderColor: hexToRgba(palette.accent, 0.35),
          color: palette.accent,
        }}
      >
        <motion.span
          className="whitespace-nowrap pl-[2cqw]"
          animate={animate ? { x: ["0%", "-50%"] } : undefined}
          transition={animate ? { duration: 12, repeat: Infinity, ease: "linear" } : undefined}
        >
          {marquee.repeat(4)}
        </motion.span>
      </div>

      <div className="absolute inset-x-0 top-[18%] z-10 flex justify-center px-[4cqw]">
        <AnimatePresence mode="wait" initial={animate}>
          <motion.div
            key={`${display}-${lead}`}
            initial={animate ? { opacity: 0, scale: 1.18, y: "-4%" } : false}
            animate={{ opacity: 1, scale: 1, y: "0%" }}
            exit={animate ? { opacity: 0, scale: 0.96, y: "3%" } : { opacity: 0 }}
            transition={{ duration: animate ? 0.42 : 0, ease: EASE_OUT }}
            className="relative max-w-full text-center"
          >
            <span
              className="absolute left-[1.1cqw] top-[1.1cqw] block whitespace-nowrap"
              style={{ ...style, color: "transparent", WebkitTextStroke: `0.3cqw ${palette.accent}` }}
            >
              {display}
            </span>
            <span
              className="relative block whitespace-nowrap"
              style={{
                ...style,
                color: palette.foreground,
                textShadow: `0 0.4cqw 2.4cqw ${hexToRgba(palette.background, 0.65)}`,
              }}
            >
              {display}
            </span>
          </motion.div>
        </AnimatePresence>
      </div>

      <div className="absolute inset-x-0 top-[46%] z-10 flex justify-center px-[8cqw]">
        <p
          className="font-serif text-[6.4cqw] italic leading-none"
          style={{ color: palette.accent, fontFamily: "var(--font-instrument-serif), Georgia, serif" }}
        >
          {lead}
        </p>
      </div>

      <div className="absolute inset-x-0 bottom-[10%] z-20 flex flex-wrap justify-center gap-[1.2cqw] px-[7cqw]">
        {words.map((token, i) => (
          <motion.span
            key={`${token}-${i}`}
            initial={animate ? { opacity: 0, y: "40%" } : false}
            animate={{ opacity: 1, y: "0%" }}
            transition={{ delay: animate ? 0.08 * i : 0, duration: 0.28, ease: EASE_OUT }}
            className="rounded-[0.8cqw] px-[2cqw] py-[1.1cqw] font-sans text-[3.1cqw] font-bold uppercase tracking-[-0.01em]"
            style={{
              fontFamily: "var(--font-instrument-sans), system-ui, sans-serif",
              backgroundColor: i === 1 || (words.length === 1 && i === 0) ? palette.accent : hexToRgba(palette.background, 0.86),
              color: i === 1 || (words.length === 1 && i === 0) ? (light ? "#ffffff" : palette.background) : palette.foreground,
              border: `0.16cqw solid ${hexToRgba(palette.foreground, 0.16)}`,
            }}
          >
            {token}
          </motion.span>
        ))}
      </div>

      <div
        className="absolute inset-x-0 bottom-0 z-20 flex h-[4.4cqw] items-center overflow-hidden border-t font-mono text-[1.85cqw] font-medium uppercase tracking-[0.22em]"
        style={{
          backgroundColor: hexToRgba(palette.background, variant === "scene" ? 0.75 : 0.55),
          borderColor: hexToRgba(palette.accent, 0.35),
          color: palette.foreground,
        }}
      >
        <motion.span
          className="whitespace-nowrap pl-[2cqw]"
          animate={animate ? { x: ["-50%", "0%"] } : undefined}
          transition={animate ? { duration: 14, repeat: Infinity, ease: "linear" } : undefined}
        >
          {"NO CLOUD / LOCAL RENDER / ".repeat(4)}
        </motion.span>
        <span className="absolute right-[2cqw] bg-inherit pl-[1cqw] font-mono uppercase">
          {String((index ?? 0) + 1).padStart(2, "0")}/{String(total ?? 4).padStart(2, "0")}
        </span>
      </div>

      {variant === "scene" ? (
        <div
          className="absolute inset-x-0 top-0 z-30 flex items-center justify-between px-[4cqw] pt-[6.4cqw] font-mono text-[2.2cqw] uppercase tracking-[0.18em]"
          style={{ color: palette.foreground }}
        >
          <span className="flex items-center gap-[1.2cqw]">
            <span className="h-[1.5cqw] w-[1.5cqw]" style={{ backgroundColor: palette.accent }} />
            Zetta
          </span>
          <span className="opacity-70">Eclipse</span>
        </div>
      ) : null}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/*  Layercut — editorial info-graphics, index rail, cards              */
/* ------------------------------------------------------------------ */

function LayercutComposition({
  word,
  lead,
  caption,
  palette,
  typography,
  variant,
  index,
  total,
  animateWord,
  className,
}: StyleCompositionProps & { caption: string }) {
  const reduced = useReducedMotion();
  const animate = animateWord && !reduced;
  const display = displayText(word, typography);
  const rows = [lead, caption || `${lead} ${word}`, display].filter(
    (item, i, all) => item && all.indexOf(item) === i,
  );
  const cardBg = variant === "scene" ? hexToRgba(mixHex(palette.background, "#ffffff", 0.08), 0.9) : hexToRgba(palette.background, 0.84);

  return (
    <div
      className={cn(
        "relative h-full w-full select-none overflow-hidden",
        variant === "scene" ? "grain" : "pointer-events-none absolute inset-0",
        className,
      )}
      style={{ containerType: "size" }}
      aria-hidden="true"
    >
      {variant === "scene" ? (
        <>
          <div
            className="absolute inset-0"
            style={{
              background: `linear-gradient(165deg, ${mixHex(palette.background, palette.accent, 0.13)} 0%, ${palette.background} 46%, ${shadeHex(palette.background, 0.2)} 100%)`,
            }}
          />
          <div
            className="absolute inset-0 opacity-[0.12]"
            style={{
              backgroundImage: `linear-gradient(${palette.foreground} 1px, transparent 1px), linear-gradient(90deg, ${palette.foreground} 1px, transparent 1px)`,
              backgroundSize: "8.33cqw 8.33cqw",
            }}
          />
          <BackdropTint palette={palette} variant="overlay" strength={0.3} />
        </>
      ) : (
        <div
          className="absolute inset-0"
          style={{
            background: `linear-gradient(180deg, ${hexToRgba(palette.background, 0.35)} 0%, transparent 32%, ${hexToRgba(palette.background, 0.78)} 100%)`,
          }}
        />
      )}

      {/* Index rail */}
      <div
        className="absolute left-[4cqw] top-[8cqw] bottom-[8cqw] z-20 w-[0.55cqw] rounded-full"
        style={{ backgroundColor: hexToRgba(palette.accent, 0.28) }}
      >
        <motion.div
          className="w-full rounded-full"
          style={{ backgroundColor: palette.accent }}
          initial={animate ? { height: "18%" } : false}
          animate={{ height: `${Math.round((((index ?? 0) + 1) / Math.max(total ?? 4, 1)) * 100)}%` }}
          transition={{ duration: 0.6, ease: EASE_OUT }}
        />
      </div>

      <div
        className="absolute left-[6.4cqw] top-[7.4cqw] z-20 font-mono text-[2cqw] uppercase tracking-[0.2em]"
        style={{ color: palette.accent }}
      >
        LC-{String((index ?? 0) + 1).padStart(2, "0")}
      </div>

      <div className="absolute inset-x-0 top-[16%] z-10 pl-[15cqw] pr-[7cqw]">
        <AnimatePresence mode="wait" initial={animate}>
          <motion.div
            key={display}
            initial={animate ? { opacity: 0, x: "-5%", filter: "blur(0.04em)" } : false}
            animate={{ opacity: 1, x: "0%", filter: "blur(0em)" }}
            exit={animate ? { opacity: 0, x: "4%" } : { opacity: 0 }}
            transition={{ duration: animate ? 0.45 : 0, ease: EASE_OUT }}
          >
            <p
              className="font-serif text-[9.2cqw] italic leading-[0.9]"
              style={{ color: palette.accent, fontFamily: "var(--font-instrument-serif), Georgia, serif" }}
            >
              {lead}
            </p>
            <p
              className="mt-[1cqw] break-words text-[9.6cqw] font-black uppercase leading-[0.88] tracking-[-0.035em]"
              style={{
                color: palette.foreground,
                fontFamily: "var(--font-archivo-black), Impact, sans-serif",
              }}
            >
              {display}
            </p>
          </motion.div>
        </AnimatePresence>
      </div>

      {/* Stacked check cards */}
      <div className="absolute inset-x-[15cqw] bottom-[12%] z-20 space-y-[1.3cqw]">
        {rows.map((row, i) => {
          const active = i === 1 || rows.length === 1;
          return (
            <motion.div
              key={`${row}-${i}`}
              initial={animate ? { opacity: 0, y: "25%", x: "3%" } : false}
              animate={{ opacity: 1, y: "0%", x: "0%" }}
              transition={{ delay: animate ? 0.07 * i : 0, duration: 0.34, ease: EASE_OUT }}
              className="flex items-center gap-[2cqw] rounded-[1.6cqw] px-[2.6cqw] py-[2cqw] backdrop-blur-sm"
              style={{
                backgroundColor: cardBg,
                border: `0.2cqw solid ${active ? hexToRgba(palette.accent, 0.75) : hexToRgba(palette.foreground, 0.14)}`,
                marginLeft: `${i * 2.2}cqw`,
              }}
            >
              <span
                className="flex size-[4.2cqw] shrink-0 items-center justify-center rounded-[1cqw] font-mono text-[2cqw] font-bold"
                style={{
                  backgroundColor: active ? palette.accent : hexToRgba(palette.foreground, 0.1),
                  color: active ? palette.background : palette.foreground,
                }}
              >
                {i + 1}
              </span>
              <span
                className={cn(
                  "min-w-0 flex-1 truncate",
                  i === 0
                    ? "font-mono text-[2.3cqw] uppercase tracking-[0.14em]"
                    : i === 1
                      ? "text-[3cqw] font-bold tracking-[-0.015em]"
                      : "font-serif text-[3.4cqw] italic",
                )}
                style={{
                  color: i === 0 ? hexToRgba(palette.foreground, 0.72) : palette.foreground,
                  fontFamily:
                    i === 0
                      ? "var(--font-jetbrains-mono), monospace"
                      : i === 2
                        ? "var(--font-instrument-serif), Georgia, serif"
                        : "var(--font-archivo-black), Impact, sans-serif",
                }}
              >
                {row}
              </span>
              <span
                className="size-[1.6cqw] shrink-0 rounded-full"
                style={{
                  backgroundColor: active ? palette.accent : "transparent",
                  border: `0.2cqw solid ${hexToRgba(palette.foreground, 0.35)}`,
                }}
              />
            </motion.div>
          );
        })}
      </div>

      {variant === "scene" ? (
        <div
          className="absolute inset-x-0 top-0 z-30 flex items-center justify-between px-[4cqw] pt-[3.6cqw] font-mono text-[2.1cqw] uppercase tracking-[0.18em]"
          style={{ color: palette.foreground }}
        >
          <span className="flex items-center gap-[1.2cqw]">
            <span className="h-[1.5cqw] w-[1.5cqw]" style={{ backgroundColor: palette.accent }} />
            Zetta
          </span>
          <span className="opacity-60">Layercut · {String((index ?? 0) + 1).padStart(2, "0")}</span>
        </div>
      ) : null}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/*  Afterglow — warm letterboxed pull quote                            */
/* ------------------------------------------------------------------ */

function AfterglowComposition({
  word,
  lead,
  caption,
  palette,
  typography,
  variant,
  index,
  total,
  animateWord,
  className,
}: StyleCompositionProps & { caption: string }) {
  const reduced = useReducedMotion();
  const animate = animateWord && !reduced;
  const { display, style } = useDisplaySize(word, typography, 82);

  return (
    <div
      className={cn(
        "relative h-full w-full select-none overflow-hidden",
        variant === "scene" ? "grain" : "pointer-events-none absolute inset-0",
        className,
      )}
      style={{ containerType: "size" }}
      aria-hidden="true"
    >
      {variant === "scene" ? (
        <>
          <div
            className="absolute inset-0"
            style={{
              background: `radial-gradient(100% 72% at 50% 36%, ${mixHex(palette.background, palette.accent, 0.28)} 0%, ${palette.background} 52%, ${shadeHex(palette.background, -0.45)} 100%)`,
            }}
          />
          <div
            className="absolute left-1/2 top-[34%] h-[58%] w-[88%] -translate-x-1/2 -translate-y-1/2 rounded-full opacity-50 blur-3xl"
            style={{ background: `radial-gradient(circle, ${hexToRgba(palette.accent, 0.32)}, transparent 68%)` }}
          />
        </>
      ) : (
        <div
          className="absolute inset-0"
          style={{
            background: `linear-gradient(180deg, ${hexToRgba(shadeHex(palette.background, -0.4), 0.35)} 0%, ${hexToRgba(palette.background, 0.32)} 40%, ${hexToRgba(shadeHex(palette.background, -0.45), 0.88)} 100%)`,
          }}
        />
      )}

      {/* Letterbox bars */}
      <div className="absolute inset-x-0 top-0 z-30 h-[5.4%] bg-black" />
      <div className="absolute inset-x-0 bottom-0 z-30 h-[5.4%] bg-black" />
      <div
        className="absolute inset-x-[4cqw] top-[8.6cqw] z-20 flex items-center justify-between font-mono text-[1.85cqw] uppercase tracking-[0.2em]"
        style={{ color: hexToRgba(palette.foreground, 0.68) }}
      >
        <span>Zetta / Afterglow</span>
        <span>{String((index ?? 0) + 1).padStart(2, "0")} — {String(total ?? 4).padStart(2, "0")}</span>
      </div>
      <div
        className="absolute inset-x-[6cqw] top-[13cqw] z-20 h-px"
        style={{ backgroundColor: hexToRgba(palette.foreground, 0.22) }}
      />

      <div className="absolute inset-x-0 top-[31%] z-10 flex -translate-y-1/2 flex-col items-center px-[7cqw] text-center">
        <AnimatePresence mode="wait" initial={animate}>
          <motion.div
            key={`${display}-${lead}`}
            initial={animate ? { opacity: 0, y: "4%", scale: 1.03 } : false}
            animate={{ opacity: 1, y: "0%", scale: 1 }}
            exit={animate ? { opacity: 0, y: "-3%" } : { opacity: 0 }}
            transition={{ duration: animate ? 0.65 : 0, ease: EASE_OUT }}
            className="flex flex-col items-center"
          >
            <p
              className="font-serif text-[8.4cqw] italic leading-[0.95]"
              style={{ color: palette.accent, fontFamily: "var(--font-instrument-serif), Georgia, serif" }}
            >
              {lead}
            </p>
            <p
              className="mt-[1.6cqw] max-w-full break-words"
              style={{
                ...style,
                color: palette.foreground,
                textShadow: `0 0.8cqw 3.2cqw ${hexToRgba(shadeHex(palette.background, -0.45), 0.6)}`,
              }}
            >
              {display}
            </p>
            <span
              className="mt-[2.4cqw] block h-[0.36cqw] w-[12cqw] rounded-full"
              style={{ backgroundColor: palette.accent }}
            />
          </motion.div>
        </AnimatePresence>
      </div>

      <div className="absolute inset-x-[7cqw] bottom-[11%] z-20 text-center">
        <motion.p
          key={caption}
          initial={animate ? { opacity: 0, y: "20%" } : false}
          animate={{ opacity: 1, y: "0%" }}
          transition={{ duration: 0.4, delay: animate ? 0.12 : 0 }}
          className="text-[3.1cqw] font-medium leading-snug tracking-[0.01em]"
          style={{
            color: palette.foreground,
            fontFamily: "var(--font-instrument-sans), system-ui, sans-serif",
            textShadow: `0 0.3cqw 1.6cqw ${hexToRgba("#000000", 0.75)}`,
          }}
        >
          {caption || `${lead} ${word}`}
        </motion.p>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/*  Gridlock — bone paper brutalist grid                               */
/* ------------------------------------------------------------------ */

function GridlockComposition({
  word,
  lead,
  caption,
  palette,
  typography,
  variant,
  index,
  total,
  animateWord,
  className,
}: StyleCompositionProps & { caption: string }) {
  const light = isLightHex(palette.background);
  const reduced = useReducedMotion();
  const animate = animateWord && !reduced;
  const { display, style } = useDisplaySize(word, typography, 88);
  const ink = light ? palette.foreground : palette.background;
  const paper = light ? palette.background : palette.foreground;
  const line = hexToRgba(ink, 0.18);
  const step = (index ?? 0) + 1;
  const totalSteps = Math.max(total ?? 4, step);

  return (
    <div
      className={cn(
        "relative h-full w-full select-none overflow-hidden",
        variant === "scene" ? "grain" : "pointer-events-none absolute inset-0",
        className,
      )}
      style={{ containerType: "size" }}
      aria-hidden="true"
    >
      {variant === "scene" ? (
        <div className="absolute inset-0" style={{ backgroundColor: palette.background }} />
      ) : (
        <div
          className="absolute inset-0"
          style={{
            background: `linear-gradient(180deg, ${hexToRgba(palette.background, 0.74)} 0%, ${hexToRgba(palette.background, 0.12)} 26%, ${hexToRgba(palette.background, 0.12)} 58%, ${hexToRgba(palette.background, 0.9)} 100%)`,
          }}
        />
      )}

      {/* Grid rules */}
      <div className="absolute inset-0 z-10" aria-hidden="true">
        {[25, 50, 75].map((p) => (
          <span
            key={`v-${p}`}
            className="absolute top-0 h-full w-px"
            style={{ left: `${p}%`, backgroundColor: line }}
          />
        ))}
        {[18, 38, 62, 82].map((p) => (
          <span
            key={`h-${p}`}
            className="absolute inset-x-0 h-px"
            style={{ top: `${p}%`, backgroundColor: line }}
          />
        ))}
      </div>

      {/* Top bar */}
      <div
        className="absolute inset-x-0 top-0 z-30 flex h-[6.2cqw] items-center justify-between px-[3.2cqw] font-mono text-[1.9cqw] font-semibold uppercase tracking-[0.16em]"
        style={{ backgroundColor: ink, color: paper }}
      >
        <span className="flex items-center gap-[1.2cqw]">
          <span className="h-[1.6cqw] w-[1.6cqw]" style={{ backgroundColor: palette.accent }} />
          Zetta / Gridlock
        </span>
        <span>
          {String(step).padStart(2, "0")} / {String(totalSteps).padStart(2, "0")}
        </span>
      </div>

      {/* Index cell */}
      <div
        className="absolute left-[5.6cqw] top-[26%] z-20 flex size-[10.4cqw] flex-col items-center justify-center border-[0.35cqw]"
        style={{ borderColor: ink, backgroundColor: paper, color: ink }}
      >
        <span
          className="text-[5.2cqw] font-black leading-none"
          style={{ fontFamily: "var(--font-archivo-black), Impact, sans-serif" }}
        >
          {String(step).padStart(2, "0")}
        </span>
        <span className="mt-[0.4cqw] font-mono text-[1.2cqw] uppercase tracking-[0.18em] opacity-70">
          Cell
        </span>
      </div>

      <div className="absolute inset-x-0 top-[38%] z-20 px-[5.6cqw]">
        <AnimatePresence mode="wait" initial={animate}>
          <motion.div
            key={`${display}-${lead}`}
            initial={animate ? { opacity: 0, x: "-4%" } : false}
            animate={{ opacity: 1, x: "0%" }}
            exit={animate ? { opacity: 0, x: "4%" } : { opacity: 0 }}
            transition={{ duration: animate ? 0.24 : 0, ease: EASE_OUT }}
          >
            <p
              className="break-words whitespace-nowrap"
              style={{
                ...style,
                color: ink,
                fontSize: `min(${style.fontSize}, 10.6cqw)`,
                textShadow: variant === "overlay" ? `0 0.3cqw 1.4cqw ${hexToRgba(paper, 0.8)}` : undefined,
              }}
            >
              {display}
            </p>
            <div
              className="mt-[1.4cqw] inline-block px-[1.6cqw] py-[0.8cqw] font-mono text-[2.1cqw] font-semibold uppercase tracking-[0.16em]"
              style={{ backgroundColor: palette.accent, color: light ? "#ffffff" : palette.background }}
            >
              {lead}
            </div>
          </motion.div>
        </AnimatePresence>
      </div>

      {/* Lower editorial block */}
      <div
        className="absolute inset-x-[5.6cqw] bottom-[12%] z-20 border-t-[0.3cqw] pt-[1.8cqw]"
        style={{ borderColor: ink }}
      >
        <p
          className="text-[2.9cqw] font-semibold leading-snug tracking-[-0.01em]"
          style={{
            color: ink,
            fontFamily: "var(--font-instrument-sans), system-ui, sans-serif",
            textShadow: variant === "overlay" ? `0 0.2cqw 1.2cqw ${hexToRgba(paper, 0.85)}` : undefined,
          }}
        >
          {caption || `${lead} ${word}`}
        </p>
        <div className="mt-[1.6cqw] flex items-center gap-[0.8cqw]">
          {Array.from({ length: totalSteps }).map((_, i) => (
            <span
              key={i}
              className="h-[1.1cqw] flex-1"
              style={{
                backgroundColor: i < step ? palette.accent : hexToRgba(ink, 0.18),
              }}
            />
          ))}
        </div>
      </div>

      <div
        className="absolute bottom-[4.2%] right-[5.6cqw] z-20 font-mono text-[1.55cqw] uppercase tracking-[0.18em]"
        style={{ color: hexToRgba(ink, 0.62) }}
      >
        Condensed · {palette.accent.toUpperCase()}
      </div>
    </div>
  );
}

export function StyleComposition(props: StyleCompositionProps) {
  const caption = props.caption ?? `${props.lead} ${props.word}`.trim();
  switch (props.styleId) {
    case "eclipse":
      return <EclipseComposition {...props} caption={caption} />;
    case "layercut":
      return <LayercutComposition {...props} caption={caption} />;
    case "afterglow":
      return <AfterglowComposition {...props} caption={caption} />;
    case "gridlock":
      return <GridlockComposition {...props} caption={caption} />;
    case "billboard":
    default:
      return <BillboardComposition {...props} />;
  }
}

export function StyleStudy({
  styleId,
  palette,
  typography,
  word,
  lead,
  index,
  total,
  playing,
  chrome = true,
  className,
  label = "Style study",
}: {
  styleId: StyleId;
  palette: PaletteSettings;
  typography: TypographySettings;
  word: string;
  lead: string;
  index: number;
  total: number;
  playing: boolean;
  chrome?: boolean;
  className?: string;
  label?: string;
}) {
  return (
    <StyleComposition
      styleId={styleId}
      word={word}
      lead={lead}
      caption={`${lead} ${word}`}
      palette={palette}
      typography={typography}
      variant="scene"
      chrome={chrome}
      index={index}
      total={total}
      animateWord={playing}
      label={label}
      className={className}
    />
  );
}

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

function AltStyleComposition({
  styleId,
  word,
  lead,
  caption,
  palette,
  typography,
  variant,
  index = 0,
  total = 1,
  animateWord,
  className,
}: StyleCompositionProps & { caption: string }) {
  const reduced = useReducedMotion();
  const animate = Boolean(animateWord) && !reduced;
  const { display, style } = useDisplaySize(word, typography, 78);
  const bg = palette.background;
  const fg = palette.foreground;
  const accent = palette.accent;
  const light = isLightHex(bg);
  const serial = `${String(index + 1).padStart(2, "0")} / ${String(Math.max(total, 1)).padStart(2, "0")}`;
  const motionProps = animate
    ? {
        initial: { opacity: 0, y: "5%" },
        animate: { opacity: 1, y: "0%" },
        exit: { opacity: 0, y: "-4%" },
        transition: { duration: 0.36, ease: EASE_OUT },
      }
    : {};

  return (
    <div
      className={cn(
        "relative h-full w-full select-none overflow-hidden",
        variant === "scene" ? "grain" : "pointer-events-none absolute inset-0",
        className,
      )}
      style={{ containerType: "size", backgroundColor: variant === "scene" ? bg : undefined }}
      aria-hidden="true"
    >
      {variant === "overlay" ? <BackdropTint palette={palette} variant="overlay" strength={0.58} /> : null}

      {styleId === "documentary" ? (
        <>
          {variant === "scene" ? (
            <>
              <div
                className="absolute inset-0"
                style={{
                  background: `radial-gradient(110% 82% at 48% 42%, ${mixHex(bg, accent, 0.16)} 0%, ${bg} 62%, ${shadeHex(bg, -0.4)} 100%)`,
                }}
              />
              <div className="absolute inset-x-0 top-0 h-[9%] bg-black" />
              <div className="absolute inset-x-0 bottom-0 h-[9%] bg-black" />
              <div className="absolute inset-[7%] border border-white/12" />
            </>
          ) : null}
          <div className="absolute inset-x-[7%] bottom-[15%] z-20">
            <div className="mb-[1.1cqw] flex items-center gap-[1.2cqw]">
              <span className="h-px w-[6cqw]" style={{ backgroundColor: accent }} />
              <span className="font-mono text-[1.55cqw] uppercase tracking-[0.24em]" style={{ color: accent }}>
                Documentary · {serial}
              </span>
            </div>
            <p className="font-mono text-[1.8cqw] uppercase tracking-[0.2em] opacity-70" style={{ color: fg }}>
              {lead}
            </p>
            <AnimatePresence mode="wait" initial={animate}>
              <motion.p
                key={display}
                {...motionProps}
                className="mt-[0.8cqw] max-w-[90%] break-words"
                style={{ ...style, color: fg, fontSize: `min(${style.fontSize}, 11cqw)`, lineHeight: 1.02 }}
              >
                {display}
              </motion.p>
            </AnimatePresence>
            <p className="mt-[1.2cqw] max-w-[78%] border-l-[0.35cqw] pl-[1.2cqw] text-[2.15cqw] leading-snug opacity-78" style={{ borderColor: accent, color: fg }}>
              {caption}
            </p>
          </div>
        </>
      ) : styleId === "newsprint" ? (
        <>
          {variant === "scene" ? (
            <div
              className="absolute inset-0"
              style={{
                backgroundColor: bg,
                backgroundImage: `repeating-linear-gradient(0deg, transparent 0, transparent 3.1cqw, ${hexToRgba(fg, 0.07)} 3.1cqw, ${hexToRgba(fg, 0.07)} 3.2cqw)`,
              }}
            />
          ) : null}
          <div className="absolute inset-x-[6%] top-[6%] z-20 border-y-[0.35cqw] py-[1.1cqw]" style={{ borderColor: fg }}>
            <div className="flex items-center justify-between font-mono text-[1.55cqw] uppercase tracking-[0.22em]" style={{ color: fg }}>
              <span>The Daily Cut</span>
              <span style={{ color: accent }}>Edition {serial}</span>
            </div>
          </div>
          <div className="absolute inset-x-[6%] top-[25%] z-20 text-center">
            <span className="inline-block px-[1.5cqw] py-[0.5cqw] font-mono text-[1.5cqw] font-semibold uppercase tracking-[0.2em] text-white" style={{ backgroundColor: accent }}>
              {lead}
            </span>
            <AnimatePresence mode="wait" initial={animate}>
              <motion.p
                key={display}
                {...motionProps}
                className="mt-[1.6cqw] break-words uppercase"
                style={{ ...style, color: fg, fontSize: `min(${style.fontSize}, 13cqw)`, lineHeight: 0.9, letterSpacing: "-0.02em" }}
              >
                {display}
              </motion.p>
            </AnimatePresence>
            <div className="mx-auto my-[1.6cqw] flex w-[36%] items-center gap-[0.8cqw]">
              <span className="h-[0.25cqw] flex-1" style={{ backgroundColor: hexToRgba(fg, 0.45) }} />
              <span className="size-[0.9cqw] rotate-45" style={{ backgroundColor: accent }} />
              <span className="h-[0.25cqw] flex-1" style={{ backgroundColor: hexToRgba(fg, 0.45) }} />
            </div>
            <p className="mx-auto max-w-[80%] text-[1.95cqw] leading-snug" style={{ color: hexToRgba(fg, 0.78) }}>
              {caption}
            </p>
          </div>
          <div className="absolute inset-x-[6%] bottom-[6%] z-20 flex items-center justify-between border-t pt-[0.9cqw] font-mono text-[1.3cqw] uppercase tracking-[0.16em]" style={{ borderColor: hexToRgba(fg, 0.35), color: hexToRgba(fg, 0.62) }}>
            <span>Local report</span>
            <span>{serial}</span>
          </div>
        </>
      ) : styleId === "sketchbook" ? (
        <>
          {variant === "scene" ? (
            <div
              className="absolute inset-0"
              style={{
                backgroundColor: bg,
                backgroundImage: `radial-gradient(${hexToRgba(fg, 0.18)} 0.12cqw, transparent 0.13cqw)`,
                backgroundSize: "2.2cqw 2.2cqw",
              }}
            />
          ) : null}
          <div className="absolute inset-[7%] z-10 rotate-[-1.2deg] rounded-[2.4cqw] border-[0.28cqw] border-dashed" style={{ borderColor: hexToRgba(fg, 0.45) }} />
          <div className="absolute inset-x-[11%] top-[20%] z-20 rotate-[-1.2deg]">
            <span className="font-mono text-[1.65cqw] uppercase tracking-[0.18em]" style={{ color: hexToRgba(fg, 0.65) }}>
              Sketch note · {lead}
            </span>
            <div className="relative mt-[1.2cqw] inline-block">
              <span
                className="absolute bottom-[8%] left-[-1.5%] h-[30%] w-[104%] -rotate-1 rounded-[0.6cqw] opacity-55"
                style={{ backgroundColor: accent }}
              />
              <AnimatePresence mode="wait" initial={animate}>
                <motion.p
                  key={display}
                  {...motionProps}
                  className="relative break-words"
                  style={{ ...style, color: fg, fontSize: `min(${style.fontSize}, 12cqw)`, lineHeight: 0.96 }}
                >
                  {display}
                </motion.p>
              </AnimatePresence>
            </div>
            <p className="mt-[2cqw] max-w-[82%] text-[2.15cqw] leading-relaxed" style={{ color: hexToRgba(fg, 0.82), fontFamily: "var(--font-instrument-serif), Georgia, serif", fontStyle: "italic" }}>
              {caption}
            </p>
            <div className="mt-[1.8cqw] flex items-center gap-[0.8cqw]" style={{ color: accent }}>
              <span className="h-[0.35cqw] w-[8cqw] rounded-full bg-current" />
              <span className="h-[0.35cqw] w-[3.5cqw] rounded-full bg-current opacity-50" />
            </div>
          </div>
        </>
      ) : styleId === "cinematic" ? (
        <>
          {variant === "scene" ? (
            <>
              <div
                className="absolute inset-0"
                style={{
                  background: `radial-gradient(85% 68% at 50% 45%, ${mixHex(bg, accent, 0.22)} 0%, ${bg} 58%, #020303 100%)`,
                }}
              />
              <div className="absolute inset-x-0 top-0 h-[14%] bg-black" />
              <div className="absolute inset-x-0 bottom-0 h-[14%] bg-black" />
              <div className="absolute inset-0" style={{ boxShadow: `inset 0 0 12cqw ${hexToRgba("#000000", 0.6)}` }} />
            </>
          ) : null}
          <div className="absolute inset-0 z-20 flex flex-col items-center justify-center px-[9%] text-center">
            <span className="font-mono text-[1.45cqw] uppercase tracking-[0.42em] opacity-60" style={{ color: accent }}>
              {lead}
            </span>
            <AnimatePresence mode="wait" initial={animate}>
              <motion.p
                key={display}
                {...motionProps}
                className="mt-[1.4cqw] break-words"
                style={{ ...style, color: fg, fontSize: `min(${style.fontSize}, 12cqw)`, lineHeight: 0.94, letterSpacing: typography.fontId === "serif" ? "-0.02em" : "0.04em" }}
              >
                {display}
              </motion.p>
            </AnimatePresence>
            <span className="my-[1.5cqw] h-[0.22cqw] w-[5.5cqw]" style={{ backgroundColor: accent }} />
            <p className="max-w-[78%] text-[1.95cqw] leading-relaxed opacity-76" style={{ color: fg }}>
              {caption}
            </p>
            <span className="mt-[1.6cqw] font-mono text-[1.25cqw] uppercase tracking-[0.3em] opacity-45" style={{ color: fg }}>
              Take {serial}
            </span>
          </div>
        </>
      ) : styleId === "retro" ? (
        <>
          {variant === "scene" ? (
            <div
              className="absolute inset-0"
              style={{
                background: `linear-gradient(160deg, ${mixHex(bg, accent, 0.24)} 0%, ${bg} 46%, ${shadeHex(bg, 0.36)} 100%)`,
              }}
            />
          ) : null}
          <div
            className="pointer-events-none absolute inset-0 z-20 opacity-35"
            style={{
              backgroundImage: `repeating-linear-gradient(0deg, ${hexToRgba("#000000", 0.55)} 0, ${hexToRgba("#000000", 0.55)} 0.18cqw, transparent 0.18cqw, transparent 0.72cqw)`,
            }}
          />
          <div className="absolute inset-x-[6%] top-[6%] z-30 flex items-center justify-between font-mono text-[1.6cqw] font-semibold uppercase tracking-[0.18em]" style={{ color: fg }}>
            <span className="flex items-center gap-[0.8cqw]">
              <span className="inline-block size-[0.9cqw] rounded-full" style={{ backgroundColor: accent }} />
              PLAY
            </span>
            <span style={{ color: accent }}>SP · REC</span>
          </div>
          <div className="absolute inset-x-[6%] top-[26%] z-30">
            <p className="font-mono text-[1.9cqw] uppercase tracking-[0.2em]" style={{ color: accent }}>
              {lead}
            </p>
            <AnimatePresence mode="wait" initial={animate}>
              <motion.p
                key={display}
                {...motionProps}
                className="mt-[0.8cqw] break-words uppercase"
                style={{ ...style, color: fg, fontSize: `min(${style.fontSize}, 13cqw)`, lineHeight: 0.9, textShadow: `0.45cqw 0.35cqw 0 ${hexToRgba(accent, 0.85)}, -0.35cqw -0.25cqw 0 ${hexToRgba("#35e7ff", 0.5)}` }}
              >
                {display}
              </motion.p>
            </AnimatePresence>
            <div className="mt-[1.8cqw] inline-block border-[0.25cqw] px-[1.2cqw] py-[0.7cqw]" style={{ borderColor: accent, backgroundColor: hexToRgba(bg, 0.7) }}>
              <p className="text-[1.9cqw] leading-snug" style={{ color: fg }}>
                {caption}
              </p>
            </div>
          </div>
          <div className="absolute inset-x-[6%] bottom-[6%] z-30 flex items-center justify-between font-mono text-[1.35cqw] uppercase tracking-[0.16em] opacity-75" style={{ color: fg }}>
            <span>Zetta VHS · SP</span>
            <span>00:00:{serial.slice(0, 2)}</span>
          </div>
        </>
      ) : styleId === "explainer" ? (
        <>
          {variant === "scene" ? (
            <div className="absolute inset-0" style={{ background: `linear-gradient(170deg, ${mixHex(bg, accent, 0.1)} 0%, ${bg} 58%, ${shadeHex(bg, -0.08)} 100%)` }} />
          ) : null}
          <div className="absolute inset-x-[7%] top-[8%] z-20 flex items-center justify-between">
            <span className="inline-flex items-center gap-[0.8cqw] rounded-full px-[1.5cqw] py-[0.7cqw] font-mono text-[1.45cqw] font-semibold uppercase tracking-[0.16em] text-white" style={{ backgroundColor: accent }}>
              Step {String(index + 1).padStart(2, "0")}
            </span>
            <div className="flex gap-[0.5cqw]">
              {Array.from({ length: Math.min(Math.max(total, 1), 6) }).map((_, dot) => (
                <span
                  key={dot}
                  className="h-[0.55cqw] rounded-full"
                  style={{ width: dot === index ? "3.2cqw" : "0.55cqw", backgroundColor: dot === index ? accent : hexToRgba(fg, 0.24) }}
                />
              ))}
            </div>
          </div>
          <div className="absolute inset-x-[7%] top-[27%] z-20">
            <span className="inline-flex size-[4.6cqw] items-center justify-center rounded-[1.4cqw] text-[2.2cqw] font-bold" style={{ backgroundColor: hexToRgba(accent, 0.18), color: accent }}>
              {String(index + 1).padStart(2, "0")}
            </span>
            <AnimatePresence mode="wait" initial={animate}>
              <motion.p
                key={display}
                {...motionProps}
                className="mt-[1.3cqw] break-words"
                style={{ ...style, color: fg, fontSize: `min(${style.fontSize}, 11.5cqw)`, lineHeight: 0.94 }}
              >
                {display}
              </motion.p>
            </AnimatePresence>
            <p className="mt-[1.4cqw] max-w-[86%] text-[2.15cqw] leading-relaxed" style={{ color: hexToRgba(fg, 0.78) }}>
              {caption}
            </p>
          </div>
          <div className="absolute inset-x-[7%] bottom-[8%] z-20">
            <div className="h-[0.55cqw] overflow-hidden rounded-full" style={{ backgroundColor: hexToRgba(fg, 0.12) }}>
              <div className="h-full rounded-full" style={{ width: `${Math.min(100, Math.max(12, ((index + 1) / Math.max(total, 1)) * 100))}%`, backgroundColor: accent }} />
            </div>
            <div className="mt-[0.8cqw] flex items-center justify-between font-mono text-[1.25cqw] uppercase tracking-[0.16em]" style={{ color: hexToRgba(fg, 0.6) }}>
              <span>{lead}</span>
              <span>{serial}</span>
            </div>
          </div>
        </>
      ) : (
        <>
          {variant === "scene" ? (
            <>
              <div className="absolute inset-0" style={{ backgroundColor: bg }} />
              <div className="absolute left-[8%] top-0 h-full w-px" style={{ backgroundColor: hexToRgba(fg, 0.12) }} />
              <div className="absolute right-[8%] top-0 h-full w-px" style={{ backgroundColor: hexToRgba(fg, 0.12) }} />
            </>
          ) : null}
          <div className="absolute inset-x-[11%] top-[14%] z-20">
            <div className="flex items-center gap-[1cqw]">
              <span className="size-[0.8cqw] rounded-full" style={{ backgroundColor: accent }} />
              <span className="font-mono text-[1.5cqw] uppercase tracking-[0.26em]" style={{ color: hexToRgba(fg, 0.65) }}>
                {lead}
              </span>
            </div>
            <AnimatePresence mode="wait" initial={animate}>
              <motion.p
                key={display}
                {...motionProps}
                className="mt-[2.2cqw] break-words"
                style={{ ...style, color: fg, fontSize: `min(${style.fontSize}, 13cqw)`, lineHeight: 0.88, letterSpacing: "-0.035em" }}
              >
                {display}
              </motion.p>
            </AnimatePresence>
            <div className="mt-[2.2cqw] flex items-start gap-[1.4cqw]">
              <span className="mt-[0.65cqw] h-[0.25cqw] w-[5.5cqw] shrink-0" style={{ backgroundColor: accent }} />
              <p className="max-w-[70%] text-[2.05cqw] leading-relaxed" style={{ color: hexToRgba(fg, 0.72) }}>
                {caption}
              </p>
            </div>
          </div>
          <div className="absolute bottom-[8%] left-[11%] right-[11%] z-20 flex items-center justify-between font-mono text-[1.3cqw] uppercase tracking-[0.18em]" style={{ color: hexToRgba(fg, 0.5) }}>
            <span>{serial}</span>
            <span>{light ? "Quiet paper" : "Quiet night"}</span>
          </div>
        </>
      )}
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
    case "documentary":
    case "newsprint":
    case "sketchbook":
    case "cinematic":
    case "retro":
    case "explainer":
    case "minimal":
      return <AltStyleComposition {...props} caption={caption} />;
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

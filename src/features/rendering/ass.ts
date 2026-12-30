/**
 * Pure ASS (Advanced SubStation Alpha) overlay builder.
 *
 * Every Zetta style compiles to a deterministic ASS document that libass burns
 * onto the graded footage inside FFmpeg. ASS gives us real bundled fonts,
 * vector panels, timed word-level captions, transforms, moves, fades and
 * full-frame pull-quote scenes without depending on drawtext.
 */

import type {
  TimelinePhrase,
  TimelinePhraseWord,
} from "@/features/rendering/contracts";
import type {
  FontId,
  PaletteSettings,
  StyleId,
  TypographySettings,
} from "@/features/studio/types";
import { mixHex, shadeHex } from "@/features/studio/preview/color";

export interface AssOverlayInput {
  styleId: StyleId;
  styleName: string;
  width: number;
  height: number;
  durationMs: number;
  phrases: readonly TimelinePhrase[];
  palette: PaletteSettings;
  typography: TypographySettings;
  projectName: string;
}

interface Rgb {
  r: number;
  g: number;
  b: number;
}

function parseHex(hex: string): Rgb {
  const match = /^#?([0-9a-fA-F]{6})$/.exec(hex.trim());
  if (!match) return { r: 255, g: 255, b: 255 };
  const value = parseInt(match[1], 16);
  return { r: (value >> 16) & 255, g: (value >> 8) & 255, b: value & 255 };
}

/** &HBBGGRR& for inline override tags. */
function rgbTag(hex: string): string {
  const { r, g, b } = parseHex(hex);
  const channel = (n: number) => Math.round(n).toString(16).padStart(2, "0").toUpperCase();
  return `&H${channel(b)}${channel(g)}${channel(r)}&`;
}

/** ASS alpha: 00 opaque, FF transparent. Opacity is 0..1. */
function alphaTag(opacity: number): string {
  const clamped = Math.min(1, Math.max(0, opacity));
  const alpha = Math.round((1 - clamped) * 255).toString(16).padStart(2, "0").toUpperCase();
  return `&H${alpha}&`;
}

function styleColor(hex: string, opacity = 1): string {
  const { r, g, b } = parseHex(hex);
  const channel = (n: number) => Math.round(n).toString(16).padStart(2, "0").toUpperCase();
  return `&H${alphaTag(opacity).slice(2, 4)}${channel(b)}${channel(g)}${channel(r)}`;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function ts(ms: number): string {
  const safe = Math.max(0, Math.round(ms));
  const totalCs = Math.round(safe / 10);
  const cs = totalCs % 100;
  const totalSeconds = Math.floor(totalCs / 100);
  const s = totalSeconds % 60;
  const totalMinutes = Math.floor(totalSeconds / 60);
  const m = totalMinutes % 60;
  const h = Math.floor(totalMinutes / 60);
  return `${h}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}.${String(cs).padStart(2, "0")}`;
}

function sanitizeText(text: string): string {
  return text
    .replace(/\r?\n/g, " ")
    .replace(/[{}]/g, "")
    .replace(/\\/g, "/")
    .replace(/\s+/g, " ")
    .trim();
}

function escapeText(text: string): string {
  return sanitizeText(text).replace(/</g, "‹").replace(/>/g, "›");
}

function tokenKey(token: string): string {
  return token.toLowerCase().replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, "");
}

function sentenceCase(text: string): string {
  const clean = sanitizeText(text);
  if (!clean) return clean;
  return clean.charAt(0).toUpperCase() + clean.slice(1);
}

const FONT_MAP: Record<FontId, { name: string; advance: number; heavy: boolean }> = {
  anton: { name: "Anton", advance: 0.46, heavy: false },
  archivo: { name: "Archivo Black", advance: 0.67, heavy: false },
  serif: { name: "Instrument Serif", advance: 0.42, heavy: false },
};

const MONO = "JetBrains Mono";
const SANS = "Instrument Sans";
const SERIF = "Instrument Serif";

function fitFontSize(
  text: string,
  maxWidth: number,
  maxSize: number,
  advance: number,
  minSize = 28,
): number {
  const length = Math.max(1, Array.from(text).length);
  return Math.max(minSize, Math.min(maxSize, maxWidth / (length * advance)));
}

function wrapText(text: string, maxChars: number): string[] {
  const words = sanitizeText(text).split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];
  const lines: string[] = [];
  let line = "";
  for (const word of words) {
    const candidate = line ? `${line} ${word}` : word;
    if (candidate.length > maxChars && line) {
      lines.push(line);
      line = word;
    } else {
      line = candidate;
    }
  }
  if (line) lines.push(line);
  return lines.slice(0, 4);
}

function roundedRectPath(x: number, y: number, w: number, h: number, radius: number): string {
  const r = Math.max(0, Math.min(radius, w / 2, h / 2));
  if (r <= 0.01) {
    return `m ${x} ${y} l ${x + w} ${y} l ${x + w} ${y + h} l ${x} ${y + h}`;
  }
  const k = r * 0.55228475;
  const p = (n: number) => Math.round(n * 100) / 100;
  return [
    `m ${p(x + r)} ${p(y)}`,
    `l ${p(x + w - r)} ${p(y)}`,
    `b ${p(x + w - r + k)} ${p(y)} ${p(x + w)} ${p(y + r - k)} ${p(x + w)} ${p(y + r)}`,
    `l ${p(x + w)} ${p(y + h - r)}`,
    `b ${p(x + w)} ${p(y + h - r + k)} ${p(x + w - r + k)} ${p(y + h)} ${p(x + w - r)} ${p(y + h)}`,
    `l ${p(x + r)} ${p(y + h)}`,
    `b ${p(x + r - k)} ${p(y + h)} ${p(x)} ${p(y + h - r + k)} ${p(x)} ${p(y + h - r)}`,
    `l ${p(x)} ${p(y + r)}`,
    `b ${p(x)} ${p(y + r - k)} ${p(x + r - k)} ${p(y)} ${p(x + r)} ${p(y)}`,
  ].join(" ");
}

function circlePath(cx: number, cy: number, radius: number): string {
  const k = radius * 0.55228475;
  const p = (n: number) => Math.round(n * 100) / 100;
  return [
    `m ${p(cx)} ${p(cy - radius)}`,
    `b ${p(cx + k)} ${p(cy - radius)} ${p(cx + radius)} ${p(cy - k)} ${p(cx + radius)} ${p(cy)}`,
    `b ${p(cx + radius)} ${p(cy + k)} ${p(cx + k)} ${p(cy + radius)} ${p(cx)} ${p(cy + radius)}`,
    `b ${p(cx - k)} ${p(cy + radius)} ${p(cx - radius)} ${p(cy + k)} ${p(cx - radius)} ${p(cy)}`,
    `b ${p(cx - radius)} ${p(cy - k)} ${p(cx - k)} ${p(cy - radius)} ${p(cx)} ${p(cy - radius)}`,
  ].join(" ");
}

interface TextOptions {
  startMs: number;
  endMs: number;
  text: string;
  x: number;
  y: number;
  /** ASS numpad alignment. 5 = center-middle, 4 = left-middle, 6 = right-middle. */
  alignment?: number;
  size: number;
  font: string;
  color: string;
  opacity?: number;
  fillOpacity?: number;
  italic?: boolean;
  bold?: boolean;
  borderColor?: string;
  borderOpacity?: number;
  borderWidth?: number;
  shadowColor?: string;
  shadowOpacity?: number;
  shadow?: number;
  blur?: number;
  spacing?: number;
  layer?: number;
  fadeIn?: number;
  fadeOut?: number;
  /** Move from (x,y) to (x,y) across the event; coordinates absolute. */
  move?: [number, number, number, number, number?, number?];
  /** Initial scale percentage (e.g. 120) animating to 100. */
  scaleIn?: { from: number; durationMs: number };
  rotateZ?: number;
  raw?: boolean;
  scaleX?: number;
  scaleY?: number;
}

interface ShapeOptions {
  startMs: number;
  endMs: number;
  x: number;
  y: number;
  w: number;
  h: number;
  radius?: number;
  color: string;
  opacity?: number;
  borderColor?: string;
  borderOpacity?: number;
  borderWidth?: number;
  blur?: number;
  layer?: number;
  fadeIn?: number;
  fadeOut?: number;
  move?: [number, number, number, number, number?, number?];
  scaleIn?: { from: number; durationMs: number };
  circle?: boolean;
  /** Raw drawing path in local coordinates (overrides x/y/w/h path building). */
  path?: string;
}

class AssBuilder {
  private readonly events: string[] = [];
  private readonly seen = new Set<string>();

  private pushEvent(line: string): void {
    // Persistent overlays are declared by every phrase renderer for locality;
    // deduplicate identical dialogue lines so they are only emitted once.
    if (this.seen.has(line)) return;
    this.seen.add(line);
    this.events.push(line);
  }

  constructor(
    private readonly width: number,
    private readonly height: number,
    private readonly durationMs: number,
  ) {}

  private bounds(startMs: number, endMs: number): [number, number] | null {
    const start = clamp(startMs, 0, this.durationMs);
    const end = clamp(endMs, 0, this.durationMs);
    if (end - start < 40) return null;
    return [start, end];
  }

  text(options: TextOptions): void {
    const bounds = this.bounds(options.startMs, options.endMs);
    if (!bounds || !options.text) return;
    const [start, end] = bounds;
    const duration = end - start;
    const tags: string[] = [];
    tags.push(`\\an${options.alignment ?? 5}`);
    if (options.move) {
      const [x1, y1, x2, y2, t1, t2] = options.move;
      if (t1 === undefined || t2 === undefined) tags.push(`\\move(${x1},${y1},${x2},${y2})`);
      else tags.push(`\\move(${x1},${y1},${x2},${y2},${t1},${t2})`);
    } else {
      tags.push(`\\pos(${options.x},${options.y})`);
    }
    tags.push(`\\fn${options.font}`);
    tags.push(`\\fs${Math.round(options.size)}`);
    tags.push(`\\b${options.bold ? 1 : 0}`);
    tags.push(`\\i${options.italic ? 1 : 0}`);
    tags.push(`\\1c${rgbTag(options.color)}`);
    tags.push(`\\1a${alphaTag(options.fillOpacity ?? options.opacity ?? 1)}`);
    tags.push(`\\3c${rgbTag(options.borderColor ?? "#000000")}`);
    tags.push(`\\3a${alphaTag(options.borderColor ? (options.borderOpacity ?? 1) : 0)}`);
    tags.push(`\\bord${Math.max(0, options.borderWidth ?? 0)}`);
    tags.push(`\\4c${rgbTag(options.shadowColor ?? "#000000")}`);
    tags.push(`\\4a${alphaTag(options.shadowColor ? (options.shadowOpacity ?? 0.6) : 0)}`);
    tags.push(`\\shad${Math.max(0, options.shadow ?? 0)}`);
    if (options.blur) tags.push(`\\blur${options.blur}`);
    if (options.spacing) tags.push(`\\fsp${options.spacing}`);
    if (options.rotateZ) tags.push(`\\frz${options.rotateZ}`);
    if (options.scaleX) tags.push(`\\fscx${options.scaleX}`);
    if (options.scaleY) tags.push(`\\fscy${options.scaleY}`);
    if (options.fadeIn || options.fadeOut) {
      tags.push(`\\fad(${Math.max(0, options.fadeIn ?? 0)},${Math.max(0, options.fadeOut ?? 0)})`);
    }
    if (options.scaleIn) {
      tags.push(`\\fscx${options.scaleIn.from}\\fscy${options.scaleIn.from}`);
      tags.push(
        `\\t(0,${Math.min(duration, options.scaleIn.durationMs)},\\fscx100\\fscy100)`,
      );
    }
    const text = options.raw ? options.text : escapeText(options.text).replace(/\n/g, "\\N");
    this.pushEvent(
      `Dialogue: ${options.layer ?? 0},${ts(start)},${ts(end)},Default,,0,0,0,,{${tags.join("")}}${text}`,
    );
  }

  shape(options: ShapeOptions): void {
    const bounds = this.bounds(options.startMs, options.endMs);
    if (!bounds) return;
    const [start, end] = bounds;
    const duration = end - start;

    // Rectangles are drawn as a scaled full-block glyph. Libass caches text
    // glyphs efficiently, while vector drawing events are far slower to
    // rasterise per frame in the bundled ffmpeg-static libass build.
    const emitBlock = (opts: {
      x: number;
      y: number;
      w: number;
      h: number;
      color: string;
      opacity: number;
      layer: number;
    }) => {
      const w = Math.max(1, opts.w);
      const h = Math.max(1, opts.h);
      const fscx = w / 0.47; // JetBrains Mono "█" is 0.47em wide, 1em tall.
      const fscy = h;
      const tags: string[] = [];
      tags.push("\\an7");
      if (options.move) {
        const [x1, y1, x2, y2, t1, t2] = options.move;
        const dx = opts.x - options.x;
        const dy = opts.y - options.y;
        if (t1 === undefined || t2 === undefined) {
          tags.push(`\\move(${x1 + dx},${y1 + dy},${x2 + dx},${y2 + dy})`);
        } else {
          tags.push(`\\move(${x1 + dx},${y1 + dy},${x2 + dx},${y2 + dy},${t1},${t2})`);
        }
      } else {
        tags.push(`\\pos(${opts.x},${opts.y})`);
      }
      tags.push("\\fn" + MONO);
      tags.push("\\fs100");
      tags.push("\\b0\\i0");
      tags.push(`\\1c${rgbTag(opts.color)}`);
      tags.push(`\\1a${alphaTag(opts.opacity)}`);
      tags.push("\\bord0\\shad0");
      if (options.fadeIn || options.fadeOut) {
        tags.push(`\\fad(${Math.max(0, options.fadeIn ?? 0)},${Math.max(0, options.fadeOut ?? 0)})`);
      }
      if (options.scaleIn) {
        const from = options.scaleIn.from / 100;
        tags.push(`\\fscx${(fscx * from).toFixed(2)}\\fscy${(fscy * from).toFixed(2)}`);
        tags.push(
          `\\t(0,${Math.min(duration, options.scaleIn.durationMs)},\\fscx${fscx.toFixed(2)}\\fscy${fscy.toFixed(2)})`,
        );
      } else {
        tags.push(`\\fscx${fscx.toFixed(2)}\\fscy${fscy.toFixed(2)}`);
      }
      this.pushEvent(
        `Dialogue: ${opts.layer},${ts(start)},${ts(end)},Default,,0,0,0,,{${tags.join("")}}█`,
      );
    };

    const border = options.borderColor && (options.borderWidth ?? 0) > 0 ? options.borderWidth ?? 0 : 0;
    const layer = options.layer ?? 1;
    if (border > 0 && options.borderColor) {
      emitBlock({
        x: options.x - border,
        y: options.y - border,
        w: options.w + border * 2,
        h: options.h + border * 2,
        color: options.borderColor,
        opacity: options.borderOpacity ?? 1,
        layer,
      });
    }
    emitBlock({
      x: options.x,
      y: options.y,
      w: options.w,
      h: options.h,
      color: options.color,
      opacity: options.opacity ?? 1,
      layer: border > 0 ? layer + 1 : layer,
    });
  }

  build(): string {
    const header = [
      "[Script Info]",
      "ScriptType: v4.00+",
      `PlayResX: ${this.width}`,
      `PlayResY: ${this.height}`,
      "ScalableBorderAndShadow: yes",
      "WrapStyle: 2",
      "Collisions: Normal",
      "YCbCr Matrix: TV.709",
      "",
      "[V4+ Styles]",
      "Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding",
      `Style: Default,${SANS},40,${styleColor("#FFFFFF")},${styleColor("#FFFFFF")},${styleColor("#000000")},${styleColor("#000000", 0.5)},0,0,0,0,100,100,0,0,1,0,0,7,0,0,0,1`,
      "",
      "[Events]",
      "Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text",
    ];
    return `${header.join("\n")}\n${this.events.join("\n")}\n`;
  }
}

/* ------------------------------------------------------------------ */
/*  Shared phrase helpers                                              */
/* ------------------------------------------------------------------ */

interface ResolvedWord extends TimelinePhraseWord {
  clean: string;
}

interface PhraseContext {
  phrase: TimelinePhrase;
  index: number;
  total: number;
  startMs: number;
  endMs: number;
  words: ResolvedWord[];
  buf: AssBuilder;
  W: number;
  H: number;
  u: number;
  bg: string;
  fg: string;
  accent: string;
  displayFont: string;
  displayAdvance: number;
  typography: TypographySettings;
  phrases: readonly TimelinePhrase[];
  bufDuration: number;
  styleId: StyleId;
  styleName: string;
  projectName: string;
}

function getWords(phrase: TimelinePhrase, startMs: number, endMs: number): ResolvedWord[] {
  const raw = phrase.words && phrase.words.length > 0
    ? phrase.words
    : (phrase.caption.match(/\S+/g) ?? []).map((text, index, list) => ({
        text,
        startMs: startMs + ((endMs - startMs) * index) / list.length,
        endMs: startMs + ((endMs - startMs) * (index + 1)) / list.length,
      }));
  return raw
    .map((word) => ({
      ...word,
      clean: word.text.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, ""),
      startMs: clamp(Math.round(word.startMs), startMs, endMs),
      endMs: clamp(Math.round(word.endMs), startMs, endMs),
    }))
    .filter((word) => word.clean.length > 0);
}

/** Build raw ASS caption markup with highlighted words. */
function captionMarkup(
  text: string,
  emphasis: readonly string[],
  baseColor: string,
  highlightTag: string,
  resetTag: string,
  options?: { uppercase?: boolean },
): string {
  const keys = new Set(emphasis.map(tokenKey).filter(Boolean));
  const tokens = sanitizeText(text).split(/\s+/).filter(Boolean);
  const result = tokens.map((token) => {
    const key = tokenKey(token);
    const display = options?.uppercase ? token.toUpperCase() : token;
    return keys.has(key) ? `${highlightTag}${escapeText(display)}${resetTag}` : escapeText(display);
  });
  return result.join(" ");
}

function highlightTag(font: string, size: number, color: string, italic = false, bold = true): string {
  return `{\\fn${font}\\fs${Math.round(size)}\\b${bold ? 1 : 0}\\i${italic ? 1 : 0}\\1c${rgbTag(color)}\\1a&H00&}`;
}

function resetTag(font: string, size: number, color: string, italic = false, bold = true): string {
  return `{\\fn${font}\\fs${Math.round(size)}\\b${bold ? 1 : 0}\\i${italic ? 1 : 0}\\1c${rgbTag(color)}\\1a&H00&}`;
}

function context(
  base: Omit<PhraseContext, "startMs" | "endMs" | "words" | "index" | "total">,
): PhraseContext | null {
  const index = base.phrases.findIndex((item) => item.id === base.phrase.id);
  const phrase = base.phrase;
  const startMs = clamp(Math.round(phrase.startMs), 0, Number.MAX_SAFE_INTEGER);
  const endMs = Math.max(startMs + 80, Math.round(phrase.endMs));
  if (endMs <= startMs) return null;
  return {
    ...base,
    index: Math.max(0, index),
    total: base.phrases.length,
    startMs,
    endMs,
    words: getWords(phrase, startMs, endMs),
  };
}

/* ------------------------------------------------------------------ */
/*  Billboard                                                          */
/* ------------------------------------------------------------------ */

function renderBillboard(ctx: PhraseContext): void {
  const { buf, W, H, u, bg, fg, accent, phrase, startMs, endMs, total, index, typography } = ctx;
  const dur = endMs - startMs;
  const isLight = parseHex(fg).r > 180 && parseHex(bg).r > 160;
  const ink = isLight ? bg : "#120b08";

  // Very light room tint + warm glow disc centred behind the display word.
  buf.shape({
    startMs: 0,
    endMs: ctx.bufDuration,
    x: 0,
    y: 0,
    w: W,
    h: H,
    color: ink,
    opacity: isLight ? 0.06 : 0.14,
    layer: 0,
  });
  buf.shape({
    startMs,
    endMs,
    x: 0,
    y: H * 0.29 - 130 * u,
    w: W,
    h: 260 * u,
    color: accent,
    opacity: 0.1,
    layer: 0,
    fadeIn: 260,
    fadeOut: 200,
  });

  const word = (typography.uppercase ? phrase.word : phrase.word).trim() || "Zetta";
  const displayWord = typography.uppercase ? word.toUpperCase() : word;
  const maxWidth = W - 120 * u;
  const baseSize = Math.min(H * 0.21, 260 * u, 330 * u);
  const size = fitFontSize(displayWord, maxWidth, baseSize, ctx.displayAdvance, 70 * u) * typography.scale;
  const wordY = H * 0.29;

  // Acoustic plate line behind the giant word.
  buf.shape({
    startMs,
    endMs,
    x: W * 0.5 - (W - 160 * u) / 2,
    y: wordY + size * 0.52,
    w: W - 160 * u,
    h: 6 * u,
    radius: 3 * u,
    color: accent,
    opacity: 0.55,
    layer: 1,
    fadeIn: 180,
    fadeOut: 140,
  });

  // Outline echo offset to the lower right.
  buf.text({
    startMs: startMs + 40,
    endMs,
    text: displayWord,
    x: W / 2 + 8 * u,
    y: wordY + 9 * u,
    size,
    font: ctx.displayFont,
    color: accent,
    fillOpacity: 0,
    borderColor: accent,
    borderOpacity: 0.95,
    borderWidth: Math.max(2, 4 * u),
    layer: 2,
    fadeIn: 220,
    fadeOut: 130,
    move: [W / 2 + 8 * u, wordY + 26 * u, W / 2 + 8 * u, wordY + 9 * u, 0, 280],
  } as TextOptions);

  // Soft shadow word.
  buf.text({
    startMs,
    endMs,
    text: displayWord,
    x: W / 2 + 5 * u,
    y: wordY + 7 * u,
    size,
    font: ctx.displayFont,
    color: "#000000",
    opacity: 0.55,
    layer: 3,
    fadeIn: 150,
    fadeOut: 130,
    move: [W / 2 + 5 * u, wordY + 24 * u, W / 2 + 5 * u, wordY + 7 * u, 0, 260],
  });

  // Main giant word: slides up and settles.
  buf.text({
    startMs,
    endMs,
    text: displayWord,
    x: W / 2,
    y: wordY,
    size,
    font: ctx.displayFont,
    color: fg,
    layer: 4,
    fadeIn: 150,
    fadeOut: 130,
    spacing: -1.5 * u,
    scaleIn: { from: 114, durationMs: 280 },
    move: [W / 2, wordY + 24 * u, W / 2, wordY, 0, 280],
  });

  // Small lead line above the giant word.
  buf.text({
    startMs: startMs + 160,
    endMs,
    text: `${String(index + 1).padStart(2, "0")} / ${String(total).padStart(2, "0")}`,
    x: W / 2,
    y: wordY - size * 0.72,
    size: 22 * u,
    font: MONO,
    color: accent,
    opacity: 0.9,
    spacing: 3 * u,
    layer: 5,
    fadeIn: 180,
    fadeOut: 120,
  });

  // Caption plate.
  if (phrase.caption) {
    const caption = phrase.caption;
    const plateW = Math.min(W - 110 * u, Math.max(400 * u, caption.length * 25 * u + 120 * u));
    const plateH = 104 * u;
    const plateX = W / 2 - plateW / 2;
    const plateY = H * 0.82 - plateH / 2;
    const emphasize = phrase.emphasis?.length ? phrase.emphasis : [phrase.word];
    const captionSize = fitFontSize(caption, plateW - 100 * u, 42 * u, 0.53, 24 * u);
    const markup = captionMarkup(
      caption,
      emphasize,
      fg,
      highlightTag(SANS, captionSize, accent, false, true),
      resetTag(SANS, captionSize, fg, false, true),
      { uppercase: typography.uppercase },
    );
    buf.shape({
      startMs: startMs + 90,
      endMs: endMs - 30,
      x: plateX,
      y: plateY,
      w: plateW,
      h: plateH,
      radius: 26 * u,
      color: ink,
      opacity: 0.9,
      borderColor: accent,
      borderOpacity: 0.38,
      borderWidth: Math.max(1.5, 2 * u),
      layer: 6,
      fadeIn: 160,
      fadeOut: 110,
      move: [plateX, plateY + 28 * u, plateX, plateY, 0, 240],
    });
    buf.shape({
      startMs: startMs + 130,
      endMs: endMs - 50,
      x: plateX + 28 * u,
      y: plateY + plateH / 2 - 18 * u,
      w: 8 * u,
      h: 36 * u,
      radius: 4 * u,
      color: accent,
      layer: 7,
      fadeIn: 180,
      fadeOut: 110,
    });
    buf.text({
      startMs: startMs + 120,
      endMs: endMs - 40,
      text: markup,
      raw: true,
      x: W / 2 + 16 * u,
      y: plateY + plateH / 2,
      alignment: 5,
      size: captionSize,
      font: SANS,
      color: fg,
      bold: true,
      layer: 8,
      fadeIn: 160,
      fadeOut: 100,
      move: [W / 2 + 16 * u, plateY + plateH / 2 + 26 * u, W / 2 + 16 * u, plateY + plateH / 2, 0, 240],
    });
  }

  // Header lockup.
  buf.shape({
    startMs: 0,
    endMs: ctx.bufDuration,
    x: 56 * u,
    y: 54 * u,
    w: 14 * u,
    h: 14 * u,
    radius: 3 * u,
    color: accent,
    layer: 9,
  });
  buf.text({
    startMs: 0,
    endMs: ctx.bufDuration,
    text: "ZETTA / BILLBOARD",
    x: 84 * u,
    y: 62 * u,
    alignment: 4,
    size: 20 * u,
    font: MONO,
    color: fg,
    opacity: 0.78,
    spacing: 2 * u,
    layer: 9,
  });
  buf.text({
    startMs: 0,
    endMs: ctx.bufDuration,
    text: `REEL ${String(index + 1).padStart(2, "0")}`,
    x: W - 56 * u,
    y: 62 * u,
    alignment: 6,
    size: 20 * u,
    font: MONO,
    color: fg,
    opacity: 0.62,
    spacing: 2 * u,
    layer: 9,
  });

  // Progress track.
  const trackX = 56 * u;
  const trackW = W - 112 * u;
  buf.shape({
    startMs: 0,
    endMs: ctx.bufDuration,
    x: trackX,
    y: H - 62 * u,
    w: trackW,
    h: 4 * u,
    radius: 2 * u,
    color: fg,
    opacity: 0.2,
    layer: 9,
  });
  buf.shape({
    startMs,
    endMs,
    x: trackX,
    y: H - 64 * u,
    w: Math.max(8 * u, trackW * (endMs / Math.max(1, ctx.bufDuration))),
    h: 8 * u,
    radius: 4 * u,
    color: accent,
    layer: 10,
    fadeIn: 160,
  });
  void dur;
}

/* ------------------------------------------------------------------ */
/*  Eclipse                                                            */
/* ------------------------------------------------------------------ */

function renderEclipse(ctx: PhraseContext): void {
  const { buf, W, H, u, bg, fg, accent, phrase, startMs, endMs, total, index, typography } = ctx;
  const dur = endMs - startMs;
  const isLight = parseHex(bg).r > 170;
  const midnight = isLight ? shadeHex(accent, -0.82) : mixHex(bg, "#030614", 0.5);

  buf.shape({
    startMs: 0,
    endMs: ctx.bufDuration,
    x: 0,
    y: 0,
    w: W,
    h: H,
    color: midnight,
    opacity: 0.16,
    layer: 0,
  });
  buf.shape({
    startMs,
    endMs,
    x: 0,
    y: H * 0.265 - 140 * u,
    w: W,
    h: 280 * u,
    color: accent,
    opacity: 0.1,
    layer: 0,
    fadeIn: 200,
    fadeOut: 180,
  });

  const word = (typography.uppercase ? phrase.word.toUpperCase() : phrase.word) || "Eclipse";
  const maxWidth = W - 70 * u;
  const baseSize = Math.min(H * 0.18, 235 * u);
  const size = fitFontSize(word, maxWidth, baseSize, ctx.displayAdvance, 64 * u) * typography.scale;
  const wordY = H * 0.265;
  const drift = 24 * u;

  // Cobalt block out of which the big word slams.
  const wordWidth = Math.min(maxWidth, word.length * ctx.displayAdvance * size);
  const blockW = Math.min(W - 45 * u, wordWidth + 44 * u);
  buf.shape({
    startMs,
    endMs,
    x: W / 2 - blockW / 2,
    y: wordY - size * 0.54,
    w: blockW,
    h: size * 1.08,
    radius: 10 * u,
    color: accent,
    opacity: 0.14,
    borderColor: accent,
    borderOpacity: 0.45,
    borderWidth: 2 * u,
    layer: 1,
    fadeIn: 100,
    fadeOut: 120,
    move: [W / 2 - blockW / 2 - 40 * u, wordY - size * 0.54, W / 2 - blockW / 2, wordY - size * 0.54, 0, 180],
  });

  // Outline ghost below.
  buf.text({
    startMs,
    endMs,
    text: word,
    x: W / 2 + 5 * u,
    y: wordY + 7 * u,
    size,
    font: ctx.displayFont,
    color: midColor(accent),
    fillOpacity: 0,
    borderColor: accent,
    borderOpacity: 0.55,
    borderWidth: 3 * u,
    layer: 2,
    fadeIn: 100,
    fadeOut: 110,
    move: [W / 2 + 5 * u + drift, wordY + 7 * u, W / 2 + 5 * u - drift, wordY + 7 * u],
  });

  // Main cobalt word: slam, then slow marquee drift.
  buf.text({
    startMs,
    endMs,
    text: word,
    x: W / 2,
    y: wordY,
    size,
    font: ctx.displayFont,
    color: accent,
    shadowColor: "#02040e",
    shadowOpacity: 0.9,
    shadow: 9 * u,
    layer: 3,
    fadeIn: 70,
    fadeOut: 100,
    scaleIn: { from: 142, durationMs: 170 },
    move: [W / 2 + drift, wordY, W / 2 - drift, wordY],
  });

  // Counter above.
  buf.text({
    startMs: startMs + 120,
    endMs,
    text: `${String(index + 1).padStart(2, "0")} — ${String(total).padStart(2, "0")}`,
    x: W / 2,
    y: wordY - size * 0.73,
    size: 21 * u,
    font: MONO,
    color: fg,
    opacity: 0.76,
    spacing: 4 * u,
    layer: 4,
    fadeIn: 140,
    fadeOut: 100,
  });

  // Serif accent block.
  if (phrase.word) {
    const accentWord = typography.uppercase ? phrase.word : sentenceCase(phrase.word);
    const accentSize = Math.min(64 * u, H * 0.055);
    const accentFont = `${SERIF}`;
    const blockW = Math.min(W - 120 * u, Math.max(210 * u, accentWord.length * 0.45 * accentSize + 78 * u));
    const blockH = accentSize * 1.42;
    const blockX = 62 * u;
    const blockY = H * 0.64 - blockH / 2;
    const accentStart = Math.min(startMs + 170, Math.max(startMs, endMs - 380));
    const accentEnd = endMs - 30;
    if (accentEnd - accentStart > 120) {
      buf.shape({
        startMs: accentStart,
        endMs: accentEnd,
        x: blockX,
        y: blockY,
        w: blockW,
        h: blockH,
        radius: 12 * u,
        color: accent,
        layer: 5,
        fadeIn: 120,
        fadeOut: 100,
        move: [blockX - 70 * u, blockY, blockX, blockY, 0, 220],
      });
      buf.text({
        startMs: accentStart + 40,
        endMs: accentEnd,
        text: accentWord,
        x: blockX + blockW / 2,
        y: blockY + blockH / 2 - 2 * u,
        size: accentSize,
        font: accentFont,
        italic: true,
        color: midnight,
        layer: 6,
        fadeIn: 120,
        fadeOut: 100,
        move: [blockX + blockW / 2 - 70 * u, blockY + blockH / 2 - 2 * u, blockX + blockW / 2, blockY + blockH / 2 - 2 * u, 0, 220],
      });
    }
  }

  // Bottom caption plate with word-by-word pops.
  if (phrase.caption && ctx.words.length > 0) {
    const plateW = W - 96 * u;
    const plateH = 122 * u;
    const plateX = 48 * u;
    const plateY = H * 0.81 - plateH / 2;
    buf.shape({
      startMs: startMs + 40,
      endMs: endMs - 20,
      x: plateX,
      y: plateY,
      w: plateW,
      h: plateH,
      radius: 22 * u,
      color: mixHex(midnight, "#000000", 0.25),
      opacity: 0.92,
      borderColor: accent,
      borderOpacity: 0.55,
      borderWidth: 1.8 * u,
      layer: 7,
      fadeIn: 100,
      fadeOut: 90,
    });
    buf.shape({
      startMs: startMs + 40,
      endMs: endMs - 20,
      x: plateX + 22 * u,
      y: plateY + plateH - 4 * u,
      w: plateW - 44 * u,
      h: 4 * u,
      radius: 2 * u,
      color: accent,
      opacity: 0.85,
      layer: 8,
      fadeIn: 100,
      fadeOut: 90,
    });

    const chunks: ResolvedWord[][] = [];
    for (const word of ctx.words) {
      const last = chunks[chunks.length - 1];
      if (last && last.length < 2) last.push(word);
      else chunks.push([word]);
    }
    const captionSize = Math.min(46 * u, H * 0.047);
    const highlightWords = phrase.emphasis?.length ? phrase.emphasis : [phrase.word];
    chunks.forEach((chunk, chunkIndex) => {
      const chunkStart = Math.max(startMs + 50, chunk[0].startMs - 30);
      const next = chunks[chunkIndex + 1];
      const chunkEnd = next ? Math.max(chunkStart + 120, next[0].startMs - 30) : endMs - 20;
      const text = chunk.map((item) => item.text).join(" ");
      const markup = captionMarkup(
        text,
        highlightWords,
        fg,
        highlightTag(SANS, captionSize, accent, false, true),
        resetTag(SANS, captionSize, fg, false, true),
        { uppercase: true },
      );
      buf.text({
        startMs: chunkStart,
        endMs: chunkEnd,
        text: markup,
        raw: true,
        x: W / 2,
        y: plateY + plateH / 2,
        alignment: 5,
        size: captionSize,
        font: SANS,
        color: fg,
        bold: true,
        layer: 9,
        fadeIn: 60,
        fadeOut: 70,
        scaleIn: { from: 82, durationMs: 110 },
      });
    });
  }

  // Marquee ribbon above caption.
  const ribbonText = "ECLIPSE  /  CUT BY ZETTA  /  ";
  const ribbon = `${ribbonText}${ribbonText}${ribbonText}`;
  const ribbonY = H * 0.725;
  buf.text({
    startMs,
    endMs,
    text: ribbon,
    x: W / 2,
    y: ribbonY,
    size: 19 * u,
    font: MONO,
    color: accent,
    opacity: 0.8,
    spacing: 3 * u,
    layer: 4,
    fadeIn: 160,
    fadeOut: 100,
    move: [W * 0.25, ribbonY, -W * 0.15, ribbonY],
  });

  // Header pills.
  buf.shape({
    startMs: 0,
    endMs: ctx.bufDuration,
    x: 48 * u,
    y: 46 * u,
    w: 170 * u,
    h: 44 * u,
    radius: 22 * u,
    color: accent,
    layer: 10,
  });
  buf.text({
    startMs: 0,
    endMs: ctx.bufDuration,
    text: "ZETTA / ECLIPSE",
    x: 48 * u + 85 * u,
    y: 46 * u + 22 * u,
    alignment: 5,
    size: 18 * u,
    font: MONO,
    color: midnight,
    bold: true,
    spacing: 1.5 * u,
    layer: 11,
  });
  buf.text({
    startMs: 0,
    endMs: ctx.bufDuration,
    text: `RUSH ${String(index + 1).padStart(2, "0")}`,
    x: W - 48 * u,
    y: 68 * u,
    alignment: 6,
    size: 19 * u,
    font: MONO,
    color: fg,
    opacity: 0.7,
    spacing: 2 * u,
    layer: 11,
  });

  // Progress line.
  buf.shape({
    startMs: 0,
    endMs: ctx.bufDuration,
    x: 0,
    y: H - 26 * u,
    w: W,
    h: 3 * u,
    color: fg,
    opacity: 0.18,
    layer: 10,
  });
  buf.shape({
    startMs,
    endMs,
    x: 0,
    y: H - 28 * u,
    w: Math.max(10 * u, W * (endMs / Math.max(1, ctx.bufDuration))),
    h: 6 * u,
    color: accent,
    layer: 11,
    fadeIn: 100,
  });
  void dur;
}

function midColor(accent: string): string {
  return shadeHex(accent, -0.35);
}

/* ------------------------------------------------------------------ */
/*  Layercut                                                           */
/* ------------------------------------------------------------------ */

function renderLayercut(ctx: PhraseContext): void {
  const { buf, W, H, u, bg, fg, accent, phrase, startMs, endMs, total, index, typography, phrases } = ctx;
  const isLight = parseHex(bg).r > 160;
  const dark = isLight ? shadeHex(fg, -0.65) : mixHex(bg, "#05060a", 0.45);
  const panel = "#11130d";

  // Left index rail.
  buf.shape({
    startMs: 0,
    endMs: ctx.bufDuration,
    x: 0,
    y: 0,
    w: 64 * u,
    h: H,
    color: panel,
    opacity: 0.94,
    layer: 1,
  });
  buf.shape({
    startMs: 0,
    endMs: ctx.bufDuration,
    x: 58 * u,
    y: 0,
    w: 6 * u,
    h: H,
    color: accent,
    opacity: 0.95,
    layer: 2,
  });
  // Rail vertical progress + dots.
  for (let i = 0; i < Math.min(6, Math.max(3, total)); i += 1) {
    const y = H * 0.36 + i * 58 * u;
    const active = i <= Math.round((index / Math.max(1, total - 1)) * (Math.min(6, Math.max(3, total)) - 1));
    buf.shape({
      startMs: 0,
      endMs: ctx.bufDuration,
      x: 22 * u,
      y,
      w: 20 * u,
      h: 20 * u,
      radius: 10 * u,
      color: active ? accent : fg,
      opacity: active ? 1 : 0.28,
      layer: 3,
    });
  }
  buf.shape({
    startMs,
    endMs,
    x: 28 * u,
    y: H * 0.14,
    w: 8 * u,
    h: Math.max(20 * u, H * 0.2 * (endMs / Math.max(1, ctx.bufDuration))),
    radius: 4 * u,
    color: accent,
    layer: 3,
  });

  // Top header bar.
  buf.shape({
    startMs: 0,
    endMs: ctx.bufDuration,
    x: 64 * u,
    y: 0,
    w: W - 64 * u,
    h: 78 * u,
    color: dark,
    opacity: 0.82,
    layer: 1,
  });
  buf.shape({
    startMs: 0,
    endMs: ctx.bufDuration,
    x: 64 * u,
    y: 78 * u,
    w: W - 64 * u,
    h: 3 * u,
    color: accent,
    opacity: 0.6,
    layer: 2,
  });
  buf.text({
    startMs: 0,
    endMs: ctx.bufDuration,
    text: "ZETTA / LAYERCUT",
    x: 102 * u,
    y: 40 * u,
    alignment: 4,
    size: 20 * u,
    font: MONO,
    color: fg,
    spacing: 2.5 * u,
    layer: 3,
  });
  buf.text({
    startMs: 0,
    endMs: ctx.bufDuration,
    text: `LAYER ${String(index + 1).padStart(2, "0")} / ${String(total).padStart(2, "0")}`,
    x: W - 54 * u,
    y: 40 * u,
    alignment: 6,
    size: 20 * u,
    font: MONO,
    color: accent,
    spacing: 2 * u,
    layer: 3,
  });

  // Editor's index card: real phrase list from the current cut.
  const cardW = 310 * u;
  const cardX = W - cardW - 60 * u;
  const cardY = 112 * u;
  const maxRows = Math.min(4, Math.max(1, phrases.length));
  const rowH = 56 * u;
  const cardH = 72 * u + maxRows * rowH + 18 * u;
  buf.shape({
    startMs: 0,
    endMs: ctx.bufDuration,
    x: cardX,
    y: cardY,
    w: cardW,
    h: cardH,
    radius: 26 * u,
    color: panel,
    opacity: 0.86,
    borderColor: fg,
    borderOpacity: 0.14,
    borderWidth: 1.5 * u,
    layer: 4,
  });
  buf.text({
    startMs: 0,
    endMs: ctx.bufDuration,
    text: "IN THIS CUT",
    x: cardX + 28 * u,
    y: cardY + 36 * u,
    alignment: 4,
    size: 18 * u,
    font: MONO,
    color: accent,
    spacing: 2 * u,
    layer: 5,
  });
  for (let i = 0; i < maxRows; i += 1) {
    const item = phrases[i];
    const rowY = cardY + 72 * u + i * rowH + rowH / 2;
    const reached = i <= index;
    buf.shape({
      startMs: 0,
      endMs: ctx.bufDuration,
      x: cardX + 28 * u,
      y: rowY - 11 * u,
      w: 22 * u,
      h: 22 * u,
      radius: 6 * u,
      color: reached ? accent : fg,
      opacity: reached ? 1 : 0.2,
      layer: 5,
    });
    if (reached) {
      buf.shape({
        startMs: 0,
        endMs: ctx.bufDuration,
        x: cardX + 33 * u,
        y: rowY - 5 * u,
        w: 12 * u,
        h: 5 * u,
        radius: 2 * u,
        color: panel,
        layer: 6,
      });
    }
    const label = sanitizeText(item?.word ?? "").slice(0, 13).toUpperCase() || "CUT";
    buf.text({
      startMs: 0,
      endMs: ctx.bufDuration,
      text: `${String(i + 1).padStart(2, "0")}  ${label}`,
      x: cardX + 66 * u,
      y: rowY,
      alignment: 4,
      size: 20 * u,
      font: MONO,
      color: fg,
      opacity: reached ? 0.95 : 0.36,
      spacing: 1 * u,
      layer: 6,
    });
  }

  // Display word block over the upper left.
  const word = typography.uppercase ? (phrase.word || "Layer").toUpperCase() : sentenceCase(phrase.word || "Layer");
  const blockX = 108 * u;
  const blockW = W - blockX - 70 * u;
  const blockH = Math.min(230 * u, H * 0.18);
  const blockY = H * 0.3 - blockH / 2;
  const wordSize = fitFontSize(word, blockW - 70 * u, Math.min(blockH * 0.64, 185 * u), ctx.displayAdvance, 60 * u) * typography.scale;
  const wordWidth = Math.min(blockW - 70 * u, word.length * ctx.displayAdvance * wordSize);

  buf.shape({
    startMs: startMs + 30,
    endMs,
    x: blockX,
    y: blockY,
    w: Math.min(blockW, wordWidth + 120 * u),
    h: blockH,
    radius: 20 * u,
    color: panel,
    opacity: 0.76,
    layer: 5,
    fadeIn: 140,
    fadeOut: 120,
    move: [blockX - 46 * u, blockY, blockX, blockY, 0, 240],
  });
  buf.shape({
    startMs: startMs + 60,
    endMs,
    x: blockX + 32 * u,
    y: blockY + blockH - 26 * u,
    w: Math.min(blockW - 70 * u, wordWidth),
    h: 8 * u,
    radius: 4 * u,
    color: accent,
    layer: 6,
    fadeIn: 160,
    fadeOut: 120,
    move: [blockX + 32 * u - 46 * u, blockY + blockH - 26 * u, blockX + 32 * u, blockY + blockH - 26 * u, 0, 240],
  });
  buf.text({
    startMs: startMs + 20,
    endMs,
    text: word,
    x: blockX + 32 * u,
    y: blockY + blockH / 2 - 12 * u,
    alignment: 4,
    size: wordSize,
    font: ctx.displayFont,
    color: fg,
    layer: 7,
    fadeIn: 140,
    fadeOut: 120,
    move: [blockX + 32 * u - 46 * u, blockY + blockH / 2 - 12 * u, blockX + 32 * u, blockY + blockH / 2 - 12 * u, 0, 240],
  });

  // Tiny eyebrow above display block.
  buf.text({
    startMs: startMs + 80,
    endMs,
    text: `INSIGHT ${String(index + 1).padStart(2, "0")}`,
    x: blockX + 4 * u,
    y: blockY - 24 * u,
    alignment: 4,
    size: 19 * u,
    font: MONO,
    color: accent,
    spacing: 2.5 * u,
    layer: 7,
    fadeIn: 160,
    fadeOut: 100,
  });

  // Bottom glass caption card.
  if (phrase.caption) {
    const glassX = 104 * u;
    const glassW = W - glassX - 62 * u;
    const glassH = 152 * u;
    const glassY = H * 0.78;
    const emphasize = phrase.emphasis?.length ? phrase.emphasis : [phrase.word];
    const captionSize = fitFontSize(phrase.caption, glassW - 110 * u, 43 * u, 0.51, 24 * u);
    const caption = typography.uppercase ? phrase.caption.toUpperCase() : sentenceCase(phrase.caption);
    const markup = captionMarkup(
      caption,
      emphasize,
      fg,
      highlightTag(SERIF, captionSize * 1.26, accent, true, false),
      resetTag(SANS, captionSize, fg, false, true),
    );

    buf.shape({
      startMs: startMs + 90,
      endMs: endMs - 20,
      x: glassX,
      y: glassY,
      w: glassW,
      h: glassH,
      radius: 28 * u,
      color: panel,
      opacity: 0.88,
      borderColor: fg,
      borderOpacity: 0.14,
      borderWidth: 1.5 * u,
      layer: 8,
      fadeIn: 160,
      fadeOut: 110,
      move: [glassX, glassY + 40 * u, glassX, glassY, 0, 260],
    });
    buf.shape({
      startMs: startMs + 100,
      endMs: endMs - 20,
      x: glassX + 18 * u,
      y: glassY + 26 * u,
      w: 8 * u,
      h: glassH - 52 * u,
      radius: 4 * u,
      color: accent,
      layer: 9,
      fadeIn: 170,
      fadeOut: 110,
      move: [glassX + 18 * u, glassY + 26 * u + 40 * u, glassX + 18 * u, glassY + 26 * u, 0, 260],
    });
    buf.text({
      startMs: startMs + 130,
      endMs: endMs - 30,
      text: markup,
      raw: true,
      x: glassX + 58 * u,
      y: glassY + glassH / 2,
      alignment: 4,
      size: captionSize,
      font: SANS,
      color: fg,
      bold: true,
      layer: 10,
      fadeIn: 160,
      fadeOut: 110,
      move: [glassX + 58 * u, glassY + glassH / 2 + 40 * u, glassX + 58 * u, glassY + glassH / 2, 0, 260],
    });
    buf.text({
      startMs: startMs + 140,
      endMs: endMs - 40,
      text: `SOURCE ${String(index + 1).padStart(2, "0")}`,
      x: glassX + 58 * u,
      y: glassY + 34 * u,
      alignment: 4,
      size: 16 * u,
      font: MONO,
      color: fg,
      opacity: 0.48,
      spacing: 2 * u,
      layer: 10,
      fadeIn: 160,
      fadeOut: 100,
    });
  }

  // Footer progress bar.
  buf.shape({
    startMs: 0,
    endMs: ctx.bufDuration,
    x: 64 * u,
    y: H - 26 * u,
    w: W - 64 * u,
    h: 4 * u,
    color: fg,
    opacity: 0.18,
    layer: 9,
  });
  buf.shape({
    startMs,
    endMs,
    x: 64 * u,
    y: H - 30 * u,
    w: Math.max(10 * u, (W - 64 * u) * (endMs / Math.max(1, ctx.bufDuration))),
    h: 10 * u,
    color: accent,
    layer: 10,
    fadeIn: 120,
  });
}

/* ------------------------------------------------------------------ */
/*  Afterglow                                                          */
/* ------------------------------------------------------------------ */

function renderAfterglow(ctx: PhraseContext): void {
  const { buf, W, H, u, bg, fg, accent, phrase, startMs, endMs, total, index, typography } = ctx;
  const dur = endMs - startMs;
  const isQuotePhrase = index % 2 === 0;
  const liveStart = isQuotePhrase ? Math.min(endMs, Math.max(startMs + 300, startMs + Math.min(1250 * u, dur * 0.46))) : startMs;

  // Film tint + top/bottom soft bands.
  buf.shape({
    startMs: 0,
    endMs: ctx.bufDuration,
    x: 0,
    y: 0,
    w: W,
    h: H,
    color: bg,
    opacity: 0.08,
    layer: 0,
  });
  buf.shape({
    startMs: 0,
    endMs: ctx.bufDuration,
    x: 0,
    y: 0,
    w: W,
    h: 150 * u,
    color: bg,
    opacity: 0.5,
    layer: 0,
  });
  buf.shape({
    startMs: 0,
    endMs: ctx.bufDuration,
    x: 0,
    y: H - 200 * u,
    w: W,
    h: 200 * u,
    color: bg,
    opacity: 0.55,
    layer: 0,
  });

  // Header lockup visible on live footage.
  buf.text({
    startMs: 0,
    endMs: ctx.bufDuration,
    text: "AFTERGLOW",
    x: 54 * u,
    y: 62 * u,
    alignment: 4,
    size: 20 * u,
    font: MONO,
    color: fg,
    opacity: 0.76,
    spacing: 3.5 * u,
    layer: 2,
  });
  buf.shape({
    startMs: 0,
    endMs: ctx.bufDuration,
    x: 54 * u,
    y: 88 * u,
    w: 64 * u,
    h: 3 * u,
    color: accent,
    opacity: 0.9,
    layer: 2,
  });
  buf.text({
    startMs: 0,
    endMs: ctx.bufDuration,
    text: `${String(index + 1).padStart(2, "0")} / ${String(total).padStart(2, "0")}`,
    x: W - 54 * u,
    y: 62 * u,
    alignment: 6,
    size: 20 * u,
    font: MONO,
    color: fg,
    opacity: 0.58,
    spacing: 2 * u,
    layer: 2,
  });

  // Full-frame pull-quote scenes on alternate phrases.
  if (isQuotePhrase && phrase.caption) {
    const quoteEnd = liveStart + 60;
    const quoteDur = quoteEnd - startMs;
    if (quoteDur >= 360) {
      const cardBg = mixHex(bg, "#000000", 0.16);
      buf.shape({
        startMs,
        endMs: quoteEnd,
        x: 0,
        y: 0,
        w: W,
        h: H,
        color: cardBg,
        layer: 8,
        fadeIn: 240,
        fadeOut: 300,
      });
      buf.shape({
        startMs,
        endMs: quoteEnd,
        x: W * 0.56,
        y: H * 0.62,
        w: W * 0.44,
        h: H * 0.28,
        color: accent,
        opacity: 0.1,
        layer: 9,
        fadeIn: 280,
        fadeOut: 300,
      });
      buf.shape({
        startMs,
        endMs: quoteEnd,
        x: W * 0.12,
        y: H * 0.18,
        w: 74 * u,
        h: 3 * u,
        color: accent,
        opacity: 0.95,
        layer: 10,
        fadeIn: 240,
        fadeOut: 280,
      });
      buf.text({
        startMs: startMs + 80,
        endMs: quoteEnd,
        text: `A THOUGHT  /  ${String(index + 1).padStart(2, "0")}`,
        x: W * 0.12,
        y: H * 0.18 - 32 * u,
        alignment: 4,
        size: 20 * u,
        font: MONO,
        color: accent,
        spacing: 2.5 * u,
        layer: 10,
        fadeIn: 260,
        fadeOut: 280,
      });

      const displayCaption = typography.uppercase
        ? sentenceCase(phrase.caption).toUpperCase()
        : sentenceCase(phrase.caption);
      const words = displayCaption.split(/\s+/);
      const maxChars = words.length <= 4 ? 16 : words.length <= 9 ? 18 : 22;
      const lines = wrapText(displayCaption, maxChars);
      const longest = lines.reduce((best, line) => (line.length > best.length ? line : best), "");
      const quoteSize = Math.min(
        104 * u,
        H * 0.062,
        (W - 250 * u) / Math.max(1, longest.length * 0.47),
      );
      const lineHeight = quoteSize * 1.06;
      const centerY = H * (lines.length > 2 ? 0.44 : 0.43);
      const emphasis = phrase.emphasis?.length ? phrase.emphasis : [phrase.word];
      const markup = lines
        .map((line) => {
          const keys = new Set(emphasis.map(tokenKey));
          return line
            .split(/\s+/)
            .map((token) => {
              const display = token;
              return keys.has(tokenKey(display))
                ? highlightTag(SERIF, quoteSize * 1.04, accent, true, false) +
                    escapeText(display) +
                    resetTag(SERIF, quoteSize, fg, false, false)
                : escapeText(display);
            })
            .join(" ");
        })
        .join("\\N");

      buf.text({
        startMs: startMs + 40,
        endMs: quoteEnd,
        text: markup,
        raw: true,
        x: W / 2,
        y: centerY,
        alignment: 5,
        size: quoteSize,
        font: SERIF,
        color: fg,
        layer: 11,
        fadeIn: 280,
        fadeOut: 300,
        move: [W / 2, centerY + 26 * u, W / 2, centerY + 8 * u, 0, Math.min(700, quoteDur)],
      });

      // Decorative serif quote mark and rule.
      buf.text({
        startMs: startMs + 60,
        endMs: quoteEnd,
        text: "“",
        x: W * 0.12 - 6 * u,
        y: H * 0.18 + 96 * u,
        alignment: 4,
        size: 150 * u,
        font: SERIF,
        color: accent,
        opacity: 0.42,
        layer: 10,
        fadeIn: 260,
        fadeOut: 300,
      });
      buf.shape({
        startMs: startMs + 100,
        endMs: quoteEnd,
        x: W * 0.12,
        y: centerY + lines.length * lineHeight * 0.5 + 56 * u,
        w: 52 * u,
        h: 3 * u,
        color: accent,
        layer: 10,
        fadeIn: 280,
        fadeOut: 300,
      });
    }
  }

  // Live lower caption (after the quote card, or full phrase on live beats).
  const captionStart = isQuotePhrase ? liveStart - 40 : startMs + 40;
  const captionEnd = endMs - 20;
  if (phrase.caption && captionEnd - captionStart > 160) {
    const caption = typography.uppercase ? sentenceCase(phrase.caption).toUpperCase() : sentenceCase(phrase.caption);
    const lines = wrapText(caption, caption.length > 48 ? 36 : 32);
    const longest = lines.reduce((best, line) => (line.length > best.length ? line : best), "");
    const capSize = Math.min(46 * u, H * 0.05, (W - 160 * u) / Math.max(1, longest.length * 0.51));
    const emphasize = phrase.emphasis?.length ? phrase.emphasis : [phrase.word];
    const markup = lines
      .map((line) =>
        line
          .split(/\s+/)
          .map((token) => {
            if (emphasize.some((word) => tokenKey(word) === tokenKey(token))) {
              return (
                highlightTag(SERIF, capSize * 1.26, accent, true, false) +
                escapeText(token) +
                resetTag(SANS, capSize, fg, false, false)
              );
            }
            return escapeText(token);
          })
          .join(" "),
      )
      .join("\\N");
    const captionY = H * 0.82;

    buf.shape({
      startMs: captionStart,
      endMs: captionEnd,
      x: W * 0.5 - 36 * u,
      y: captionY - lines.length * capSize * 0.55 - 34 * u,
      w: 72 * u,
      h: 3 * u,
      color: accent,
      opacity: 0.9,
      layer: 5,
      fadeIn: 200,
      fadeOut: 180,
    });
    buf.text({
      startMs: captionStart,
      endMs: captionEnd,
      text: markup,
      raw: true,
      x: W / 2,
      y: captionY,
      alignment: 5,
      size: capSize,
      font: SANS,
      color: fg,
      layer: 6,
      fadeIn: 200,
      fadeOut: 180,
    });
  }

  // Hairline progress.
  buf.shape({
    startMs: 0,
    endMs: ctx.bufDuration,
    x: 54 * u,
    y: H - 58 * u,
    w: W - 108 * u,
    h: 2 * u,
    color: fg,
    opacity: 0.2,
    layer: 5,
  });
  buf.shape({
    startMs,
    endMs,
    x: 54 * u,
    y: H - 59 * u,
    w: Math.max(8 * u, (W - 108 * u) * (endMs / Math.max(1, ctx.bufDuration))),
    h: 4 * u,
    color: accent,
    layer: 6,
    fadeIn: 160,
  });
}

/* ------------------------------------------------------------------ */
/*  Gridlock                                                           */
/* ------------------------------------------------------------------ */

function renderGridlock(ctx: PhraseContext): void {
  const { buf, W, H, u, bg, fg, accent, phrase, startMs, endMs, total, index, typography } = ctx;
  const dark = parseHex(fg).r < 90 ? fg : "#11100e";
  const paper = parseHex(bg).r > 170 ? bg : "#efe9dc";
  const accentShade = accent;
  const topBar = 84 * u;
  const panelH = Math.min(338 * u, H * 0.27);
  const midH = 54 * u;
  const bottomH = Math.min(272 * u, H * 0.2);
  const panelSplit = W * 0.68;

  // Grid lines over the visible footage.
  const videoTop = topBar + panelH + midH;
  const videoBottom = H - bottomH;
  for (const fraction of [1 / 3, 2 / 3]) {
    buf.shape({
      startMs: 0,
      endMs: ctx.bufDuration,
      x: W * fraction,
      y: videoTop,
      w: 2.5 * u,
      h: Math.max(0, videoBottom - videoTop),
      color: dark,
      opacity: 0.35,
      layer: 1,
    });
  }
  for (const fraction of [0.36, 0.68]) {
    buf.shape({
      startMs: 0,
      endMs: ctx.bufDuration,
      x: 0,
      y: videoTop + (videoBottom - videoTop) * fraction,
      w: W,
      h: 2.5 * u,
      color: dark,
      opacity: 0.35,
      layer: 1,
    });
  }
  // Corner registration ticks.
  for (const [cx, cy] of [
    [18 * u, videoTop + 18 * u],
    [W - 44 * u, videoTop + 18 * u],
    [18 * u, videoBottom - 44 * u],
    [W - 44 * u, videoBottom - 44 * u],
  ]) {
    buf.shape({
      startMs: 0,
      endMs: ctx.bufDuration,
      x: cx,
      y: cy,
      w: 26 * u,
      h: 4 * u,
      color: accentShade,
      layer: 2,
    });
    buf.shape({
      startMs: 0,
      endMs: ctx.bufDuration,
      x: cx + 11 * u,
      y: cy - 11 * u,
      w: 4 * u,
      h: 26 * u,
      color: accentShade,
      layer: 2,
    });
  }

  // Top ink bar.
  buf.shape({
    startMs: 0,
    endMs: ctx.bufDuration,
    x: 0,
    y: 0,
    w: W,
    h: topBar,
    color: dark,
    layer: 3,
  });
  buf.shape({
    startMs: 0,
    endMs: ctx.bufDuration,
    x: 0,
    y: topBar,
    w: panelSplit,
    h: 4 * u,
    color: accentShade,
    layer: 4,
  });
  buf.text({
    startMs: 0,
    endMs: ctx.bufDuration,
    text: "ZETTA / GRIDLOCK",
    x: 40 * u,
    y: topBar / 2,
    alignment: 4,
    size: 22 * u,
    font: MONO,
    color: paper,
    bold: true,
    spacing: 2 * u,
    layer: 4,
  });
  buf.text({
    startMs: 0,
    endMs: ctx.bufDuration,
    text: `TAKE 01 — ${String(total).padStart(2, "0")} CELLS`,
    x: W - 40 * u,
    y: topBar / 2,
    alignment: 6,
    size: 19 * u,
    font: MONO,
    color: paper,
    opacity: 0.72,
    spacing: 1.5 * u,
    layer: 4,
  });

  // Headline panel: bone plate with condensed word snapping in.
  buf.shape({
    startMs: 0,
    endMs: ctx.bufDuration,
    x: 0,
    y: topBar,
    w: panelSplit,
    h: panelH,
    color: paper,
    layer: 3,
  });
  buf.shape({
    startMs: 0,
    endMs: ctx.bufDuration,
    x: panelSplit - 6 * u,
    y: topBar,
    w: 6 * u,
    h: panelH,
    color: dark,
    layer: 4,
  });
  buf.text({
    startMs: 0,
    endMs: ctx.bufDuration,
    text: "HEADLINE /",
    x: 38 * u,
    y: topBar + 31 * u,
    alignment: 4,
    size: 17 * u,
    font: MONO,
    color: accentShade,
    bold: true,
    spacing: 2 * u,
    layer: 5,
  });

  const word = (typography.uppercase ? phrase.word.toUpperCase() : phrase.word) || "Grid";
  const wordMaxW = panelSplit - 76 * u;
  const wordSize = fitFontSize(word, wordMaxW, Math.min(panelH * 0.58, 190 * u), ctx.displayAdvance, 58 * u) * typography.scale;
  const wordY = topBar + panelH * 0.58;
  buf.text({
    startMs,
    endMs,
    text: word,
    x: 38 * u,
    y: wordY,
    alignment: 4,
    size: wordSize,
    font: ctx.displayFont,
    color: dark,
    layer: 6,
    fadeIn: 50,
    fadeOut: 40,
    move: [10 * u, wordY, 38 * u, wordY, 0, 110],
  });
  buf.shape({
    startMs,
    endMs,
    x: 38 * u,
    y: topBar + panelH - 26 * u,
    w: Math.max(30 * u, Math.min(wordMaxW, word.length * ctx.displayAdvance * wordSize)),
    h: 7 * u,
    color: accentShade,
    layer: 5,
    fadeIn: 50,
    fadeOut: 40,
    move: [10 * u, topBar + panelH - 26 * u, 38 * u, topBar + panelH - 26 * u, 0, 110],
  });

  // Right index cell.
  buf.shape({
    startMs: 0,
    endMs: ctx.bufDuration,
    x: panelSplit,
    y: topBar,
    w: W - panelSplit,
    h: panelH,
    color: accentShade,
    layer: 3,
  });
  buf.text({
    startMs: 0,
    endMs: ctx.bufDuration,
    text: "CELL",
    x: panelSplit + 24 * u,
    y: topBar + 30 * u,
    alignment: 4,
    size: 17 * u,
    font: MONO,
    color: dark,
    bold: true,
    spacing: 2 * u,
    layer: 4,
  });
  buf.text({
    startMs,
    endMs,
    text: String(index + 1).padStart(2, "0"),
    x: panelSplit + (W - panelSplit) / 2,
    y: topBar + panelH * 0.54,
    alignment: 5,
    size: Math.min(panelH * 0.56, 168 * u),
    font: "Archivo Black",
    color: dark,
    layer: 5,
    fadeIn: 40,
    fadeOut: 40,
    scaleIn: { from: 128, durationMs: 120 },
  });
  buf.text({
    startMs: 0,
    endMs: ctx.bufDuration,
    text: `OF ${String(total).padStart(2, "0")}`,
    x: W - 24 * u,
    y: topBar + panelH - 28 * u,
    alignment: 6,
    size: 17 * u,
    font: MONO,
    color: dark,
    opacity: 0.8,
    spacing: 1.5 * u,
    layer: 5,
  });

  // Three metadata cells below the headline.
  const metaLabels = ["HOOK", "PROOF", "PAYOFF"];
  const activeMeta = Math.min(2, Math.floor((index / Math.max(1, total)) * 3));
  for (let i = 0; i < 3; i += 1) {
    const cellW = W / 3;
    const active = i === activeMeta;
    buf.shape({
      startMs: 0,
      endMs: ctx.bufDuration,
      x: cellW * i,
      y: topBar + panelH,
      w: cellW,
      h: midH,
      color: active ? dark : paper,
      borderColor: dark,
      borderWidth: 2 * u,
      layer: 4,
    });
    buf.text({
      startMs: 0,
      endMs: ctx.bufDuration,
      text: `${String(i + 1).padStart(2, "0")}  ${metaLabels[i]}`,
      x: cellW * i + cellW / 2,
      y: topBar + panelH + midH / 2,
      alignment: 5,
      size: 19 * u,
      font: MONO,
      color: active ? paper : dark,
      bold: active,
      spacing: 2 * u,
      layer: 5,
    });
  }

  // Bottom bone caption panel.
  const bottomY = H - bottomH;
  buf.shape({
    startMs: 0,
    endMs: ctx.bufDuration,
    x: 0,
    y: bottomY,
    w: W,
    h: bottomH,
    color: paper,
    layer: 6,
  });
  buf.shape({
    startMs: 0,
    endMs: ctx.bufDuration,
    x: 0,
    y: bottomY,
    w: W,
    h: 6 * u,
    color: dark,
    layer: 7,
  });
  buf.shape({
    startMs: 0,
    endMs: ctx.bufDuration,
    x: 0,
    y: bottomY + 6 * u,
    w: 18 * u,
    h: bottomH - 6 * u,
    color: accentShade,
    layer: 7,
  });
  buf.text({
    startMs: 0,
    endMs: ctx.bufDuration,
    text: `CAPTION ${String(index + 1).padStart(2, "0")} / ${String(total).padStart(2, "0")}`,
    x: 40 * u,
    y: bottomY + 36 * u,
    alignment: 4,
    size: 17 * u,
    font: MONO,
    color: dark,
    opacity: 0.66,
    spacing: 2 * u,
    layer: 8,
  });
  if (phrase.caption) {
    const emphasize = phrase.emphasis?.length ? phrase.emphasis : [phrase.word];
    const caption = typography.uppercase ? phrase.caption.toUpperCase() : sentenceCase(phrase.caption);
    const capSize = fitFontSize(caption, W - 96 * u, 52 * u, 0.52, 28 * u);
    const markup = captionMarkup(
      caption,
      emphasize,
      dark,
      highlightTag(SANS, capSize, accentShade, false, true),
      resetTag(SANS, capSize, dark, false, true),
    );
    buf.text({
      startMs,
      endMs,
      text: markup,
      raw: true,
      x: 40 * u,
      y: bottomY + bottomH * 0.54,
      alignment: 4,
      size: capSize,
      font: SANS,
      color: dark,
      bold: true,
      layer: 9,
      fadeIn: 40,
      fadeOut: 40,
      move: [24 * u, bottomY + bottomH * 0.54, 40 * u, bottomY + bottomH * 0.54, 0, 100],
    });
  }

  // Footnote row with tags + progress.
  buf.text({
    startMs: 0,
    endMs: ctx.bufDuration,
    text: "CUT / TYPE / GRADE / SOUND",
    x: 40 * u,
    y: bottomY + bottomH - 34 * u,
    alignment: 4,
    size: 16 * u,
    font: MONO,
    color: dark,
    opacity: 0.56,
    spacing: 1.5 * u,
    layer: 8,
  });
  buf.shape({
    startMs: 0,
    endMs: ctx.bufDuration,
    x: 40 * u,
    y: bottomY + bottomH - 18 * u,
    w: W - 80 * u,
    h: 3 * u,
    color: dark,
    opacity: 0.2,
    layer: 8,
  });
  buf.shape({
    startMs,
    endMs,
    x: 40 * u,
    y: bottomY + bottomH - 20 * u,
    w: Math.max(10 * u, (W - 80 * u) * (endMs / Math.max(1, ctx.bufDuration))),
    h: 7 * u,
    color: accentShade,
    layer: 9,
    fadeIn: 50,
  });
}

function renderStyle(ctx: PhraseContext): void {
  switch (ctx.styleId) {
    case "billboard":
      renderBillboard(ctx);
      break;
    case "eclipse":
      renderEclipse(ctx);
      break;
    case "layercut":
      renderLayercut(ctx);
      break;
    case "afterglow":
      renderAfterglow(ctx);
      break;
    case "gridlock":
      renderGridlock(ctx);
      break;
  }
}

/** Build the complete ASS overlay document for a render. */
export function buildAssOverlay(input: AssOverlayInput): string {
  const { width, height, durationMs, styleId, palette, phrases } = input;
  const u = Math.min(width, height) / 1080;
  const builder = new AssBuilder(width, height, durationMs);
  const display = FONT_MAP[input.typography.fontId] ?? FONT_MAP.anton;

  for (const phrase of phrases) {
    const ctx = context({
      phrase,
      phrases,
      buf: builder,
      bufDuration: durationMs,
      W: width,
      H: height,
      u,
      bg: palette.background,
      fg: palette.foreground,
      accent: palette.accent,
      displayFont: display.name,
      displayAdvance: display.advance,
      typography: input.typography,
      styleId,
      styleName: input.styleName,
      projectName: input.projectName,
    });
    if (!ctx) continue;
    renderStyle(ctx);
  }

  return builder.build();
}

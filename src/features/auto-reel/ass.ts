/**
 * Auto Reel motion-graphics overlay builder (pure ASS).
 *
 * Every visual in an Auto Reel plan is burned in with real bundled fonts and
 * vector drawings: editorial panels, kinetic typography, a speaker identity
 * lockup, an illustrative growth chart, an animated percentage gauge, a
 * cause stamp, quote typography, captions and branded wipes/transitions.
 */

import type {
  AutoReelBackdropVariant,
  AutoReelCaptionChunk,
  AutoReelCue,
  AutoReelPayoffKineticVisual,
  AutoReelPayoffQuoteVisual,
  AutoReelPlan,
  AutoReelProofStatVisual,
  AutoReelScene,
  AutoReelShot,
  AutoReelTheme,
  AutoReelTimedLine,
  AutoReelTransition,
  AutoReelVisual,
} from "./contracts";

const FONT_DISPLAY = "Anton";
const FONT_HEAVY = "Archivo Black";
const FONT_SANS = "Instrument Sans";
const FONT_SERIF = "Instrument Serif";
const FONT_MONO = "JetBrains Mono";

type HeaderStyle = "pill" | "dark" | "light";

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function hexToRgb(hex: string): { r: number; g: number; b: number } {
  const clean = hex.replace("#", "").trim();
  const full =
    clean.length === 3
      ? clean
          .split("")
          .map((c) => c + c)
          .join("")
      : clean.padEnd(6, "0").slice(0, 6);
  const value = Number.parseInt(full, 16);
  if (!Number.isFinite(value)) return { r: 255, g: 255, b: 255 };
  return { r: (value >> 16) & 255, g: (value >> 8) & 255, b: value & 255 };
}

function rgba(hex: string, opacity = 1): string {
  const { r, g, b } = hexToRgb(hex);
  const a = clamp(Math.round((1 - clamp(opacity, 0, 1)) * 255), 0, 255);
  const h = (n: number) => n.toString(16).padStart(2, "0").toUpperCase();
  return `&H${h(a)}${h(b)}${h(g)}${h(r)}&`;
}

function rgbInline(hex: string): string {
  const { r, g, b } = hexToRgb(hex);
  const h = (n: number) => n.toString(16).padStart(2, "0").toUpperCase();
  return `&H${h(b)}${h(g)}${h(r)}&`;
}

function alphaHex(opacity = 1): string {
  return clamp(Math.round((1 - clamp(opacity, 0, 1)) * 255), 0, 255)
    .toString(16)
    .padStart(2, "0")
    .toUpperCase();
}

function ts(ms: number): string {
  const cs = Math.max(0, Math.round(ms / 10));
  const h = Math.floor(cs / 360000);
  const m = Math.floor((cs % 360000) / 6000);
  const s = Math.floor((cs % 6000) / 100);
  const c = cs % 100;
  return `${h}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}.${String(c).padStart(2, "0")}`;
}

function escapeAss(text: string): string {
  return text.replace(/\\/g, "\\\\").replace(/\{/g, "\\{").replace(/\}/g, "\\}").replace(/\r?\n/g, "\\N");
}

function fitSize(text: string, maxWidth: number, maxSize: number, advance = 0.5, minSize = 18): number {
  const length = Math.max(1, Array.from(text).length);
  return Math.max(minSize, Math.min(maxSize, maxWidth / (length * advance)));
}

function estimateWidth(text: string, size: number, advance = 0.5, spacing = 0): number {
  const length = Math.max(1, Array.from(text).length);
  return length * size * advance + Math.max(0, length - 1) * spacing;
}

function circlePathAbs(cx: number, cy: number, r: number, steps = 48): string {
  const points: string[] = [];
  for (let i = 0; i < steps; i += 1) {
    const angle = (Math.PI * 2 * i) / steps;
    const x = cx + Math.cos(angle) * r;
    const y = cy + Math.sin(angle) * r;
    points.push(`${i === 0 ? "m" : "l"} ${x.toFixed(1)} ${y.toFixed(1)}`);
  }
  return `${points.join(" ")} l ${(cx + r).toFixed(1)} ${cy.toFixed(1)}`;
}

function ringSectorPathAbs(
  cx: number,
  cy: number,
  outerR: number,
  innerR: number,
  startDeg: number,
  endDeg: number,
): string {
  const sweep = endDeg - startDeg;
  if (Math.abs(sweep) < 0.05) return "";
  const steps = Math.max(8, Math.ceil(Math.abs(sweep) / 5));
  const outer: string[] = [];
  const inner: string[] = [];
  for (let i = 0; i <= steps; i += 1) {
    const t = i / steps;
    const angle = ((startDeg + sweep * t) * Math.PI) / 180;
    outer.push(
      `${i === 0 ? "m" : "l"} ${(cx + Math.cos(angle) * outerR).toFixed(1)} ${(cy + Math.sin(angle) * outerR).toFixed(1)}`,
    );
    const reverse = 1 - t;
    const innerAngle = ((startDeg + sweep * reverse) * Math.PI) / 180;
    inner.push(
      `l ${(cx + Math.cos(innerAngle) * innerR).toFixed(1)} ${(cy + Math.sin(innerAngle) * innerR).toFixed(1)}`,
    );
  }
  return `${outer.join(" ")} ${inner.join(" ")}`;
}

function rectPath(w: number, h: number): string {
  return `m 0 0 l ${w.toFixed(1)} 0 l ${w.toFixed(1)} ${h.toFixed(1)} l 0 ${h.toFixed(1)}`;
}

function barPath(w: number, h: number): string {
  return `m 0 ${(-h).toFixed(1)} l ${w.toFixed(1)} ${(-h).toFixed(1)} l ${w.toFixed(1)} 0 l 0 0`;
}

function polygonPath(points: [number, number][]): string {
  if (points.length === 0) return "";
  return points
    .map(([x, y], index) => `${index === 0 ? "m" : "l"} ${x.toFixed(1)} ${y.toFixed(1)}`)
    .join(" ");
}

function starPathAbs(cx: number, cy: number, outerR: number, innerR: number, points = 8): string {
  const coords: [number, number][] = [];
  for (let i = 0; i < points * 2; i += 1) {
    const angle = (Math.PI * i) / points - Math.PI / 2;
    const r = i % 2 === 0 ? outerR : innerR;
    coords.push([cx + Math.cos(angle) * r, cy + Math.sin(angle) * r]);
  }
  return polygonPath(coords);
}

function linePathAbs(x1: number, y1: number, x2: number, y2: number, width: number): string {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const len = Math.hypot(dx, dy) || 1;
  const nx = (-dy / len) * (width / 2);
  const ny = (dx / len) * (width / 2);
  return polygonPath([
    [x1 + nx, y1 + ny],
    [x2 + nx, y2 + ny],
    [x2 - nx, y2 - ny],
    [x1 - nx, y1 - ny],
  ]);
}

function arrowPaths(
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  shaftWidth: number,
  headWidth: number,
  headLength: number,
): string[] {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const len = Math.hypot(dx, dy) || 1;
  const ux = dx / len;
  const uy = dy / len;
  const px = -uy;
  const py = ux;
  const baseX = x2 - ux * headLength;
  const baseY = y2 - uy * headLength;
  const shaft = polygonPath([
    [x1 + px * (shaftWidth / 2), y1 + py * (shaftWidth / 2)],
    [baseX + px * (shaftWidth / 2), baseY + py * (shaftWidth / 2)],
    [baseX - px * (shaftWidth / 2), baseY - py * (shaftWidth / 2)],
    [x1 - px * (shaftWidth / 2), y1 - py * (shaftWidth / 2)],
  ]);
  const head = polygonPath([
    [x2, y2],
    [baseX + px * (headWidth / 2), baseY + py * (headWidth / 2)],
    [baseX - px * (headWidth / 2), baseY - py * (headWidth / 2)],
  ]);
  return [shaft, head];
}

interface TextOptions {
  startMs: number;
  endMs: number;
  text: string;
  x: number;
  y: number;
  align?: number;
  font?: string;
  size: number;
  color: string;
  opacity?: number;
  italic?: boolean;
  bold?: boolean;
  spacing?: number;
  layer?: number;
  fadeIn?: number;
  fadeOut?: number;
  enter?: {
    type: "fade" | "rise" | "pop" | "slideLeft" | "slideRight" | "stamp";
    durationMs?: number;
    distance?: number;
    fromScale?: number;
  };
  /** Preserve inline override tags (used by caption word highlighting). */
  raw?: boolean;
}

interface ShapeOptions {
  startMs: number;
  endMs: number;
  path: string;
  x: number;
  y: number;
  color: string;
  opacity?: number;
  layer?: number;
  fadeIn?: number;
  fadeOut?: number;
  move?: [number, number, number, number, number?, number?];
  slideFrom?: { dx?: number; dy?: number; durationMs?: number };
  scaleFromX?: number;
  scaleFromY?: number;
  scaleDurationMs?: number;
  scaleXOnly?: boolean;
}

class AssDoc {
  readonly events: string[] = [];
  constructor(
    readonly width: number,
    readonly height: number,
    readonly durationMs: number,
  ) {}

  private bounds(startMs: number, endMs: number): [number, number] | null {
    const start = clamp(Math.round(startMs), 0, this.durationMs);
    const end = clamp(Math.round(endMs), 0, this.durationMs);
    if (end - start < 35) return null;
    return [start, end];
  }

  private push(layer: number, startMs: number, endMs: number, text: string): void {
    this.events.push(
      `Dialogue: ${layer},${ts(startMs)},${ts(endMs)},Default,,0,0,0,,${text}`,
    );
  }

  addText(options: TextOptions): void {
    const bounds = this.bounds(options.startMs, options.endMs);
    if (!bounds || !options.text.trim()) return;
    const [start, end] = bounds;
    const duration = end - start;
    const font = options.font ?? FONT_SANS;
    const enter = options.enter;
    const tags: string[] = [];
    tags.push(`\\an${options.align ?? 7}`);
    let fadeIn = options.fadeIn ?? 0;
    let fadeOut = options.fadeOut ?? 0;
    let useMove = false;
    if (enter?.type === "rise" || enter?.type === "slideLeft" || enter?.type === "slideRight") {
      const dur = Math.min(duration, enter.durationMs ?? 360);
      const distance = enter.distance ?? (enter.type === "rise" ? 28 : 46);
      if (enter.type === "rise") {
        tags.push(`\\move(${options.x},${options.y + distance},${options.x},${options.y},0,${dur})`);
      } else if (enter.type === "slideLeft") {
        tags.push(`\\move(${options.x + distance},${options.y},${options.x},${options.y},0,${dur})`);
      } else {
        tags.push(`\\move(${options.x - distance},${options.y},${options.x},${options.y},0,${dur})`);
      }
      useMove = true;
      fadeIn = Math.max(fadeIn, Math.round(dur * 0.65));
    } else {
      tags.push(`\\pos(${options.x},${options.y})`);
    }
    tags.push(`\\fn${font}`);
    tags.push(`\\fs${Math.round(options.size)}`);
    tags.push(`\\b${options.bold ? 1 : 0}`);
    tags.push(`\\i${options.italic ? 1 : 0}`);
    tags.push(`\\1c${rgbInline(options.color)}`);
    tags.push(`\\1a&H${alphaHex(options.opacity ?? 1)}&`);
    tags.push("\\bord0\\shad0");
    if (options.spacing) tags.push(`\\fsp${options.spacing}`);
    if (enter?.type === "pop") {
      const dur = Math.min(duration, enter.durationMs ?? 260);
      const from = enter.fromScale ?? 78;
      tags.push(`\\fscx${from}\\fscy${from}`);
      tags.push(`\\t(0,${dur},\\fscx100\\fscy100)`);
      fadeIn = Math.max(fadeIn, Math.round(dur * 0.55));
    } else if (enter?.type === "stamp") {
      const dur = Math.min(duration, enter.durationMs ?? 180);
      const from = enter.fromScale ?? 140;
      tags.push(`\\fscx${from}\\fscy${from}`);
      tags.push(`\\t(0,${dur},\\fscx100\\fscy100)`);
      fadeIn = Math.max(fadeIn, 40);
    }
    if (fadeIn > 0 || fadeOut > 0) tags.push(`\\fad(${Math.round(fadeIn)},${Math.round(fadeOut)})`);
    void useMove;
    this.push(options.layer ?? 6, start, end, `{${tags.join("")}}${options.raw ? options.text : escapeAss(options.text)}`);
  }

  addShape(options: ShapeOptions): void {
    const bounds = this.bounds(options.startMs, options.endMs);
    if (!bounds || !options.path) return;
    const [start, end] = bounds;
    const duration = end - start;
    const tags: string[] = ["\\an7"];
    if (options.move) {
      const [x1, y1, x2, y2, t1, t2] = options.move;
      if (t1 === undefined || t2 === undefined) {
        tags.push(`\\move(${x1},${y1},${x2},${y2})`);
      } else {
        tags.push(`\\move(${x1},${y1},${x2},${y2},${Math.round(t1)},${Math.round(t2)})`);
      }
    } else if (options.slideFrom) {
      const dx = options.slideFrom.dx ?? 0;
      const dy = options.slideFrom.dy ?? 0;
      const dur = Math.min(duration, options.slideFrom.durationMs ?? 360);
      tags.push(`\\move(${options.x + dx},${options.y + dy},${options.x},${options.y},0,${dur})`);
    } else {
      tags.push(`\\pos(${options.x},${options.y})`);
    }
    tags.push("\\p1");
    tags.push(`\\1c${rgbInline(options.color)}`);
    tags.push(`\\1a&H${alphaHex(options.opacity ?? 1)}&`);
    tags.push("\\bord0\\shad0");
    if (options.scaleFromX !== undefined || options.scaleFromY !== undefined) {
      const fromX = options.scaleFromX ?? 100;
      const fromY = options.scaleFromY ?? 100;
      const dur = Math.min(duration, options.scaleDurationMs ?? 420);
      tags.push(`\\fscx${fromX}\\fscy${fromY}`);
      const targetX = options.scaleXOnly ? 100 : 100;
      tags.push(`\\t(0,${dur},\\fscx${targetX}\\fscy100)`);
    } else if (options.scaleXOnly) {
      const dur = Math.min(duration, options.scaleDurationMs ?? 420);
      tags.push(`\\fscx0\\fscy100`);
      tags.push(`\\t(0,${dur},\\fscx100\\fscy100)`);
    }
    const fadeIn = options.fadeIn ?? 0;
    const fadeOut = options.fadeOut ?? 0;
    if (fadeIn > 0 || fadeOut > 0) tags.push(`\\fad(${Math.round(fadeIn)},${Math.round(fadeOut)})`);
    this.push(options.layer ?? 3, start, end, `{${tags.join("")}}${options.path}{\\p0}`);
  }

  addRect(
    options: Omit<ShapeOptions, "path"> & {
      w: number;
      h: number;
    },
  ): void {
    const { w, h, ...rest } = options;
    this.addShape({ ...rest, path: rectPath(w, h) });
  }

  build(): string {
    const header = [
      "[Script Info]",
      "ScriptType: v4.00+",
      `PlayResX: ${this.width}`,
      `PlayResY: ${this.height}`,
      "WrapStyle: 2",
      "ScaledBorderAndShadow: yes",
      "Collisions: Normal",
      "YCbCr Matrix: TV.709",
      "",
      "[V4+ Styles]",
      "Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding",
      `Style: Default,${FONT_SANS},40,${rgba("#FFFFFF", 1)},${rgba("#FFFFFF", 1)},${rgba("#000000", 1)},${rgba("#000000", 1)},0,0,0,0,100,100,0,0,1,0,0,7,0,0,0,1`,
      "",
      "[Events]",
      "Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text",
      "",
    ];
    return `${header.join("\n")}${this.events.join("\n")}\n`;
  }
}

function colorKey(theme: AutoReelTheme, key: AutoReelTimedLine["color"] | undefined): string {
  switch (key) {
    case "paper":
      return theme.paper;
    case "accent":
      return theme.accent;
    case "accent2":
      return theme.accent2;
    case "accent3":
      return theme.accent3;
    case "ink":
    default:
      return theme.ink;
  }
}

function headerStyleFor(shot: AutoReelShot): HeaderStyle {
  if (shot.kind === "speaker-full") return "pill";
  const variant = shot.backdrop.variant;
  if (variant === "paper" || variant === "paper-grid" || variant === "coral" || variant === "coral-flat") {
    return "light";
  }
  return "dark";
}

function drawHeader(
  doc: AssDoc,
  shot: AutoReelShot,
  theme: AutoReelTheme,
  kicker: string,
  chapter: string,
): void {
  const start = shot.startMs;
  const end = shot.endMs;
  const style = headerStyleFor(shot);
  if (style === "pill") {
    const leftW = clamp(estimateWidth(kicker, 23, 0.62, 1.4) + 66, 176, 560);
    doc.addRect({
      startMs: start,
      endMs: end,
      x: 64,
      y: 204,
      w: leftW,
      h: 54,
      color: theme.ink,
      opacity: 0.9,
      layer: 7,
      fadeIn: 130,
    });
    doc.addRect({
      startMs: start,
      endMs: end,
      x: 64,
      y: 204,
      w: 7,
      h: 54,
      color: theme.accent,
      layer: 8,
      fadeIn: 130,
    });
    doc.addText({
      startMs: start,
      endMs: end,
      text: kicker,
      x: 88,
      y: 215,
      font: FONT_MONO,
      size: 23,
      color: theme.paper,
      spacing: 1.4,
      layer: 9,
      fadeIn: 150,
    });
    const rightW = clamp(estimateWidth(chapter, 22, 0.62, 1.1) + 42, 126, 300);
    doc.addRect({
      startMs: start,
      endMs: end,
      x: 1016 - rightW,
      y: 204,
      w: rightW,
      h: 54,
      color: theme.ink,
      opacity: 0.72,
      layer: 7,
      fadeIn: 150,
    });
    doc.addText({
      startMs: start,
      endMs: end,
      text: chapter,
      x: 996,
      y: 216,
      align: 9,
      font: FONT_MONO,
      size: 22,
      color: theme.paper,
      spacing: 1.1,
      layer: 9,
      fadeIn: 150,
    });
    return;
  }
  const dark = style === "dark";
  const fg = dark ? theme.paper : theme.ink;
  doc.addRect({
    startMs: start,
    endMs: end,
    x: 72,
    y: 218,
    w: 12,
    h: 12,
    color: theme.accent,
    layer: 8,
    fadeIn: 120,
  });
  doc.addText({
    startMs: start,
    endMs: end,
    text: kicker,
    x: 96,
    y: 211,
    font: FONT_MONO,
    size: 24,
    color: theme.accent,
    spacing: 1.8,
    layer: 9,
    fadeIn: 150,
  });
  doc.addText({
    startMs: start,
    endMs: end,
    text: chapter,
    x: 1008,
    y: 213,
    align: 9,
    font: FONT_MONO,
    size: 22,
    color: fg,
    opacity: 0.75,
    spacing: 1.2,
    layer: 9,
    fadeIn: 150,
  });
  doc.addRect({
    startMs: start,
    endMs: end,
    x: 72,
    y: 272,
    w: 936,
    h: 2,
    color: fg,
    opacity: 0.22,
    layer: 5,
    fadeIn: 180,
  });
}

function drawCardFrame(
  doc: AssDoc,
  rect: { x: number; y: number; w: number; h: number },
  theme: AutoReelTheme,
  options: { color?: string; thin?: string; cornerColor?: string; startMs: number; endMs: number; fadeIn?: number },
): void {
  const border = options.color ?? theme.accent;
  const thin = options.thin ?? theme.paper;
  const corner = options.cornerColor ?? theme.accent2;
  const s = options.startMs;
  const e = options.endMs;
  const fade = options.fadeIn ?? 140;
  const layer = 10;
  // Full frame 6px, with an inner hairline.
  doc.addRect({ startMs: s, endMs: e, x: rect.x - 6, y: rect.y - 6, w: rect.w + 12, h: 6, color: border, layer, fadeIn: fade });
  doc.addRect({ startMs: s, endMs: e, x: rect.x - 6, y: rect.y + rect.h, w: rect.w + 12, h: 6, color: border, layer, fadeIn: fade });
  doc.addRect({ startMs: s, endMs: e, x: rect.x - 6, y: rect.y - 6, w: 6, h: rect.h + 12, color: border, layer, fadeIn: fade });
  doc.addRect({ startMs: s, endMs: e, x: rect.x + rect.w, y: rect.y - 6, w: 6, h: rect.h + 12, color: border, layer, fadeIn: fade });
  // Corner ticks extend outward like a contact sheet crop mark.
  const tick = 42;
  doc.addRect({ startMs: s, endMs: e, x: rect.x - 22, y: rect.y - 22, w: tick, h: 8, color: corner, layer: layer + 1, fadeIn: fade });
  doc.addRect({ startMs: s, endMs: e, x: rect.x - 22, y: rect.y - 22, w: 8, h: tick, color: corner, layer: layer + 1, fadeIn: fade });
  doc.addRect({ startMs: s, endMs: e, x: rect.x + rect.w - tick + 22, y: rect.y + rect.h + 14, w: tick, h: 8, color: corner, layer: layer + 1, fadeIn: fade });
  doc.addRect({ startMs: s, endMs: e, x: rect.x + rect.w + 14, y: rect.y + rect.h - tick + 22, w: 8, h: tick, color: corner, layer: layer + 1, fadeIn: fade });
  doc.addRect({
    startMs: s + 120,
    endMs: e,
    x: rect.x,
    y: rect.y,
    w: rect.w,
    h: 1,
    color: thin,
    opacity: 0.35,
    layer: layer + 1,
    fadeIn: 220,
  });
}

function drawHookPanel(doc: AssDoc, shot: AutoReelShot, theme: AutoReelTheme): void {
  const visual = shot.visual;
  if (visual.layout !== "hook-panel") return;
  drawHeader(doc, shot, theme, visual.kicker, visual.chapter);
  const panelStart = Math.max(shot.startMs, visual.panelAtMs);
  const panelX = 0;
  const panelY = 980;
  const panelW = 1080;
  const panelH = 660;
  doc.addShape({
    startMs: panelStart,
    endMs: shot.endMs,
    path: rectPath(panelW, panelH),
    x: panelX,
    y: panelY,
    color: theme.paper,
    layer: 3,
    slideFrom: { dy: 280, durationMs: 440 },
    fadeIn: 120,
  });
  // Top accent rule sweeps from left.
  doc.addShape({
    startMs: Math.max(shot.startMs, visual.accentBarAtMs),
    endMs: shot.endMs,
    path: rectPath(panelW, 14),
    x: 0,
    y: panelY,
    color: theme.accent,
    layer: 4,
    scaleXOnly: true,
    scaleDurationMs: 520,
  });
  // Panel label.
  doc.addText({
    startMs: panelStart + 120,
    endMs: shot.endMs,
    text: visual.panelLabel,
    x: 72,
    y: 1008,
    font: FONT_MONO,
    size: 24,
    color: theme.accent,
    spacing: 1.7,
    layer: 7,
    fadeIn: 180,
  });
  doc.addText({
    startMs: panelStart + 120,
    endMs: shot.endMs,
    text: "AUTO REEL",
    x: 1008,
    y: 1010,
    align: 9,
    font: FONT_MONO,
    size: 20,
    color: theme.ink,
    opacity: 0.55,
    spacing: 1.4,
    layer: 7,
    fadeIn: 200,
  });
  // Kinetic lines, sized editorially rather than uniformly.
  const lines = visual.lines;
  const slots: { y: number; size: number; font: string; color: string; drop: number }[] = [
    { y: 1054, size: 146, font: FONT_DISPLAY, color: theme.ink, drop: 0 },
    { y: 1208, size: 76, font: FONT_HEAVY, color: theme.ink, drop: 0 },
    { y: 1296, size: 116, font: FONT_DISPLAY, color: theme.accent, drop: 0 },
  ];
  lines.slice(0, 3).forEach((line, index) => {
    const slot = slots[index] ?? slots[slots.length - 1];
    const maxW = 936;
    const fitted = fitSize(line.text, maxW, slot.size, slot.font === FONT_HEAVY ? 0.67 : 0.46);
    const color = index === lines.length - 1 ? theme.accent : slot.color;
    doc.addText({
      startMs: Math.max(shot.startMs, line.atMs),
      endMs: shot.endMs,
      text: line.text,
      x: 72,
      y: slot.y,
      font: slot.font,
      size: fitted,
      color,
      layer: 8,
      enter: {
        type: index === 0 ? "rise" : index === 1 ? "slideLeft" : "stamp",
        durationMs: index === 0 ? 340 : index === 1 ? 360 : 220,
        distance: 34,
        fromScale: index === 2 ? 132 : undefined,
      },
    });
  });
  // Small pointer/asterisk motif inside the panel once the thought develops.
  const motifAt = Math.max(shot.startMs, visual.motifAtMs);
  const star = starPathAbs(956, 1104, 32, 12, 8);
  doc.addShape({
    startMs: motifAt,
    endMs: shot.endMs,
    path: star,
    x: 0,
    y: 0,
    color: theme.accent,
    layer: 8,
    fadeIn: 220,
  });
  // Underline block behind "BEST"-like last line is intentionally omitted to
  // keep copy readable; the colour change carries the emphasis.
}

function drawIdentityCard(doc: AssDoc, shot: AutoReelShot, theme: AutoReelTheme): void {
  const visual = shot.visual;
  if (visual.layout !== "identity-card") return;
  drawHeader(doc, shot, theme, visual.kicker, visual.chapter);
  const rect = visual.cardRect;
  drawCardFrame(doc, rect, theme, {
    startMs: Math.max(shot.startMs, visual.cardBorderAtMs),
    endMs: shot.endMs,
    color: theme.accent,
    cornerColor: theme.accent2,
  });
  const nameSize = fitSize(visual.name, 936, 218, 0.46);
  doc.addText({
    startMs: Math.max(shot.startMs, visual.nameAtMs),
    endMs: shot.endMs,
    text: visual.name,
    x: 72,
    y: 282,
    font: FONT_DISPLAY,
    size: nameSize,
    color: theme.paper,
    layer: 8,
    enter: { type: "stamp", durationMs: 220, fromScale: 114 },
  });
  doc.addRect({
    startMs: Math.max(shot.startMs, visual.nameAtMs + 240),
    endMs: shot.endMs,
    x: 72,
    y: 550,
    w: 936,
    h: 2,
    color: theme.paper,
    opacity: 0.26,
    layer: 5,
    scaleXOnly: true,
    scaleDurationMs: 480,
  });
  doc.addText({
    startMs: Math.max(shot.startMs, visual.memberAtMs),
    endMs: shot.endMs,
    text: visual.memberLabel,
    x: 72,
    y: 648,
    font: FONT_HEAVY,
    size: 40,
    color: theme.paper,
    layer: 8,
    enter: { type: "slideLeft", durationMs: 320, distance: 34 },
  });
  doc.addText({
    startMs: Math.max(shot.startMs, visual.affiliationAtMs - 180),
    endMs: shot.endMs,
    text: visual.affiliationLabel,
    x: 72,
    y: 712,
    font: FONT_MONO,
    size: 27,
    color: theme.accent3,
    spacing: 1.8,
    layer: 8,
    fadeIn: 180,
  });
  const affiliationSize = fitSize(visual.affiliation, 440, 170, 0.46);
  doc.addText({
    startMs: Math.max(shot.startMs, visual.affiliationAtMs),
    endMs: shot.endMs,
    text: visual.affiliation,
    x: 72,
    y: 754,
    font: FONT_DISPLAY,
    size: affiliationSize,
    color: theme.accent,
    layer: 8,
    enter: { type: "pop", durationMs: 300, fromScale: 82 },
  });
  // Duration badge.
  const badgeAt = Math.max(shot.startMs, visual.badgeAtMs);
  doc.addText({
    startMs: Math.max(shot.startMs, visual.badgeAtMs - 260),
    endMs: shot.endMs,
    text: "FROM THE LAST",
    x: 72,
    y: 1044,
    font: FONT_MONO,
    size: 25,
    color: theme.paper,
    opacity: 0.68,
    spacing: 1.6,
    layer: 8,
    fadeIn: 160,
  });
  const badgeW = clamp(estimateWidth(visual.badge, 48, 0.66, 0.5) + 72, 260, 430);
  doc.addShape({
    startMs: badgeAt,
    endMs: shot.endMs,
    path: rectPath(badgeW, 104),
    x: 72,
    y: 1090,
    color: theme.accent2,
    layer: 7,
    slideFrom: { dy: 26, durationMs: 260 },
    fadeIn: 80,
  });
  doc.addText({
    startMs: badgeAt + 30,
    endMs: shot.endMs,
    text: visual.badge,
    x: 104,
    y: 1113,
    font: FONT_HEAVY,
    size: 48,
    color: theme.ink,
    layer: 9,
    enter: { type: "pop", durationMs: 240, fromScale: 84 },
  });
  // Small vertical rhythm marks by the speaker card, acting as a section ruler
  // rather than random decoration.
  doc.addRect({
    startMs: Math.max(shot.startMs, visual.memberAtMs + 200),
    endMs: shot.endMs,
    x: 72,
    y: 1272,
    w: 5,
    h: 134,
    color: theme.accent2,
    opacity: 0.85,
    layer: 6,
    fadeIn: 250,
  });
  doc.addText({
    startMs: Math.max(shot.startMs, visual.badgeAtMs + 250),
    endMs: shot.endMs,
    text: "SPEAKER / PROFILE",
    x: 96,
    y: 1294,
    font: FONT_MONO,
    size: 22,
    color: theme.paper,
    opacity: 0.62,
    spacing: 1.6,
    layer: 8,
    fadeIn: 250,
  });
}

function drawGrowthChart(doc: AssDoc, shot: AutoReelShot, theme: AutoReelTheme): void {
  const visual = shot.visual;
  if (visual.layout !== "growth-chart") return;
  drawHeader(doc, shot, theme, visual.kicker, visual.chapter);
  const shotStart = shot.startMs;
  const title0 = visual.titleLines[0];
  const title1 = visual.titleLines[1];
  if (title0) {
    doc.addText({
      startMs: Math.max(shotStart, title0.atMs),
      endMs: shot.endMs,
      text: title0.text,
      x: 72,
      y: 292,
      font: FONT_SERIF,
      size: fitSize(title0.text, 760, 112, 0.42),
      color: theme.ink,
      italic: true,
      layer: 8,
      enter: { type: "rise", durationMs: 300, distance: 24 },
    });
  }
  if (title1) {
    doc.addText({
      startMs: Math.max(shotStart, title1.atMs),
      endMs: shot.endMs,
      text: title1.text,
      x: 72,
      y: 382,
      font: FONT_DISPLAY,
      size: fitSize(title1.text, 936, 150, 0.46),
      color: theme.ink,
      layer: 8,
      enter: { type: "slideLeft", durationMs: 320, distance: 40 },
    });
  }
  // Chart card with a coral offset shadow.
  doc.addRect({
    startMs: shotStart,
    endMs: shot.endMs,
    x: 88,
    y: 746,
    w: 936,
    h: 550,
    color: theme.accent,
    layer: 2,
    fadeIn: 120,
  });
  doc.addRect({
    startMs: shotStart,
    endMs: shot.endMs,
    x: 72,
    y: 730,
    w: 936,
    h: 550,
    color: theme.paper,
    layer: 3,
    fadeIn: 120,
  });
  // Card border.
  doc.addShape({ startMs: shotStart, endMs: shot.endMs, path: rectPath(936, 3), x: 72, y: 730, color: theme.ink, layer: 4, fadeIn: 120 });
  doc.addShape({ startMs: shotStart, endMs: shot.endMs, path: rectPath(936, 3), x: 72, y: 1277, color: theme.ink, layer: 4, fadeIn: 120 });
  doc.addShape({ startMs: shotStart, endMs: shot.endMs, path: rectPath(3, 550), x: 72, y: 730, color: theme.ink, layer: 4, fadeIn: 120 });
  doc.addShape({ startMs: shotStart, endMs: shot.endMs, path: rectPath(3, 550), x: 1005, y: 730, color: theme.ink, layer: 4, fadeIn: 120 });
  doc.addText({
    startMs: shotStart,
    endMs: shot.endMs,
    text: "ILLUSTRATIVE GROWTH TREND",
    x: 104,
    y: 756,
    font: FONT_MONO,
    size: 20,
    color: theme.ink,
    opacity: 0.62,
    spacing: 1.4,
    layer: 7,
    fadeIn: 160,
  });
  // Note pill.
  const noteW = clamp(estimateWidth(visual.note, 22, 0.62, 1.2) + 44, 190, 390);
  const noteAt = Math.max(shotStart, visual.noteAtMs);
  doc.addRect({
    startMs: noteAt,
    endMs: shot.endMs,
    x: 1008 - noteW,
    y: 744,
    w: noteW,
    h: 42,
    color: theme.accent3,
    layer: 6,
    slideFrom: { dx: 26, durationMs: 240 },
    fadeIn: 90,
  });
  doc.addText({
    startMs: noteAt,
    endMs: shot.endMs,
    text: visual.note,
    x: 1008 - noteW + 22,
    y: 753,
    font: FONT_MONO,
    size: 22,
    color: theme.ink,
    spacing: 1.2,
    layer: 8,
    enter: { type: "slideRight", durationMs: 260, distance: 20 },
  });
  // Grid lines.
  const baselineY = 1168;
  const gridYs = [900, 968, 1036, 1104];
  gridYs.forEach((y) => {
    doc.addShape({
      startMs: shotStart,
      endMs: shot.endMs,
      path: rectPath(872, 1.5),
      x: 104,
      y,
      color: theme.ink,
      opacity: 0.12,
      layer: 4,
      fadeIn: 180,
    });
  });
  doc.addShape({
    startMs: shotStart,
    endMs: shot.endMs,
    path: rectPath(872, 3),
    x: 104,
    y: baselineY,
    color: theme.ink,
    opacity: 0.7,
    layer: 4,
    fadeIn: 180,
  });
  // Series 0: coral bars rising one by one.
  const barHeights = [58, 88, 122, 160, 204, 242, 276, 306];
  const barStartX = 136;
  const barW = 36;
  const pitch = 54;
  const barsAt = Math.max(shot.startMs, visual.barsAtMs);
  barHeights.forEach((h, index) => {
    const start = Math.min(shot.endMs - 200, barsAt + index * 82);
    doc.addShape({
      startMs: start,
      endMs: shot.endMs,
      path: barPath(barW, h),
      x: barStartX + index * pitch,
      y: baselineY,
      color: theme.accent,
      layer: 6,
      scaleFromY: 0,
      scaleDurationMs: 440,
      fadeIn: 60,
    });
  });
  // Small label above the bars area.
  doc.addText({
    startMs: shotStart,
    endMs: shot.endMs,
    text: "1",
    x: 104,
    y: 878,
    font: FONT_MONO,
    size: 19,
    color: theme.ink,
    opacity: 0.45,
    layer: 7,
    fadeIn: 180,
  });
  // Series 1: ink line with accent dots on the right side of the plot.
  const linePoints: [number, number][] = [
    [596, 1128],
    [652, 1086],
    [708, 1046],
    [764, 1008],
    [820, 974],
    [876, 946],
    [930, 920],
  ];
  for (let i = 0; i < linePoints.length - 1; i += 1) {
    const [x1, y1] = linePoints[i];
    const [x2, y2] = linePoints[i + 1];
    const segmentStart = Math.min(shot.endMs - 180, barsAt + 260 + i * 96);
    doc.addShape({
      startMs: segmentStart,
      endMs: shot.endMs,
      path: linePathAbs(x1, y1, x2, y2, 9),
      x: 0,
      y: 0,
      color: theme.ink,
      layer: 7,
      fadeIn: 80,
    });
  }
  linePoints.forEach(([x, y], index) => {
    const dotStart = Math.min(shot.endMs - 180, barsAt + 320 + index * 96);
    doc.addShape({
      startMs: dotStart,
      endMs: shot.endMs,
      path: circlePathAbs(x, y, 12, 24),
      x: 0,
      y: 0,
      color: theme.ink,
      layer: 8,
      fadeIn: 80,
    });
    doc.addShape({
      startMs: dotStart + 30,
      endMs: shot.endMs,
      path: circlePathAbs(x, y, 5, 16),
      x: 0,
      y: 0,
      color: theme.accent2,
      layer: 9,
      fadeIn: 80,
    });
  });
  // Arrow tip at the end of the line.
  const arrow = arrowPaths(904, 936, 960, 900, 10, 28, 28);
  arrow.forEach((path) => {
    doc.addShape({
      startMs: Math.min(shot.endMs - 160, barsAt + 980),
      endMs: shot.endMs,
      path,
      x: 0,
      y: 0,
      color: theme.ink,
      layer: 8,
      fadeIn: 100,
    });
  });
  // Legend swatches.
  doc.addRect({
    startMs: Math.max(shotStart, visual.seriesAtMs[0] ?? shotStart),
    endMs: shot.endMs,
    x: 136,
    y: 1210,
    w: 20,
    h: 20,
    color: theme.accent,
    layer: 7,
    fadeIn: 120,
  });
  doc.addText({
    startMs: Math.max(shotStart, visual.seriesAtMs[0] ?? shotStart),
    endMs: shot.endMs,
    text: visual.seriesLabels[0] ?? "",
    x: 168,
    y: 1205,
    font: FONT_MONO,
    size: 22,
    color: theme.ink,
    spacing: 1.2,
    layer: 8,
    fadeIn: 130,
  });
  const series1At = Math.max(shotStart, visual.seriesAtMs[1] ?? shotStart);
  doc.addShape({
    startMs: series1At,
    endMs: shot.endMs,
    path: linePathAbs(592, 1220, 624, 1220, 5),
    x: 0,
    y: 0,
    color: theme.ink,
    layer: 7,
    fadeIn: 120,
  });
  doc.addShape({
    startMs: series1At,
    endMs: shot.endMs,
    path: circlePathAbs(608, 1220, 8, 20),
    x: 0,
    y: 0,
    color: theme.ink,
    layer: 8,
    fadeIn: 120,
  });
  doc.addText({
    startMs: series1At,
    endMs: shot.endMs,
    text: visual.seriesLabels[1] ?? "",
    x: 640,
    y: 1205,
    font: FONT_MONO,
    size: 22,
    color: theme.ink,
    spacing: 1.2,
    layer: 8,
    fadeIn: 130,
  });
  // Trend stamp below the chart.
  const trendAt = Math.max(shot.startMs, visual.trendAtMs);
  doc.addShape({
    startMs: trendAt,
    endMs: shot.endMs,
    path: rectPath(936, 92),
    x: 72,
    y: 1312,
    color: theme.accent2,
    layer: 7,
    scaleXOnly: true,
    scaleDurationMs: 360,
  });
  doc.addText({
    startMs: trendAt + 80,
    endMs: shot.endMs,
    text: visual.trendLabel,
    x: 104,
    y: 1337,
    font: FONT_HEAVY,
    size: fitSize(visual.trendLabel, 720, 44, 0.67),
    color: theme.ink,
    layer: 9,
    enter: { type: "slideLeft", durationMs: 300, distance: 34 },
  });
  const badgeArrow = arrowPaths(902, 1382, 968, 1328, 10, 28, 28);
  badgeArrow.forEach((path) => {
    doc.addShape({
      startMs: trendAt + 180,
      endMs: shot.endMs,
      path,
      x: 0,
      y: 0,
      color: theme.ink,
      layer: 9,
      fadeIn: 140,
    });
  });
}

function drawProofSpeaker(doc: AssDoc, shot: AutoReelShot, theme: AutoReelTheme): void {
  const visual = shot.visual;
  if (visual.layout !== "proof-speaker") return;
  drawHeader(doc, shot, theme, visual.kicker, visual.chapter);
  const panelAt = Math.max(shot.startMs, visual.panelAtMs);
  const panelX = 0;
  const panelY = 968;
  const panelW = 1080;
  const panelH = 474;
  doc.addShape({
    startMs: panelAt,
    endMs: shot.endMs,
    path: rectPath(panelW, panelH),
    x: panelX,
    y: panelY,
    color: theme.ink,
    opacity: 0.95,
    layer: 3,
    slideFrom: { dy: 260, durationMs: 380 },
    fadeIn: 100,
  });
  doc.addShape({
    startMs: Math.max(shot.startMs, visual.accentLineAtMs),
    endMs: shot.endMs,
    path: rectPath(panelW, 12),
    x: 0,
    y: panelY,
    color: theme.accent,
    layer: 4,
    scaleXOnly: true,
    scaleDurationMs: 440,
  });
  doc.addText({
    startMs: panelAt + 80,
    endMs: shot.endMs,
    text: visual.kicker,
    x: 72,
    y: 1006,
    font: FONT_MONO,
    size: 24,
    color: theme.accent2,
    spacing: 1.6,
    layer: 7,
    fadeIn: 160,
  });
  doc.addText({
    startMs: panelAt + 80,
    endMs: shot.endMs,
    text: visual.panelLabel,
    x: 1008,
    y: 1006,
    align: 9,
    font: FONT_MONO,
    size: 24,
    color: theme.paper,
    opacity: 0.8,
    spacing: 1.5,
    layer: 7,
    fadeIn: 180,
  });
  visual.lines.slice(0, 2).forEach((line, index) => {
    const size = index === 0
      ? fitSize(line.text, 936, 82, 0.46)
      : fitSize(line.text, 936, 124, 0.46);
    doc.addText({
      startMs: Math.max(shot.startMs, line.atMs),
      endMs: shot.endMs,
      text: line.text,
      x: 72,
      y: index === 0 ? 1070 : 1180,
      font: FONT_DISPLAY,
      size,
      color: index === 0 ? theme.paper : theme.accent,
      layer: 8,
      enter: { type: index === 0 ? "slideLeft" : "stamp", durationMs: 280, distance: 32, fromScale: 118 },
    });
  });
  // A chevron pointing to the cut.
  const arrowAt = Math.min(shot.endMs - 160, panelAt + 380);
  const arrow = arrowPaths(908, 1422, 976, 1354, 11, 30, 30);
  arrow.forEach((path) => {
    doc.addShape({
      startMs: arrowAt,
      endMs: shot.endMs,
      path,
      x: 0,
      y: 0,
      color: theme.accent2,
      layer: 9,
      fadeIn: 160,
    });
  });
}

function drawProofStat(doc: AssDoc, shot: AutoReelShot, theme: AutoReelTheme): void {
  const visual = shot.visual;
  if (visual.layout !== "proof-stat") return;
  drawHeader(doc, shot, theme, visual.kicker, visual.chapter);
  const cx = 540;
  const cy = 820;
  const outer = 290;
  const inner = 234;
  const shotStart = shot.startMs;
  // Context and label above the gauge.
  doc.addText({
    startMs: Math.max(shotStart, visual.contextAtMs),
    endMs: shot.endMs,
    text: visual.context,
    x: 72,
    y: 316,
    font: FONT_MONO,
    size: 28,
    color: theme.accent3,
    spacing: 2,
    layer: 8,
    enter: { type: "slideLeft", durationMs: 300, distance: 32 },
  });
  doc.addText({
    startMs: Math.max(shotStart, visual.valueLabelAtMs),
    endMs: shot.endMs,
    text: visual.valueLabel,
    x: 72,
    y: 358,
    font: FONT_DISPLAY,
    size: fitSize(visual.valueLabel, 760, 88, 0.46),
    color: theme.paper,
    layer: 8,
    enter: { type: "stamp", durationMs: 200, fromScale: 124 },
  });
  // Registration ticks around the gauge.
  for (let i = 0; i < 36; i += 1) {
    const angle = ((i * 10 - 90) * Math.PI) / 180;
    const major = i % 9 === 0;
    const r1 = outer + 22;
    const r2 = outer + (major ? 44 : 34);
    const x1 = cx + Math.cos(angle) * r1;
    const y1 = cy + Math.sin(angle) * r1;
    const x2 = cx + Math.cos(angle) * r2;
    const y2 = cy + Math.sin(angle) * r2;
    doc.addShape({
      startMs: shotStart,
      endMs: shot.endMs,
      path: linePathAbs(x1, y1, x2, y2, major ? 4 : 2.5),
      x: 0,
      y: 0,
      color: theme.paper,
      opacity: major ? 0.36 : 0.16,
      layer: 4,
      fadeIn: 220,
    });
  }
  // Track ring.
  const trackPath = ringSectorPathAbs(cx, cy, outer, inner, -90, 270);
  doc.addShape({
    startMs: shotStart,
    endMs: shot.endMs,
    path: trackPath,
    x: 0,
    y: 0,
    color: theme.paper,
    opacity: 0.14,
    layer: 4,
    fadeIn: 180,
  });
  // Progress arc + counting number, synced to the same clock.
  const numericMatch = /^([0-9][0-9.,]*)(.*)$/.exec(visual.valueText);
  const numericText = numericMatch?.[1] ?? String(visual.numericValue);
  const suffixText = numericMatch?.[2] ?? "";
  const targetValue = Number(numericText.replace(/,/g, "")) || visual.numericValue || 0;
  const fraction = clamp(targetValue / 100, 0.04, 1);
  const ringStart = Math.max(shotStart, visual.ringAtMs);
  const ringEnd = Math.min(shot.endMs - 400, ringStart + Math.max(700, visual.ringMs));
  const steps = 22;
  const stepMs = Math.max(50, (ringEnd - ringStart) / steps);
  const arcColor = theme.accent;
  for (let i = 0; i < steps; i += 1) {
    const t = (i + 1) / steps;
    const stepStart = ringStart + i * stepMs;
    const stepEnd = i === steps - 1 ? shot.endMs : ringStart + (i + 1) * stepMs;
    const arcEnd = -90 + 360 * fraction * t;
    const path = ringSectorPathAbs(cx, cy, outer, inner, -90, arcEnd);
    if (path) {
      doc.addShape({
        startMs: stepStart,
        endMs: stepEnd,
        path,
        x: 0,
        y: 0,
        color: arcColor,
        layer: 6,
      });
    }
    const tipAngle = (arcEnd * Math.PI) / 180;
    const tipX = cx + Math.cos(tipAngle) * ((outer + inner) / 2);
    const tipY = cy + Math.sin(tipAngle) * ((outer + inner) / 2);
    doc.addShape({
      startMs: stepStart,
      endMs: stepEnd,
      path: circlePathAbs(tipX, tipY, 20, 24),
      x: 0,
      y: 0,
      color: theme.accent2,
      layer: 7,
    });
    const shown = Math.round(targetValue * t);
    doc.addText({
      startMs: stepStart,
      endMs: stepEnd,
      text: String(shown),
      x: cx - 42,
      y: cy - 2,
      align: 5,
      font: FONT_DISPLAY,
      size: 248,
      color: theme.paper,
      layer: 9,
    });
  }
  // Suffix appears once and stays.
  if (suffixText) {
    doc.addText({
      startMs: ringStart,
      endMs: shot.endMs,
      text: suffixText,
      x: cx + 78,
      y: cy + 64,
      align: 4,
      font: FONT_DISPLAY,
      size: 122,
      color: theme.accent2,
      layer: 9,
      enter: { type: "pop", durationMs: 260, fromScale: 75 },
    });
  }
  // Tiny caption under the number inside the ring.
  doc.addText({
    startMs: Math.max(ringStart + 250, ringStart),
    endMs: shot.endMs,
    text: "OUT OF 100",
    x: cx,
    y: cy + 148,
    align: 5,
    font: FONT_MONO,
    size: 20,
    color: theme.paper,
    opacity: 0.55,
    spacing: 2,
    layer: 9,
    fadeIn: 220,
  });
  // Cause label and lime stamp card.
  const causeAt = Math.max(shotStart, visual.causeAtMs);
  doc.addText({
    startMs: causeAt,
    endMs: shot.endMs,
    text: visual.causeLabel,
    x: 72,
    y: 1140,
    font: FONT_MONO,
    size: 27,
    color: theme.accent3,
    spacing: 1.8,
    layer: 8,
    enter: { type: "slideLeft", durationMs: 280, distance: 30 },
  });
  const causeSize = fitSize(visual.cause, 800, 132, 0.46);
  const causeW = clamp(estimateWidth(visual.cause, causeSize, 0.46) + 80, 380, 936);
  const stampAt = Math.max(shotStart, visual.stampAtMs);
  doc.addShape({
    startMs: stampAt,
    endMs: shot.endMs,
    path: rectPath(causeW, 192),
    x: 72,
    y: 1194,
    color: theme.accent2,
    layer: 7,
    slideFrom: { dy: 34, durationMs: 240 },
    fadeIn: 60,
  });
  doc.addShape({
    startMs: stampAt,
    endMs: shot.endMs,
    path: rectPath(12, 192),
    x: 72,
    y: 1194,
    color: theme.ink,
    opacity: 0.9,
    layer: 8,
    fadeIn: 80,
  });
  doc.addText({
    startMs: stampAt + 30,
    endMs: shot.endMs,
    text: visual.cause,
    x: 106,
    y: 1210,
    font: FONT_DISPLAY,
    size: causeSize,
    color: theme.ink,
    layer: 9,
    enter: { type: "stamp", durationMs: 200, fromScale: 126 },
  });
  // Stamp corner registration bars.
  const stampMark = arrowPaths(72 + causeW - 70, 1360, 72 + causeW - 24, 1314, 8, 24, 24);
  stampMark.forEach((path) => {
    doc.addShape({
      startMs: stampAt + 100,
      endMs: shot.endMs,
      path,
      x: 0,
      y: 0,
      color: theme.ink,
      layer: 9,
      fadeIn: 120,
    });
  });
}

function drawPayoffQuote(doc: AssDoc, shot: AutoReelShot, theme: AutoReelTheme): void {
  const visual = shot.visual;
  if (visual.layout !== "payoff-quote") return;
  drawHeader(doc, shot, theme, visual.kicker, visual.chapter);
  const shotStart = shot.startMs;
  const rect = visual.cardRect;
  drawCardFrame(doc, rect, theme, {
    startMs: shotStart + 120,
    endMs: shot.endMs,
    color: theme.ink,
    cornerColor: theme.accent2,
  });
  // Quote chip.
  const chipW = clamp(estimateWidth(visual.chip, 22, 0.62, 1.5) + 48, 190, 430);
  doc.addShape({
    startMs: Math.max(shotStart, visual.chipAtMs),
    endMs: shot.endMs,
    path: rectPath(chipW, 46),
    x: 72,
    y: 308,
    color: theme.ink,
    layer: 7,
    slideFrom: { dx: -26, durationMs: 240 },
    fadeIn: 90,
  });
  doc.addText({
    startMs: Math.max(shotStart, visual.chipAtMs),
    endMs: shot.endMs,
    text: visual.chip,
    x: 96,
    y: 316,
    font: FONT_MONO,
    size: 22,
    color: theme.paper,
    spacing: 1.5,
    layer: 8,
    enter: { type: "slideLeft", durationMs: 280, distance: 22 },
  });
  // Large quote lines across the top.
  const line0 = visual.quoteLines[0];
  const line1 = visual.quoteLines[1];
  if (line0) {
    const size = fitSize(line0.text, 936, 152, 0.46);
    doc.addText({
      startMs: Math.max(shotStart, line0.atMs),
      endMs: shot.endMs,
      text: line0.text,
      x: 72,
      y: 384,
      font: FONT_DISPLAY,
      size,
      color: theme.ink,
      layer: 8,
      enter: { type: "slideLeft", durationMs: 320, distance: 48 },
    });
  }
  if (line1) {
    const size = fitSize(line1.text, 780, 152, 0.46);
    const slabW = clamp(estimateWidth(line1.text, size, 0.46) + 84, 480, 900);
    doc.addShape({
      startMs: Math.max(shotStart, line1.atMs),
      endMs: shot.endMs,
      path: rectPath(slabW, 190),
      x: 64,
      y: 540,
      color: theme.paper,
      layer: 6,
      slideFrom: { dx: -40, durationMs: 280 },
      fadeIn: 70,
    });
    doc.addText({
      startMs: Math.max(shotStart, line1.atMs),
      endMs: shot.endMs,
      text: line1.text,
      x: 96,
      y: 552,
      font: FONT_DISPLAY,
      size,
      color: theme.ink,
      layer: 8,
      enter: { type: "stamp", durationMs: 220, fromScale: 118 },
    });
  }
  // Attribution block bottom-left.
  const attributionAt = Math.max(shotStart + 300, visual.wordRevealAtMs + 180);
  doc.addShape({
    startMs: attributionAt,
    endMs: shot.endMs,
    path: rectPath(112, 8),
    x: 72,
    y: 1010,
    color: theme.ink,
    layer: 6,
    fadeIn: 160,
  });
  doc.addText({
    startMs: attributionAt + 60,
    endMs: shot.endMs,
    text: visual.attributionName,
    x: 72,
    y: 1048,
    font: FONT_DISPLAY,
    size: fitSize(visual.attributionName, 540, 96, 0.46),
    color: theme.ink,
    layer: 8,
    enter: { type: "slideLeft", durationMs: 320, distance: 34 },
  });
  doc.addText({
    startMs: attributionAt + 180,
    endMs: shot.endMs,
    text: visual.attributionMeta,
    x: 72,
    y: 1162,
    font: FONT_MONO,
    size: 26,
    color: theme.ink,
    opacity: 0.78,
    spacing: 1.7,
    layer: 8,
    fadeIn: 200,
  });
  // Large serif quotation mark as a deliberate testimonial glyph.
  doc.addText({
    startMs: Math.max(shotStart, visual.chipAtMs + 120),
    endMs: shot.endMs,
    text: "“",
    x: 70,
    y: 760,
    font: FONT_SERIF,
    size: 300,
    color: theme.ink,
    opacity: 0.22,
    layer: 4,
    fadeIn: 260,
  });
  // Small three-step rhythm marker beside attribution.
  for (let i = 0; i < 3; i += 1) {
    doc.addRect({
      startMs: attributionAt + 250 + i * 70,
      endMs: shot.endMs,
      x: 72 + i * 34,
      y: 1248 + (2 - i) * 16,
      w: 20,
      h: 36 + i * 16,
      color: theme.ink,
      opacity: 0.82,
      layer: 6,
      fadeIn: 120,
    });
  }
}

function drawPayoffKinetic(doc: AssDoc, shot: AutoReelShot, theme: AutoReelTheme): void {
  const visual = shot.visual;
  if (visual.layout !== "payoff-kinetic") return;
  drawHeader(doc, shot, theme, visual.kicker, visual.chapter);
  const shotStart = shot.startMs;
  const panelAt = shotStart + 90;
  const panelX = 0;
  const panelY = 880;
  const panelW = 1080;
  const panelH = 582;
  const endAt = Math.max(panelAt + 500, visual.endAtMs);
  doc.addShape({
    startMs: panelAt,
    endMs: endAt,
    path: rectPath(panelW, panelH),
    x: panelX,
    y: panelY,
    color: theme.ink,
    opacity: 0.92,
    layer: 3,
    slideFrom: { dy: 260, durationMs: 420 },
    fadeIn: 100,
  });
  doc.addShape({
    startMs: panelAt + 100,
    endMs: endAt,
    path: rectPath(panelW, 12),
    x: 0,
    y: panelY,
    color: theme.accent2,
    layer: 4,
    scaleXOnly: true,
    scaleDurationMs: 420,
  });
  const lines = visual.lines;
  const slots: { y: number; size: number; font: string; color: string }[] = [
    { y: 918, size: 74, font: FONT_HEAVY, color: theme.paper },
    { y: 1002, size: 188, font: FONT_DISPLAY, color: theme.accent2 },
    { y: 1222, size: 104, font: FONT_DISPLAY, color: theme.paper },
  ];
  lines.slice(0, 3).forEach((line, index) => {
    const slot = slots[index] ?? slots[2];
    const fitted = fitSize(line.text, index === 1 ? 700 : 936, slot.size, slot.font === FONT_HEAVY ? 0.67 : 0.46);
    doc.addText({
      startMs: Math.max(shotStart, line.atMs),
      endMs: endAt,
      text: line.text,
      x: index === 1 ? 72 : 72,
      y: slot.y + index * 4,
      font: slot.font,
      size: fitted,
      color: slot.color,
      layer: 8,
      enter: {
        type: index === 1 ? "stamp" : "slideLeft",
        durationMs: index === 1 ? 220 : 300,
        distance: 36,
        fromScale: 121,
      },
    });
  });
  // Rising arrow on the right of the kinetic panel.
  const arrowAt = Math.max(shotStart, visual.arrowAtMs);
  const arrow = arrowPaths(838, 1232, 956, 992, 26, 82, 86);
  arrow.forEach((path, index) => {
    doc.addShape({
      startMs: arrowAt + index * 40,
      endMs: endAt,
      path,
      x: 0,
      y: 0,
      color: index === 0 ? theme.accent : theme.accent2,
      layer: 9,
      slideFrom: { dy: 44, durationMs: 280 },
      fadeIn: 80,
    });
  });
  // Small ticker label at the top edge of the panel.
  doc.addText({
    startMs: panelAt + 160,
    endMs: endAt,
    text: visual.ticker,
    x: 72,
    y: 898,
    font: FONT_MONO,
    size: 19,
    color: theme.paper,
    opacity: 0.58,
    spacing: 1.5,
    layer: 7,
    fadeIn: 180,
  });
  // Outro lockup after the speech ends.
  doc.addShape({
    startMs: endAt,
    endMs: shot.endMs,
    path: rectPath(1080, 1920),
    x: 0,
    y: 0,
    color: theme.ink,
    opacity: 0.96,
    layer: 11,
    fadeIn: 220,
  });
  // Top/bottom editorial rules.
  doc.addRect({
    startMs: endAt + 80,
    endMs: shot.endMs,
    x: 72,
    y: 418,
    w: 936,
    h: 3,
    color: theme.paper,
    opacity: 0.26,
    layer: 12,
    fadeIn: 200,
  });
  doc.addRect({
    startMs: endAt + 80,
    endMs: shot.endMs,
    x: 72,
    y: 1352,
    w: 936,
    h: 3,
    color: theme.paper,
    opacity: 0.26,
    layer: 12,
    fadeIn: 200,
  });
  // Up-right arrow mark.
  const endArrow = arrowPaths(498, 632, 582, 502, 18, 56, 62);
  endArrow.forEach((path, index) => {
    doc.addShape({
      startMs: endAt + 120 + index * 40,
      endMs: shot.endMs,
      path,
      x: 0,
      y: 0,
      color: index === 0 ? theme.accent : theme.accent2,
      layer: 13,
      fadeIn: 160,
    });
  });
  doc.addText({
    startMs: endAt + 120,
    endMs: shot.endMs,
    text: visual.ticker,
    x: 540,
    y: 700,
    align: 5,
    font: FONT_MONO,
    size: 25,
    color: theme.accent2,
    spacing: 1.9,
    layer: 14,
    fadeIn: 200,
  });
  doc.addText({
    startMs: endAt + 180,
    endMs: shot.endMs,
    text: visual.endTitle,
    x: 540,
    y: 890,
    align: 5,
    font: FONT_DISPLAY,
    size: fitSize(visual.endTitle, 900, 156, 0.46),
    color: theme.paper,
    layer: 14,
    enter: { type: "stamp", durationMs: 240, fromScale: 112 },
  });
  doc.addRect({
    startMs: endAt + 300,
    endMs: shot.endMs,
    x: 300,
    y: 1010,
    w: 480,
    h: 2,
    color: theme.paper,
    opacity: 0.35,
    layer: 13,
    fadeIn: 180,
  });
  doc.addText({
    startMs: endAt + 320,
    endMs: shot.endMs,
    text: visual.endSubtitle,
    x: 540,
    y: 1052,
    align: 5,
    font: FONT_HEAVY,
    size: fitSize(visual.endSubtitle, 780, 42, 0.67),
    color: theme.accent2,
    layer: 14,
    enter: { type: "pop", durationMs: 240, fromScale: 82 },
  });
  doc.addText({
    startMs: endAt + 420,
    endMs: shot.endMs,
    text: "MADE FROM YOUR FOOTAGE · AUTO REEL",
    x: 540,
    y: 1300,
    align: 5,
    font: FONT_MONO,
    size: 19,
    color: theme.paper,
    opacity: 0.5,
    spacing: 1.8,
    layer: 14,
    fadeIn: 220,
  });
}

function drawSupportingCard(doc: AssDoc, shot: AutoReelShot, theme: AutoReelTheme): void {
  const visual = shot.visual;
  if (visual.layout !== "supporting-card") return;
  drawHeader(doc, shot, theme, visual.kicker, visual.chapter);
  const rect = visual.cardRect;
  drawCardFrame(doc, rect, theme, {
    startMs: shot.startMs + 80,
    endMs: shot.endMs,
    color: theme.ink,
    cornerColor: theme.accent,
  });
  doc.addText({
    startMs: shot.startMs + 120,
    endMs: shot.endMs,
    text: visual.title,
    x: 72,
    y: 306,
    font: FONT_DISPLAY,
    size: fitSize(visual.title, 700, 94, 0.46),
    color: theme.ink,
    layer: 8,
    enter: { type: "slideLeft", durationMs: 300, distance: 36 },
  });
  const tagW = clamp(estimateWidth(visual.tag, 21, 0.62, 1.3) + 42, 190, 360);
  doc.addRect({
    startMs: shot.startMs + 160,
    endMs: shot.endMs,
    x: 1008 - tagW,
    y: 326,
    w: tagW,
    h: 42,
    color: theme.accent,
    layer: 6,
    fadeIn: 120,
  });
  doc.addText({
    startMs: shot.startMs + 160,
    endMs: shot.endMs,
    text: visual.tag,
    x: 1008 - tagW + 20,
    y: 334,
    font: FONT_MONO,
    size: 21,
    color: theme.ink,
    spacing: 1.3,
    layer: 8,
    fadeIn: 140,
  });
  doc.addText({
    startMs: shot.startMs + 260,
    endMs: shot.endMs,
    text: visual.caption,
    x: 72,
    y: 1414,
    font: FONT_SANS,
    size: 26,
    color: theme.ink,
    opacity: 0.74,
    layer: 8,
    fadeIn: 180,
  });
}

/* ------------------------------------------------------------------ */
/*  Branded transitions                                                */
/* ------------------------------------------------------------------ */

function drawTransition(doc: AssDoc, startBoundary: number, transition: AutoReelTransition, theme: AutoReelTheme, durationMs: number): void {
  const T = Math.max(220, transition.durationMs);
  const start = Math.max(0, startBoundary - 270);
  const end = Math.min(durationMs, startBoundary + Math.max(300, T + 80));
  const dur = end - start;
  if (dur <= 60) return;
  const layer = 18;

  if (transition.kind === "slab-wipe" || transition.kind === "ink-sweep") {
    const reversed = transition.kind === "ink-sweep";
    const mainColor = reversed ? theme.ink : theme.accent;
    const trailColor = reversed ? theme.accent : theme.ink;
    const stripeColor = reversed ? theme.accent2 : theme.paper;
    const mainW = 1580;
    const mainPath = `m 0 0 l 1460 0 l 1300 1920 l 0 1920`;
    const trailPath = `m 0 0 l 1680 0 l 1520 1920 l 0 1920`;
    const stripePath = `m 0 0 l 90 0 l 54 1920 l 0 1920`;
    const fromX = reversed ? -1780 : 1180;
    const toX = reversed ? 1180 : -1780;
    doc.addShape({
      startMs: start,
      endMs: end,
      path: trailPath,
      x: 0,
      y: -30,
      color: trailColor,
      layer,
      move: [fromX + (reversed ? -170 : 170), -30, toX + (reversed ? -170 : 170), -30, 0, dur],
    });
    doc.addShape({
      startMs: start + 10,
      endMs: end,
      path: mainPath,
      x: 0,
      y: -30,
      color: mainColor,
      layer: layer + 1,
      move: [fromX, -30, toX, -30, 0, dur],
    });
    doc.addShape({
      startMs: start + 30,
      endMs: end,
      path: stripePath,
      x: 0,
      y: -30,
      color: stripeColor,
      layer: layer + 2,
      move: [fromX + (reversed ? 60 : 1310), -30, toX + (reversed ? 60 : 1310), -30, 0, dur],
    });
    // Small registration notch on the accent slab.
    doc.addShape({
      startMs: start + 120,
      endMs: end,
      path: rectPath(120, 18),
      x: 0,
      y: 0,
      color: reversed ? theme.paper : theme.ink,
      layer: layer + 2,
      move: [fromX + mainW * 0.24, 1452, toX + mainW * 0.24, 1452, 0, dur],
      opacity: 0.8,
    });
    return;
  }

  if (transition.kind === "slide-up") {
    const shapeH = 2300;
    const pathMain = `m 0 0 l 1180 0 l 1060 ${shapeH} l 0 ${shapeH}`;
    doc.addShape({
      startMs: start,
      endMs: end,
      path: `m 0 0 l 1320 0 l 1200 ${shapeH} l 0 ${shapeH}`,
      x: 0,
      y: 0,
      color: theme.ink,
      layer,
      move: [0, 2030, 0, -2350, 0, dur],
    });
    doc.addShape({
      startMs: start + 8,
      endMs: end,
      path: pathMain,
      x: 0,
      y: 0,
      color: theme.accent,
      layer: layer + 1,
      move: [0, 2010, 0, -2330, 0, dur],
    });
    doc.addShape({
      startMs: start + 20,
      endMs: end,
      path: `m 0 0 l 1080 0 l 1080 34 l 0 34`,
      x: 0,
      y: 0,
      color: theme.accent2,
      layer: layer + 2,
      opacity: 0.95,
      move: [0, 1982, 0, -2374, 0, dur],
    });
    return;
  }

  if (transition.kind === "shutter") {
    const bands = 5;
    const bandH = 1920 / bands;
    const colors = [theme.accent, theme.ink, theme.accent2, theme.ink, theme.accent];
    for (let i = 0; i < bands; i += 1) {
      const fromLeft = i % 2 === 0;
      const fromX = fromLeft ? -1780 : 1180;
      const toX = fromLeft ? 1180 : -1780;
      doc.addShape({
        startMs: start + i * 12,
        endMs: end,
        path: rectPath(1720, bandH + 14),
        x: 0,
        y: Math.round(i * bandH) - 7,
        color: colors[i % colors.length],
        layer: layer + (i % 2),
        move: [fromX, Math.round(i * bandH) - 7, toX, Math.round(i * bandH) - 7, 0, dur],
      });
    }
    return;
  }

  if (transition.kind === "flash-cut") {
    const flashStart = Math.max(startBoundary - 130, 0);
    const flashEnd = Math.min(durationMs, startBoundary + 170);
    doc.addShape({
      startMs: flashStart,
      endMs: flashEnd,
      path: rectPath(1080, 1920),
      x: 0,
      y: 0,
      color: theme.paper,
      opacity: 0.92,
      layer,
      fadeIn: 50,
      fadeOut: 120,
    });
    // Two fast accent bars frame the cut.
    const barH = 92;
    const barDur = flashEnd - flashStart;
    doc.addShape({
      startMs: flashStart,
      endMs: flashEnd,
      path: rectPath(1080, barH),
      x: 0,
      y: 0,
      color: theme.accent2,
      layer: layer + 1,
      move: [0, -barH, 0, 820, 0, barDur],
    });
    doc.addShape({
      startMs: flashStart,
      endMs: flashEnd,
      path: rectPath(1080, barH),
      x: 0,
      y: 0,
      color: theme.accent2,
      layer: layer + 1,
      move: [0, 1920, 0, 1010, 0, barDur],
    });
    return;
  }
}

/* ------------------------------------------------------------------ */
/*  Captions                                                           */
/* ------------------------------------------------------------------ */

function wrapCaptionTokens(tokens: string[], maxChars = 42): string[][] {
  const lines: string[][] = [];
  let current: string[] = [];
  let length = 0;
  for (const token of tokens) {
    const extra = (current.length > 0 ? 1 : 0) + token.length;
    if (current.length > 0 && length + extra > maxChars) {
      lines.push(current);
      current = [token];
      length = token.length;
    } else {
      current.push(token);
      length += extra;
    }
  }
  if (current.length > 0) lines.push(current);
  return lines.slice(0, 2);
}

function drawCaptions(doc: AssDoc, plan: AutoReelPlan, theme: AutoReelTheme): void {
  const emphasis = new Set<string>([
    "best", "teachers", "curiosity", "interest", "increased", "helped",
    "thinking", "ability", "proud", "believe", "years",
  ]);
  for (const value of [
    plan.analysis.entities.name,
    plan.analysis.entities.affiliation,
    plan.analysis.entities.cause,
    plan.analysis.entities.metric?.display,
    ...plan.analysis.entities.growthTerms,
    ...plan.analysis.entities.payoffTerms,
  ]) {
    if (!value) continue;
    for (const part of value.split(/\s+/)) {
      const clean = part.replace(/[^\p{L}\p{N}%]/gu, "").toLowerCase();
      if (clean) emphasis.add(clean);
    }
  }
  const renderTokens = (tokens: string[]): string =>
    tokens
      .map((token) => {
        const clean = token.replace(/[^\p{L}\p{N}%]/gu, "").toLowerCase();
        const highlight = clean.length > 0 && (emphasis.has(clean) || /\d/.test(clean));
        if (!highlight) return escapeAss(token);
        return `{\\1c${rgbInline(theme.accent2)}}${escapeAss(token)}{\\1c${rgbInline(theme.paper)}}`;
      })
      .join(" ");

  for (const caption of plan.captions) {
    drawCaptionChunk(doc, caption, theme, renderTokens);
  }
}

function drawCaptionChunk(
  doc: AssDoc,
  caption: AutoReelCaptionChunk,
  theme: AutoReelTheme,
  renderTokens: (tokens: string[]) => string,
): void {
  const tokens = caption.text.split(/\s+/).filter(Boolean);
  if (tokens.length === 0) return;
  const lines = wrapCaptionTokens(tokens, 42);
  const twoLines = lines.length > 1;
  const panelH = twoLines ? 122 : 88;
  const panelY = 1606 - panelH;
  const layer = 20;
  doc.addRect({
    startMs: caption.startMs,
    endMs: caption.endMs,
    x: 64,
    y: panelY,
    w: 952,
    h: panelH,
    color: theme.ink,
    opacity: 0.9,
    layer,
    fadeIn: 90,
    fadeOut: 90,
    slideFrom: { dy: 10, durationMs: 140 },
  });
  doc.addRect({
    startMs: caption.startMs,
    endMs: caption.endMs,
    x: 64,
    y: panelY,
    w: 8,
    h: panelH,
    color: theme.accent2,
    layer: layer + 1,
    fadeIn: 90,
    fadeOut: 90,
    slideFrom: { dy: 10, durationMs: 140 },
  });
  const text = lines.map(renderTokens).join("\\N");
  doc.addText({
    startMs: caption.startMs,
    endMs: caption.endMs,
    text,
    raw: true,
    x: 98,
    y: panelY + (twoLines ? 19 : 25),
    font: FONT_SANS,
    size: 35,
    color: theme.paper,
    layer: layer + 2,
    fadeIn: 90,
    fadeOut: 90,
  });
}

/* ------------------------------------------------------------------ */
/*  Top-level                                                          */
/* ------------------------------------------------------------------ */

function drawShot(doc: AssDoc, shot: AutoReelShot, theme: AutoReelTheme): void {
  const visual = shot.visual;
  switch (visual.layout) {
    case "hook-panel":
      drawHookPanel(doc, shot, theme);
      break;
    case "identity-card":
      drawIdentityCard(doc, shot, theme);
      break;
    case "growth-chart":
      drawGrowthChart(doc, shot, theme);
      break;
    case "proof-speaker":
      drawProofSpeaker(doc, shot, theme);
      break;
    case "proof-stat":
      drawProofStat(doc, shot, theme);
      break;
    case "payoff-quote":
      drawPayoffQuote(doc, shot, theme);
      break;
    case "payoff-kinetic":
      drawPayoffKinetic(doc, shot, theme);
      break;
    case "supporting-card":
      drawSupportingCard(doc, shot, theme);
      break;
  }
}

export function buildAutoReelAss(plan: AutoReelPlan): string {
  const doc = new AssDoc(plan.width, plan.height, plan.durationMs);
  const theme = plan.theme;
  for (const shot of plan.shots) {
    drawShot(doc, shot, theme);
    if (shot.transitionIn) {
      drawTransition(doc, shot.startMs, shot.transitionIn, theme, plan.durationMs);
    }
  }
  drawCaptions(doc, plan, theme);
  // Deterministic ordering by start time, preserving layer priority at render.
  doc.events.sort((a, b) => {
    const parse = (line: string, nth: number): number => {
      const match = /^Dialogue: (-?\d+),([^,]+),/.exec(line);
      if (!match) return 0;
      if (nth === 0) return Number(match[1]);
      const parts = match[2].split(":");
      return (
        Number(parts[0]) * 3600000 +
        Number(parts[1]) * 60000 +
        Number(parts[2]) * 1000
      );
    };
    return parse(a, 1) - parse(b, 1) || parse(a, 0) - parse(b, 0);
  });
  return doc.build();
}

export { drawHeaderStyleForTests as _headerStyleForTest };
function drawHeaderStyleForTests(shot: AutoReelShot): HeaderStyle {
  return headerStyleFor(shot);
}

// Keep the type exports referenced for downstream builders/tests.
export type { AutoReelBackdropVariant, AutoReelCue, AutoReelPayoffKineticVisual, AutoReelPayoffQuoteVisual, AutoReelPlan, AutoReelProofStatVisual, AutoReelScene, AutoReelShot, AutoReelTheme, AutoReelVisual };

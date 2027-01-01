/**
 * Deterministic raster backdrop generator for Auto Reel.
 *
 * Backgrounds are baked as static PNG plates (ink / paper / coral with optional
 * grids, dot screens, radial glow and film grain). The FFmpeg engine loops each
 * plate under shots, while all typography and motion graphics are drawn live
 * in the burned ASS overlay. Pure Node/zlib: no native canvas dependency.
 */

import { deflateSync } from "node:zlib";
import type {
  AutoReelBackdropSpec,
  AutoReelBackdropVariant,
  AutoReelTheme,
} from "@/features/auto-reel/contracts";

interface Rgb {
  r: number;
  g: number;
  b: number;
}

function parseHex(hex: string): Rgb {
  const clean = hex.replace("#", "").trim();
  const full =
    clean.length === 3
      ? clean
          .split("")
          .map((char) => char + char)
          .join("")
      : clean.padEnd(6, "0").slice(0, 6);
  const value = Number.parseInt(full, 16);
  if (!Number.isFinite(value)) return { r: 16, g: 16, b: 20 };
  return { r: (value >> 16) & 255, g: (value >> 8) & 255, b: value & 255 };
}

function mix(a: Rgb, b: Rgb, amount: number): Rgb {
  const t = Math.max(0, Math.min(1, amount));
  return {
    r: Math.round(a.r + (b.r - a.r) * t),
    g: Math.round(a.g + (b.g - a.g) * t),
    b: Math.round(a.b + (b.b - a.b) * t),
  };
}

function clampByte(value: number): number {
  return value < 0 ? 0 : value > 255 ? 255 : Math.round(value);
}

function blendPixel(
  buffer: Buffer,
  offset: number,
  color: Rgb,
  alpha: number,
): void {
  if (alpha <= 0) return;
  const a = alpha > 1 ? 1 : alpha;
  buffer[offset] = clampByte(buffer[offset] + (color.r - buffer[offset]) * a);
  buffer[offset + 1] = clampByte(
    buffer[offset + 1] + (color.g - buffer[offset + 1]) * a,
  );
  buffer[offset + 2] = clampByte(
    buffer[offset + 2] + (color.b - buffer[offset + 2]) * a,
  );
}

function hashString(value: string): number {
  let hash = 2166136261;
  for (let i = 0; i < value.length; i += 1) {
    hash ^= value.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

function seededNoise(seed: number, x: number, y: number): number {
  let h = Math.imul(x + 0x9e3779b9, 0x85ebca6b) ^ Math.imul(y + 0x7f4a7c15, 0xc2b2ae35) ^ seed;
  h ^= h >>> 16;
  h = Math.imul(h, 0x7feb352d);
  h ^= h >>> 15;
  h = Math.imul(h, 0x846ca68b);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967295;
}

const PNG_SIGNATURE = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

function crc32(data: Buffer): number {
  let crc = 0xffffffff;
  for (let i = 0; i < data.length; i += 1) {
    crc ^= data[i];
    for (let bit = 0; bit < 8; bit += 1) {
      crc = crc & 1 ? (crc >>> 1) ^ 0xedb88320 : crc >>> 1;
    }
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function pngChunk(type: string, data: Buffer): Buffer {
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length, 0);
  const typeBuffer = Buffer.from(type, "ascii");
  const crcBuffer = Buffer.alloc(4);
  crcBuffer.writeUInt32BE(crc32(Buffer.concat([typeBuffer, data])), 0);
  return Buffer.concat([length, typeBuffer, data, crcBuffer]);
}

function encodePng(width: number, height: number, rgb: Buffer): Buffer {
  const stride = width * 3;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y += 1) {
    raw[y * (stride + 1)] = 0;
    rgb.copy(raw, y * (stride + 1) + 1, y * stride, (y + 1) * stride);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = 2;
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;
  return Buffer.concat([
    PNG_SIGNATURE,
    pngChunk("IHDR", ihdr),
    pngChunk("IDAT", deflateSync(raw, { level: 7 })),
    pngChunk("IEND", Buffer.alloc(0)),
  ]);
}

function baseColorFor(variant: AutoReelBackdropVariant, theme: AutoReelTheme): Rgb {
  const ink = parseHex(theme.ink);
  const paper = parseHex(theme.paper);
  const accent = parseHex(theme.accent);
  switch (variant) {
    case "paper":
      return paper;
    case "paper-grid":
      return mix(paper, parseHex(theme.paperDeep), 0.32);
    case "coral":
    case "coral-flat": {
      const deep = mix(accent, ink, 0.18);
      return mix(accent, deep, 0.55);
    }
    case "ink-grid":
      return mix(ink, parseHex(theme.inkRaised), 0.35);
    case "ink":
    default:
      return ink;
  }
}

function isDark(variant: AutoReelBackdropVariant, theme: AutoReelTheme): boolean {
  if (variant === "ink" || variant === "ink-grid") return true;
  return false;
}

export function backdropCacheKey(
  spec: AutoReelBackdropSpec,
  theme: AutoReelTheme,
  width = 1080,
  height = 1920,
): string {
  return hashString(`${width}x${height}:${JSON.stringify(theme)}:${JSON.stringify(spec)}`).toString(16);
}

/**
 * Render one full-frame backdrop plate into an RGB PNG buffer.
 */
export function renderBackdropPng(
  spec: AutoReelBackdropSpec,
  theme: AutoReelTheme,
  width = 1080,
  height = 1920,
): Buffer {
  const base = baseColorFor(spec.variant, theme);
  const dark = isDark(spec.variant, theme);
  const grid = spec.grid || spec.variant === "ink-grid" || spec.variant === "paper-grid";
  const dots = Boolean(spec.dots);
  const glowColor = spec.glow ? parseHex(spec.glow.color) : null;
  const glowRadius = spec.glow?.radius ?? 0;
  const glowX = spec.glow?.x ?? width / 2;
  const glowY = spec.glow?.y ?? height / 2;
  const glowOpacity = spec.glow?.opacity ?? 0;
  const paper = parseHex(theme.paper);
  const ink = parseHex(theme.ink);
  const accent = parseHex(theme.accent);
  const accent2 = parseHex(theme.accent2);
  const accent3 = parseHex(theme.accent3);
  const seed = hashString(`${spec.variant}:${JSON.stringify(theme)}`);
  const gridColor = dark ? paper : ink;
  const dotColor = dark ? paper : ink;

  const rgb = Buffer.alloc(width * height * 3);
  const grainAmp = spec.variant === "paper" || spec.variant === "paper-grid" ? 4.2 : 5.4;

  for (let y = 0; y < height; y += 1) {
    const ny = y / height;
    // Gentle vertical tone shift keeps flat plates feeling lit, not digital.
    const verticalShift = (0.5 - ny) * 0.05;
    for (let x = 0; x < width; x += 1) {
      let r = base.r + (dark ? 10 : 9) * verticalShift;
      let g = base.g + (dark ? 10 : 9) * verticalShift;
      let b = base.b + (dark ? 10 : 9) * verticalShift;

      // Soft vignette edge on paper/coral plates.
      if (!dark) {
        const dx = (x - width / 2) / (width / 2);
        const dy = (y - height * 0.46) / (height * 0.62);
        const edge = Math.max(0, Math.min(1, Math.sqrt(dx * dx + dy * dy) - 0.72));
        const shade = edge * 0.16;
        r *= 1 - shade;
        g *= 1 - shade;
        b *= 1 - shade;
      }

      // Cover the frame with the six theme colours at ultra-low opacity so the
      // palette feels cohesive without obvious confetti.
      const nx = x / width;
      const cornerWash =
        (1 - Math.min(1, nx * 1.4)) * (1 - Math.min(1, ny * 1.6)) * 0.045;
      r += (accent.r - r) * cornerWash;
      g += (accent.g - g) * cornerWash;
      b += (accent.b - b) * cornerWash;
      const lowerWash = Math.max(0, ny - 0.62) * 0.11;
      const wash = dark ? accent2 : accent3;
      r += (wash.r - r) * lowerWash;
      g += (wash.g - g) * lowerWash;
      b += (wash.b - b) * lowerWash;

      // Primary radial glow for focal light behind graphics.
      if (glowColor && glowRadius > 0 && glowOpacity > 0) {
        const gx = (x - glowX) / glowRadius;
        const gy = (y - glowY) / glowRadius;
        const dist = Math.sqrt(gx * gx + gy * gy);
        if (dist < 1) {
          const falloff = Math.pow(1 - dist, 2.1);
          const a = falloff * glowOpacity;
          r += (glowColor.r - r) * a;
          g += (glowColor.g - g) * a;
          b += (glowColor.b - b) * a;
        }
      }

      // Editorial grid.
      if (grid) {
        const majorX = x % 288 < 1.4;
        const majorY = y % 288 < 1.4;
        const minorX = x % 72 < 1;
        const minorY = y % 72 < 1;
        if (majorX || majorY) {
          const a = dark ? 0.1 : 0.11;
          r += (gridColor.r - r) * a;
          g += (gridColor.g - g) * a;
          b += (gridColor.b - b) * a;
        } else if (minorX || minorY) {
          const a = dark ? 0.055 : 0.06;
          r += (gridColor.r - r) * a;
          g += (gridColor.g - g) * a;
          b += (gridColor.b - b) * a;
        }
      }

      // Dot screen for coral / proof backdrops.
      if (dots) {
        const pitch = 56;
        const px = ((x + 28) % pitch) - pitch / 2;
        const py = ((y + 28) % pitch) - pitch / 2;
        const dist = Math.sqrt(px * px + py * py);
        if (dist < 2.6) {
          const a = dist < 1.8 ? (dark ? 0.12 : 0.12) : 0.05;
          r += (dotColor.r - r) * a;
          g += (dotColor.g - g) * a;
          b += (dotColor.b - b) * a;
        }
      }

      // Fine film grain.
      const n = seededNoise(seed, x, y) - 0.5;
      r += n * grainAmp;
      g += n * grainAmp;
      b += n * grainAmp;

      const offset = (y * width + x) * 3;
      rgb[offset] = clampByte(r);
      rgb[offset + 1] = clampByte(g);
      rgb[offset + 2] = clampByte(b);
    }

    // A restrained horizontal emblem line near the safe-area footer gives the
    // plate a finished edge without competing with captions.
    if (y === 1700) {
      for (let x = 0; x < width; x += 1) {
        const offset = (y * width + x) * 3;
        const target = parseHex(theme.muted);
        const alpha = 0.11;
        blendPixel(rgb, offset, target, alpha);
      }
    }
  }

  return encodePng(width, height, rgb);
}

export function getBackdropBaseHex(
  variant: AutoReelBackdropVariant,
  theme: AutoReelTheme,
): string {
  const c = baseColorFor(variant, theme);
  const hex = (n: number) => n.toString(16).padStart(2, "0");
  return `#${hex(c.r)}${hex(c.g)}${hex(c.b)}`.toUpperCase();
}

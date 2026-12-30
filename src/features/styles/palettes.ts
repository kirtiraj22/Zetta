import type { PalettePresetId, PaletteSettings } from "@/features/studio/types";

export interface PalettePreset {
  id: Exclude<PalettePresetId, "custom">;
  name: string;
  background: string;
  foreground: string;
  accent: string;
}

export const PALETTE_PRESETS: readonly PalettePreset[] = [
  { id: "ember", name: "Ember", background: "#1a100d", foreground: "#f7f0e4", accent: "#ff5a2a" },
  { id: "paper", name: "Paper", background: "#efe6d6", foreground: "#14110e", accent: "#e63b14" },
  { id: "cobalt", name: "Cobalt", background: "#0c1633", foreground: "#f3f0e5", accent: "#7aa2ff" },
  { id: "acid", name: "Acid", background: "#10120a", foreground: "#eeff9a", accent: "#c8ff3d" },
  { id: "mono", name: "Mono", background: "#0c0c0d", foreground: "#f5f5f5", accent: "#b8b2a6" },
  { id: "dusk", name: "Dusk", background: "#1b0d08", foreground: "#ffe9d2", accent: "#ffb074" },
  { id: "bone", name: "Bone", background: "#efe9dc", foreground: "#11100e", accent: "#e63b14" },
  { id: "lime", name: "Lime", background: "#11130d", foreground: "#f5f2e2", accent: "#c8ff3d" },
] as const;

export function findPresetByColors(colors: {
  background: string;
  foreground: string;
  accent: string;
}): PalettePreset | undefined {
  return PALETTE_PRESETS.find(
    (preset) =>
      preset.background.toLowerCase() === colors.background.toLowerCase() &&
      preset.foreground.toLowerCase() === colors.foreground.toLowerCase() &&
      preset.accent.toLowerCase() === colors.accent.toLowerCase(),
  );
}

export const DEFAULT_PRESET = PALETTE_PRESETS[0];

export function paletteFromPreset(preset: PalettePreset): PaletteSettings {
  return {
    presetId: preset.id,
    background: preset.background,
    foreground: preset.foreground,
    accent: preset.accent,
  };
}

export function getPalettePreset(id: Exclude<PalettePresetId, "custom">): PalettePreset {
  return PALETTE_PRESETS.find((preset) => preset.id === id) ?? DEFAULT_PRESET;
}

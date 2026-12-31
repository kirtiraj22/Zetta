"use client";

import { Check } from "lucide-react";
import { cn } from "@/lib/utils";
import { PALETTE_PRESETS } from "../../constants";
import type { PalettePresetId, PaletteSettings } from "../../types";

interface ColorControlsProps {
  palette: PaletteSettings;
  onUpdate: (patch: Partial<Omit<PaletteSettings, "presetId">>) => void;
  onApplyPreset: (presetId: PalettePresetId) => void;
}

const COLOR_FIELDS = [
  { key: "background", label: "Backdrop", id: "studio-color-background" },
  { key: "foreground", label: "Type", id: "studio-color-foreground" },
  { key: "accent", label: "Accent", id: "studio-color-accent" },
] as const;

export function ColorControls({ palette, onUpdate, onApplyPreset }: ColorControlsProps) {
  return (
    <div className="space-y-5">
      <fieldset>
        <legend className="mb-2 text-[12px] font-medium text-ink-soft">Palette presets</legend>
        <div className="grid grid-cols-5 gap-2">
          {PALETTE_PRESETS.map((preset) => {
            const selected = palette.presetId === preset.id;
            return (
              <button
                key={preset.id}
                type="button"
                aria-pressed={selected}
                aria-label={`${preset.name} palette`}
                onClick={() => onApplyPreset(preset.id)}
                className="group flex flex-col items-center gap-1.5 rounded-lg"
              >
                <span
                  className={cn(
                    "relative block h-11 w-full overflow-hidden rounded-[11px] border transition-[border-color,box-shadow]",
                    selected
                      ? "border-ink ring-2 ring-ink ring-offset-2 ring-offset-paper-soft"
                      : "border-black/10 group-hover:border-black/30",
                  )}
                  style={{ backgroundColor: preset.background }}
                >
                  <span
                    className="absolute left-1.5 top-2 block h-[13px] w-[18px] rounded-[3px]"
                    style={{ backgroundColor: preset.foreground }}
                  />
                  <span
                    className="absolute bottom-2 right-1.5 block size-3 rounded-full"
                    style={{ backgroundColor: preset.accent }}
                  />
                  {selected ? (
                    <span className="absolute right-1 top-1 flex size-4 items-center justify-center rounded-full bg-white text-ink shadow-sm">
                      <Check className="size-2.5" strokeWidth={3} />
                    </span>
                  ) : null}
                </span>
                <span
                  className={cn(
                    "text-[10.5px] font-medium leading-none",
                    selected ? "text-ink" : "text-muted",
                  )}
                >
                  {preset.name}
                </span>
              </button>
            );
          })}
        </div>
        {palette.presetId === "custom" ? (
          <p className="mt-2 font-mono text-[10px] uppercase tracking-[0.14em] text-faint">
            Custom palette
          </p>
        ) : null}
      </fieldset>

      <fieldset>
        <legend className="mb-2 text-[12px] font-medium text-ink-soft">Custom colours</legend>
        <div className="space-y-2">
          {COLOR_FIELDS.map((field) => (
            <div key={field.key} className="grid grid-cols-[74px_1fr_66px] items-center gap-2">
              <label htmlFor={field.id} className="text-[12px] text-muted">
                {field.label}
              </label>
              <input
                id={field.id}
                type="color"
                className="zetta-color"
                value={palette[field.key]}
                onChange={(event) => onUpdate({ [field.key]: event.target.value })}
              />
              <span className="text-right font-mono text-[10.5px] uppercase text-muted">
                {palette[field.key]}
              </span>
            </div>
          ))}
        </div>
      </fieldset>

      <p className="rounded-[12px] bg-paper-deep/55 px-3 py-2.5 text-[11.5px] leading-relaxed text-muted">
        The selected style supplies its default palette; custom colours are optional overrides.
        Three colours drive the grade accents, panels, typography and caption plates.
      </p>
    </div>
  );
}

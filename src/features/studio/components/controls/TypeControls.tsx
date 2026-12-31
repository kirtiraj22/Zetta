"use client";

import { cn } from "@/lib/utils";
import { Toggle } from "@/components/ui/Toggle";
import { FONT_OPTIONS } from "../../constants";
import type { TypographySettings } from "../../types";

interface TypeControlsProps {
  typography: TypographySettings;
  onUpdate: (patch: Partial<TypographySettings>) => void;
}

export function TypeControls({ typography, onUpdate }: TypeControlsProps) {
  return (
    <div className="space-y-5">
      <fieldset>
        <legend className="mb-2 text-[12px] font-medium text-ink-soft">Typeface</legend>
        <div className="grid grid-cols-3 gap-1.5">
          {FONT_OPTIONS.map((font) => {
            const selected = typography.fontId === font.id;
            return (
              <button
                key={font.id}
                type="button"
                aria-pressed={selected}
                onClick={() => onUpdate({ fontId: font.id })}
                className={cn(
                  "flex flex-col items-center rounded-[14px] border px-1.5 pb-2 pt-2.5 transition-[border-color,background-color,box-shadow]",
                  selected
                    ? "border-ink bg-white shadow-[0_1px_4px_rgba(12,12,13,0.12)]"
                    : "border-line bg-white/45 hover:border-line-strong hover:bg-white/80",
                )}
              >
                <span className={cn("text-[26px] leading-none text-ink", font.specimenClass)}>Aa</span>
                <span className="mt-2 text-[11.5px] font-medium leading-none text-ink">{font.name}</span>
                <span className="mt-1 text-[10px] leading-none text-muted">{font.note}</span>
              </button>
            );
          })}
        </div>
      </fieldset>

      <div className="rounded-[14px] border border-line bg-white/50 px-3.5 py-3">
        <Toggle
          id="studio-uppercase"
          checked={typography.uppercase}
          onChange={(uppercase) => onUpdate({ uppercase })}
          label="Uppercase headline"
          description="Set the display word in capitals."
        />
      </div>

      <div>
        <div className="mb-2 flex items-center justify-between">
          <label htmlFor="studio-scale" className="text-[12px] font-medium text-ink-soft">
            Word scale
          </label>
          <span className="font-mono text-[11px] tabular-nums text-muted">
            {Math.round(typography.scale * 100)}%
          </span>
        </div>
        <input
          id="studio-scale"
          type="range"
          className="zetta-range w-full"
          min={0.8}
          max={1.2}
          step={0.01}
          value={typography.scale}
          onChange={(event) => onUpdate({ scale: Number(event.target.value) })}
          aria-valuetext={`${Math.round(typography.scale * 100)} percent`}
        />
        <p className="mt-1.5 text-[11.5px] leading-relaxed text-muted">
          Each word is fitted to the frame width first, then scaled around that fit.
        </p>
      </div>

      <p className="rounded-[12px] bg-paper-deep/55 px-3 py-2.5 text-[11.5px] leading-relaxed text-muted">
        The selected style owns its default type, placement and motion. These controls are
        optional overrides; changes redraw the live preview and apply to the next render.
      </p>
    </div>
  );
}

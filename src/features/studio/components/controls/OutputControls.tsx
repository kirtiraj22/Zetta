"use client";

import { LoaderCircle, Sparkles } from "lucide-react";
import { cn } from "@/lib/utils";
import { Badge } from "@/components/ui/primitives";
import { SegmentedControl } from "@/components/ui/SegmentedControl";
import {
  ASPECT_OPTIONS,
  FRAME_RATE_OPTIONS,
  RESOLUTION_OPTIONS,
  getAspectOption,
  getOutputDimensions,
} from "../../constants";
import type { AspectRatioId, FrameRate, OutputSettings, ResolutionId } from "../../types";

interface OutputControlsProps {
  output: OutputSettings;
  onUpdate: (patch: Partial<OutputSettings>) => void;
  onGenerate: () => void;
  canGenerate: boolean;
  rendering: boolean;
}

const ASPECT_GLYPHS: Record<AspectRatioId, { width: number; height: number }> = {
  "9:16": { width: 10, height: 18 },
  "4:5": { width: 13, height: 16 },
  "1:1": { width: 15, height: 15 },
  "16:9": { width: 19, height: 11 },
};

const RESOLUTION_SEGMENTS = RESOLUTION_OPTIONS.map((option) => ({
  value: option.id,
  label: option.id,
}));

const FPS_SEGMENTS = FRAME_RATE_OPTIONS.map((fps) => ({
  value: fps,
  label: `${fps} fps`,
}));

export function OutputControls({ output, onUpdate, onGenerate, canGenerate, rendering }: OutputControlsProps) {
  const aspect = getAspectOption(output.aspect);
  const dimensions = getOutputDimensions(output.aspect, output.resolution);

  return (
    <div className="space-y-5">
      <fieldset>
        <legend className="mb-2 text-[12px] font-medium text-ink-soft">Aspect ratio</legend>
        <div className="grid grid-cols-4 gap-1.5">
          {ASPECT_OPTIONS.map((option) => {
            const selected = output.aspect === option.id;
            const glyph = ASPECT_GLYPHS[option.id];
            return (
              <button
                key={option.id}
                type="button"
                aria-pressed={selected}
                onClick={() => onUpdate({ aspect: option.id })}
                className={cn(
                  "flex flex-col items-center gap-2 rounded-[12px] border px-1 pb-2 pt-2.5 transition-[border-color,background-color]",
                  selected
                    ? "border-ink bg-white shadow-[0_1px_4px_rgba(12,12,13,0.12)]"
                    : "border-line bg-white/45 hover:border-line-strong hover:bg-white/80",
                )}
              >
                <span className="flex h-[22px] items-center justify-center">
                  <span
                    className={cn(
                      "block rounded-[3px] border-2",
                      selected ? "border-ink bg-ink" : "border-faint",
                    )}
                    style={{ width: glyph.width, height: glyph.height }}
                  />
                </span>
                <span className="font-mono text-[11px] font-medium leading-none text-ink">
                  {option.label}
                </span>
              </button>
            );
          })}
        </div>
        <p className="mt-2 text-[11.5px] text-muted">{aspect.hint}</p>
      </fieldset>

      <div>
        <p className="mb-2 text-[12px] font-medium text-ink-soft">Resolution</p>
        <SegmentedControl<ResolutionId>
          options={RESOLUTION_SEGMENTS}
          value={output.resolution}
          onChange={(resolution) => onUpdate({ resolution })}
          ariaLabel="Export resolution"
        />
      </div>

      <div>
        <p className="mb-2 text-[12px] font-medium text-ink-soft">Frame rate</p>
        <SegmentedControl<FrameRate>
          options={FPS_SEGMENTS}
          value={output.fps}
          onChange={(fps) => onUpdate({ fps })}
          ariaLabel="Export frame rate"
        />
      </div>

      <div className="rounded-[16px] bg-night p-4 text-paper">
        <div className="flex items-center justify-between">
          <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-paper/55">
            Output target
          </p>
          <Badge tone="dark">MP4</Badge>
        </div>
        <p className="mt-3 font-mono text-[22px] font-medium tabular-nums leading-none tracking-[-0.02em]">
          {dimensions.width} × {dimensions.height}
        </p>
        <p className="mt-2.5 font-mono text-[10.5px] uppercase tracking-[0.08em] text-paper/60">
          {aspect.label} · {output.fps} fps · H.264 · AAC 48 kHz
        </p>
      </div>

      <div className="rounded-[16px] border border-positive/25 bg-positive-soft/45 p-3.5">
        <div className="flex items-start gap-2.5">
          <span className="mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-full bg-white/70 text-positive">
            <Sparkles className="size-3.5" />
          </span>
          <div className="min-w-0">
            <p className="text-[12.5px] font-semibold leading-snug text-ink">
              Local FFmpeg renderer · ready
            </p>
            <p className="mt-1 text-[11.5px] leading-relaxed text-ink-soft/80">
              Generate runs one local FFmpeg pass: cuts, grade, camera motion, burned typography,
              speech loudness and procedural sound. The finished MP4 is saved under{" "}
              <code className="font-mono text-[10.5px]">.zetta/renders</code>. Render time scales
              with clip length, resolution and CPU.
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={onGenerate}
          disabled={!canGenerate || rendering}
          title={canGenerate ? "Render the finished MP4 locally" : "Import a clip first"}
          className="mt-3 inline-flex h-10 w-full items-center justify-center gap-2 rounded-[11px] bg-ink text-[12.5px] font-semibold text-paper transition-colors hover:bg-ink-soft disabled:cursor-not-allowed disabled:opacity-40"
        >
          {rendering ? (
            <>
              <LoaderCircle className="size-4 animate-spin" />
              Rendering locally…
            </>
          ) : (
            <>
              <Sparkles className="size-4" />
              Generate finished MP4
            </>
          )}
        </button>
        {!canGenerate ? (
          <p className="mt-2 text-center text-[10.5px] text-muted">Import a clip first to enable rendering.</p>
        ) : null}
      </div>

      <p className="text-[11.5px] leading-relaxed text-muted">
        Draft settings are saved on this device, so your look survives a refresh.
      </p>
    </div>
  );
}

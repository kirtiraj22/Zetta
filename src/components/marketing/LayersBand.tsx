import type { ReactNode } from "react";
import {
  AudioLines,
  Bot,
  Camera,
  CircleCheck,
  Cpu,
  Layers,
  Scissors,
  Type as TypeIcon,
  Volume2,
  Wand2,
} from "lucide-react";
import { Container } from "@/components/ui/primitives";
import { cn } from "@/lib/utils";

/* ------------------------------------------------------------------ */
/*  Layer artwork — small CSS compositions, no image assets            */
/* ------------------------------------------------------------------ */

const WAVEFORM = [34, 58, 44, 82, 66, 0, 0, 74, 48, 90, 62, 38, 70, 46];

function CutArt() {
  return (
    <div className="absolute inset-0" aria-hidden="true">
      <div className="absolute inset-x-5 bottom-[28%] top-[22%] flex items-center justify-between gap-[3px]">
        {WAVEFORM.map((height, index) =>
          height === 0 ? (
            <span key={index} className="h-full w-[4px] rounded-full bg-accent/15" />
          ) : (
            <span
              key={index}
              className="w-[4px] rounded-full bg-paper/85 transition-[height,background-color] duration-500 ease-out group-hover:bg-paper"
              style={{ height: `${height}%`, transitionDelay: `${index * 16}ms` }}
            />
          ),
        )}
      </div>
      <span className="absolute left-[39%] top-[18%] h-[62%] w-px -rotate-[9deg] bg-accent" />
      <span className="absolute right-[24%] top-[16%] font-mono text-[9px] uppercase tracking-[0.16em] text-accent">
        −2.4s
      </span>
    </div>
  );
}

function TypeArt() {
  return (
    <div className="absolute inset-0 flex items-center justify-center" aria-hidden="true">
      <div className="absolute inset-x-4 top-1/2 h-px bg-white/8" />
      <div className="absolute inset-x-4 top-[64%] h-px bg-white/8" />
      <span className="relative pt-2 font-billboard text-[76px] leading-none tracking-[-0.01em]">
        <span className="absolute left-[5px] top-[9px] text-transparent [-webkit-text-stroke:1.5px_var(--color-accent)] transition-transform duration-500 group-hover:translate-x-[7px] group-hover:translate-y-[4px]">
          Aa
        </span>
        <span className="relative text-paper">Aa</span>
      </span>
      <span className="absolute bottom-[26%] left-1/2 h-1 w-8 -translate-x-1/2 rounded-full bg-accent" />
    </div>
  );
}

function MotionArt() {
  return (
    <div className="absolute inset-0" aria-hidden="true">
      <span className="absolute left-5 top-[24%] font-mono text-[9px] uppercase tracking-[0.16em] text-paper/40">
        phrase 02
      </span>
      <div className="absolute inset-0 flex items-center justify-center">
        <span className="absolute h-[94px] w-[62px] -translate-x-5 -rotate-[17deg] rounded-[10px] border border-paper/25 transition-transform duration-500 group-hover:-translate-x-7 group-hover:-rotate-[24deg]" />
        <span className="absolute h-[94px] w-[62px] translate-x-5 rotate-[17deg] rounded-[10px] border border-paper/25 transition-transform duration-500 group-hover:translate-x-7 group-hover:rotate-[24deg]" />
        <span className="relative flex h-[100px] w-[66px] items-end rounded-[12px] bg-accent p-2.5 text-ink shadow-[0_16px_30px_-12px_rgba(255,74,31,0.7)] transition-transform duration-500 group-hover:-translate-y-1.5">
          <span className="font-billboard text-[22px] uppercase leading-[0.9] tracking-[-0.01em]">
            Loud
          </span>
        </span>
      </div>
      <div className="absolute inset-x-5 bottom-[22%] flex justify-between">
        {[0, 1, 2, 3].map((step) => (
          <span
            key={step}
            className={cn("h-1 rounded-full", step === 1 ? "w-6 bg-accent" : "w-3 bg-white/15")}
          />
        ))}
      </div>
    </div>
  );
}

function CameraArt() {
  return (
    <div className="absolute inset-0" aria-hidden="true">
      <div className="absolute inset-[22%_18%_24%_18%] transition-transform duration-700 ease-out group-hover:scale-[1.07]">
        <div className="relative h-full w-full">
          {(
            [
              "left-0 top-0 border-l-2 border-t-2",
              "right-0 top-0 border-r-2 border-t-2",
              "bottom-0 left-0 border-b-2 border-l-2",
              "bottom-0 right-0 border-b-2 border-r-2",
            ] as const
          ).map((position) => (
            <span key={position} className={cn("absolute size-5 border-paper/80", position)} />
          ))}
          <span className="absolute left-1/2 top-1/2 size-7 -translate-x-1/2 -translate-y-1/2 rounded-full border border-accent/70" />
          <span className="absolute left-1/2 top-1/2 size-1.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-accent" />
          <span className="absolute left-1/2 top-0 h-2 w-px -translate-x-1/2 bg-paper/50" />
          <span className="absolute left-0 top-1/2 h-px w-2 -translate-y-1/2 bg-paper/50" />
        </div>
      </div>
      <span className="absolute right-5 top-[22%] rounded-full border border-white/15 bg-black/30 px-2 py-1 font-mono text-[9px] uppercase tracking-[0.14em] text-accent">
        1.4× push
      </span>
      <span className="absolute bottom-[24%] left-1/2 h-1.5 w-1.5 -translate-x-1/2 rounded-full bg-accent" />
    </div>
  );
}

function SoundArt() {
  return (
    <div className="absolute inset-0 overflow-hidden" aria-hidden="true">
      <svg viewBox="0 0 200 230" className="absolute inset-x-0 bottom-0 h-full w-full" fill="none">
        {[36, 62, 88, 114].map((radius, index) => (
          <circle
            key={radius}
            cx="100"
            cy="214"
            r={radius}
            stroke={index === 1 ? "var(--color-accent)" : "rgba(245,242,236,0.32)"}
            strokeWidth={index === 1 ? 2.2 : 1.4}
            strokeDasharray={index === 3 ? "2 6" : undefined}
          />
        ))}
        <circle cx="100" cy="214" r="7" fill="var(--color-accent)" />
      </svg>
      <div className="absolute left-5 top-[24%] flex items-end gap-1">
        {[10, 18, 26, 14, 22, 9].map((height, index) => (
          <span
            key={index}
            className="w-[3px] rounded-full bg-paper/70 transition-[height] duration-500"
            style={{ height, transitionDelay: `${index * 30}ms` }}
          />
        ))}
      </div>
      <span className="absolute right-5 top-[24%] font-mono text-[9px] uppercase tracking-[0.16em] text-paper/40">
        −12 lufs
      </span>
    </div>
  );
}

interface Layer {
  index: string;
  title: string;
  description: string;
  icon: typeof Scissors;
  art: ReactNode;
}

const LAYERS: readonly Layer[] = [
  {
    index: "01",
    title: "Cut",
    description: "Dead air, breaths and silent gaps — trimmed automatically.",
    icon: Scissors,
    art: <CutArt />,
  },
  {
    index: "02",
    title: "Type",
    description: "Display type, captions, titles, cards and callouts composed to the recipe.",
    icon: TypeIcon,
    art: <TypeArt />,
  },
  {
    index: "03",
    title: "Motion",
    description: "Word pops, pull quotes and cards timed to each phrase.",
    icon: Wand2,
    art: <MotionArt />,
  },
  {
    index: "04",
    title: "Camera",
    description: "Slow pushes, drifts and hard snaps per style.",
    icon: Camera,
    art: <CameraArt />,
  },
  {
    index: "05",
    title: "Sound",
    description: "Procedural hits, ticks, tones and imported music layers mixed under the voice.",
    icon: Volume2,
    art: <SoundArt />,
  },
] as const;

const SYSTEM_PIECES = [
  { icon: CircleCheck, label: "Studio UI" },
  { icon: Cpu, label: "FFmpeg engine" },
  { icon: AudioLines, label: "Whisper timing" },
  { icon: Bot, label: "MCP server" },
] as const;

export function LayersBand() {
  return (
    <section aria-label="The five layers of every Zetta edit" className="pb-16 sm:pb-24">
      <Container>
        <div className="grain relative overflow-hidden rounded-[28px] bg-night p-4 text-paper sm:rounded-[34px] sm:p-6 lg:p-8">
          <div
            className="pointer-events-none absolute right-[-10%] top-[-20%] h-[60%] w-[50%] rounded-full opacity-60 blur-3xl"
            style={{
              background: "radial-gradient(closest-side, rgba(255,74,31,0.16), transparent 72%)",
            }}
            aria-hidden="true"
          />

          <div className="relative mb-6 flex flex-wrap items-center justify-between gap-3 px-1">
            <div className="flex items-center gap-3">
              <span className="flex size-9 items-center justify-center rounded-[11px] bg-accent text-ink">
                <Layers className="size-4" />
              </span>
              <p className="text-[15px] font-medium tracking-[-0.01em] text-paper">
                What goes into every generated short.
              </p>
            </div>
            <span className="inline-flex items-center gap-2 rounded-full border border-white/12 bg-white/[0.04] px-3.5 py-1.5 font-mono text-[10.5px] uppercase tracking-[0.16em] text-paper/65">
              <span className="size-1.5 rounded-full bg-accent" aria-hidden="true" />
              5 layers · multi-source
            </span>
          </div>

          <ul className="relative grid grid-cols-2 gap-3 md:grid-cols-5 md:gap-3.5">
            {LAYERS.map((layer, index) => {
              const isLast = index === LAYERS.length - 1;
              return (
                <li key={layer.index} className={cn(isLast && "col-span-2 md:col-span-1")}>
                  <div
                    className={cn(
                      "group relative overflow-hidden rounded-[20px] border border-white/10 bg-[linear-gradient(180deg,#19191c_0%,#111113_100%)]",
                      isLast ? "aspect-[16/9] md:aspect-[4/5]" : "aspect-[4/5]",
                    )}
                  >
                    {layer.art}
                    <span className="absolute left-4 top-4 z-10 font-mono text-[10px] font-medium tracking-[0.14em] text-paper/40">
                      {layer.index}
                    </span>
                    <div className="absolute inset-x-0 bottom-0 z-10 flex items-center gap-2 bg-[linear-gradient(180deg,transparent,rgba(9,9,10,0.88)_55%)] px-4 pb-4 pt-10">
                      <layer.icon className="size-3.5 text-accent" />
                      <h3 className="text-[15px] font-medium tracking-[-0.01em] text-paper">
                        {layer.title}
                      </h3>
                    </div>
                  </div>
                  <p className="mt-3 px-1 text-[12.5px] leading-relaxed text-paper/55">
                    {layer.description}
                  </p>
                </li>
              );
            })}
          </ul>

          <div className="relative mt-7 flex flex-wrap items-center justify-between gap-2 rounded-[18px] bg-accent px-5 py-4 text-ink">
            <p className="text-[14px] font-medium tracking-[-0.01em]">
              Every recipe builds all five across your video, image and audio sources and renders a real MP4 locally.
            </p>
            <p className="hidden font-mono text-[10px] font-medium uppercase tracking-[0.18em] text-ink/70 lg:block">
              Cut / Type / Motion / Camera / Sound
            </p>
          </div>
        </div>

        <div className="mt-5 flex flex-wrap items-center gap-x-6 gap-y-2.5 px-1 text-[12.5px] text-muted">
          <span className="font-medium text-ink">Built as one system:</span>
          {SYSTEM_PIECES.map((piece) => (
            <span key={piece.label} className="inline-flex items-center gap-1.5">
              <piece.icon className="size-3.5 text-ink-soft" />
              {piece.label}
            </span>
          ))}
        </div>
      </Container>
    </section>
  );
}

"use client";

import { useState } from "react";
import { motion, useReducedMotion } from "framer-motion";
import {
  ArrowDownRight,
  ArrowUpRight,
  Check,
  CircleSlash,
  Clapperboard,
  HardDrive,
  Layers3,
} from "lucide-react";
import { ButtonLink } from "@/components/ui/Button";
import { Container } from "@/components/ui/primitives";
import { DEMO_COUNT, DEMO_DISCLOSURE, LIVE_RECIPE_COUNT, STYLE_DEMOS } from "@/config/demos";
import { getStyleDefaults } from "@/features/styles/catalog";
import { cn, formatBytes, formatDuration } from "@/lib/utils";

const EASE = [0.16, 1, 0.3, 1] as const;

const HERO_CHIPS = [
  { icon: Layers3, label: `${LIVE_RECIPE_COUNT} live recipes` },
  { icon: Clapperboard, label: "Multi-source timeline & audio" },
  { icon: HardDrive, label: "Stays on your machine" },
  { icon: CircleSlash, label: "No render credits" },
] as const;

function ScriptLine({ line }: { line: string }) {
  const parts = line.split(/(\*[^*]+\*)/g);
  return (
    <>
      {parts.map((part, index) =>
        part.startsWith("*") && part.endsWith("*") ? (
          <span key={index} className="font-medium text-paper">
            {part.slice(1, -1)}
          </span>
        ) : (
          <span key={index}>{part}</span>
        ),
      )}
    </>
  );
}

export function Hero() {
  const prefersReducedMotion = useReducedMotion();
  const [activeId, setActiveId] = useState<(typeof STYLE_DEMOS)[number]["styleId"]>("billboard");
  const active = STYLE_DEMOS.find((demo) => demo.styleId === activeId) ?? STYLE_DEMOS[0];
  const palette = getStyleDefaults(active.styleId).palette;

  const fadeUp = (delay: number) => ({
    initial: prefersReducedMotion ? false : { opacity: 0, y: 22 },
    animate: { opacity: 1, y: 0 },
    transition: { duration: 0.8, delay, ease: EASE },
  });

  return (
    <section className="relative overflow-hidden pb-16 pt-[124px] sm:pb-24 sm:pt-[152px]">
      <div
        className="bg-blueprint pointer-events-none absolute inset-x-0 top-0 h-[620px] opacity-70 [mask-image:linear-gradient(to_bottom,black,transparent)]"
        aria-hidden="true"
      />
      <div
        className="pointer-events-none absolute left-1/2 top-[-180px] h-[520px] w-[820px] -translate-x-1/2 rounded-full opacity-60 blur-3xl"
        style={{
          background:
            "radial-gradient(closest-side, rgba(255,74,31,0.14), rgba(255,74,31,0) 70%)",
        }}
        aria-hidden="true"
      />

      <Container className="relative">
        <div className="mx-auto flex max-w-[1020px] flex-col items-center text-center">
          <motion.div {...fadeUp(0)} className="flex flex-wrap items-center justify-center gap-2">
            <span className="inline-flex items-center gap-2 rounded-full border border-line bg-white/75 py-1.5 pl-1.5 pr-3.5 text-[12.5px] font-medium text-ink-soft backdrop-blur">
              <span className="rounded-full bg-ink px-2 py-1 font-mono text-[10px] font-medium uppercase tracking-[0.12em] leading-none text-paper">
                0.2
              </span>
              {LIVE_RECIPE_COUNT} live recipes. Real local renders.
            </span>
            <span className="inline-flex items-center gap-2 rounded-full border border-line bg-white/75 px-3.5 py-1.5 text-[12.5px] font-medium text-ink-soft backdrop-blur">
              <span className="size-1.5 rounded-full bg-accent" aria-hidden="true" />
              Watch {DEMO_COUNT} finished demo MP4s below
            </span>
          </motion.div>

          <motion.h1
            {...fadeUp(0.08)}
            className="mt-7 text-balance text-[clamp(3.25rem,8.6vw,7.25rem)] font-medium leading-[0.94] tracking-[-0.055em] text-ink"
          >
            <span className="block">Set your words</span>
            <span className="mt-[0.06em] block">
              in{" "}
              <span className="font-serif text-[0.94em] font-normal italic tracking-[-0.03em] text-accent">
                lights.
              </span>
            </span>
          </motion.h1>

          <motion.p
            {...fadeUp(0.16)}
            className="mt-6 max-w-[690px] text-balance text-[17px] leading-[1.55] text-muted sm:text-[19px]"
          >
            Zetta turns raw footage into finished, styled shorts. Pick one of {LIVE_RECIPE_COUNT} live
            recipes — or build a multi-source timeline with captions, titles, graphics and audio —
            and render a real MP4 on your own machine.
          </motion.p>

          <motion.ul
            {...fadeUp(0.22)}
            className="mt-7 flex flex-wrap items-center justify-center gap-2"
            aria-label="Product highlights"
          >
            {HERO_CHIPS.map((chip) => {
              const Icon = chip.icon;
              return (
                <li
                  key={chip.label}
                  className="inline-flex items-center gap-2 rounded-full border border-line bg-white/60 px-3.5 py-2 text-[13px] font-medium text-ink-soft"
                >
                  <Icon className="size-3.5 text-ink" />
                  {chip.label}
                </li>
              );
            })}
          </motion.ul>

          <motion.div
            {...fadeUp(0.28)}
            className="mt-8 flex w-full flex-col items-center justify-center gap-3 sm:w-auto sm:flex-row"
          >
            <ButtonLink href="/studio" size="lg" className="w-full sm:w-auto">
              Open Studio
              <ArrowUpRight className="size-4" />
            </ButtonLink>
            <ButtonLink href="#styles" size="lg" variant="outline" className="w-full sm:w-auto">
              See all {LIVE_RECIPE_COUNT} styles
              <ArrowDownRight className="size-4" />
            </ButtonLink>
          </motion.div>
        </div>

        {/* Hero stage: real rendered output, switchable by style */}
        <motion.div
          initial={prefersReducedMotion ? false : { opacity: 0, y: 34, scale: 0.985 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          transition={{ duration: 0.95, delay: 0.36, ease: EASE }}
          className="relative mt-12 sm:mt-16"
        >
          <div className="grain relative overflow-hidden rounded-[28px] bg-night text-paper shadow-[0_70px_140px_-60px_rgba(12,12,13,0.65)] sm:rounded-[36px]">
            <div
              className="bg-blueprint-dark pointer-events-none absolute inset-0 opacity-50 [mask-image:radial-gradient(ellipse_at_center,black,transparent_78%)]"
              aria-hidden="true"
            />
            <div
              className="pointer-events-none absolute left-1/2 top-[-30%] h-[70%] w-[70%] -translate-x-1/2 rounded-full opacity-70 blur-3xl"
              style={{
                background: `radial-gradient(closest-side, ${palette.accent}38, transparent 72%)`,
              }}
              aria-hidden="true"
            />

            <div className="relative grid gap-8 p-5 sm:p-8 lg:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] lg:items-center lg:gap-8 lg:p-10 xl:gap-12">
              {/* Left editorial column */}
              <div className="flex flex-col lg:h-full lg:justify-between lg:py-2">
                <div>
                  <p className="flex items-center gap-2.5 font-mono text-[11px] font-medium uppercase tracking-[0.2em] text-paper/55">
                    <span
                      className="size-2 rounded-[2px]"
                      style={{ backgroundColor: palette.accent }}
                      aria-hidden="true"
                    />
                    Now playing · real render
                  </p>
                  <p className="mt-6 font-serif text-[clamp(3rem,4.6vw,4.4rem)] italic leading-[0.95] tracking-[-0.03em] text-paper">
                    {active.name}
                  </p>
                  <p className="mt-4 max-w-[300px] text-[15px] leading-relaxed text-paper/70">
                    {active.description}
                  </p>

                  <div className="mt-6 rounded-[16px] border border-white/10 bg-white/[0.04] px-4 py-3.5">
                    <p className="font-mono text-[9.5px] uppercase tracking-[0.18em] text-paper/40">
                      Script in this cut
                    </p>
                    <ul className="mt-2.5 space-y-1.5 text-[13px] leading-snug text-paper/60">
                      {active.script.map((line) => (
                        <li key={line}>
                          <ScriptLine line={line} />
                        </li>
                      ))}
                    </ul>
                  </div>
                </div>

                <dl className="mt-8 hidden grid-cols-3 gap-3 border-t border-white/10 pt-5 lg:grid">
                  <div>
                    <dt className="font-mono text-[9.5px] uppercase tracking-[0.16em] text-paper/40">
                      Output
                    </dt>
                    <dd className="mt-1.5 text-[14px] font-medium tracking-[-0.01em]">
                      {active.output.width}×{active.output.height}
                    </dd>
                  </div>
                  <div>
                    <dt className="font-mono text-[9.5px] uppercase tracking-[0.16em] text-paper/40">
                      Length
                    </dt>
                    <dd className="mt-1.5 text-[14px] font-medium tracking-[-0.01em]">
                      {formatDuration(active.output.durationMs / 1000)}
                    </dd>
                  </div>
                  <div>
                    <dt className="font-mono text-[9.5px] uppercase tracking-[0.16em] text-paper/40">
                      File
                    </dt>
                    <dd className="mt-1.5 text-[14px] font-medium tracking-[-0.01em]">
                      {formatBytes(active.output.sizeBytes)}
                    </dd>
                  </div>
                </dl>
              </div>

              {/* Centre: actual rendered MP4 */}
              <div className="flex flex-col items-center">
                <div className="relative w-[min(74vw,286px)] sm:w-[304px] lg:w-[318px] xl:w-[342px]">
                  <div
                    className="pointer-events-none absolute -inset-5 rounded-[36px] border border-white/10"
                    aria-hidden="true"
                  />
                  <div className="relative aspect-[9/16] overflow-hidden rounded-[26px] bg-black shadow-[0_30px_70px_-25px_rgba(0,0,0,0.85)] ring-1 ring-white/15">
                    <video
                      key={active.styleId}
                      src={active.videoUrl}
                      poster={active.posterUrl}
                      className="h-full w-full object-cover"
                      autoPlay
                      muted
                      loop
                      playsInline
                      controls
                      preload="metadata"
                      aria-label={`${active.name} style demo — real locally rendered short`}
                    />
                    <span className="pointer-events-none absolute left-3 top-3 rounded-full bg-black/65 px-2.5 py-1 font-mono text-[9px] uppercase tracking-[0.16em] text-white/85 backdrop-blur-sm">
                      Real MP4 · FFmpeg
                    </span>
                  </div>
                  <div className="mt-4 flex items-center justify-between px-1 font-mono text-[10px] uppercase tracking-[0.16em] text-paper/45">
                    <span>{active.name} · 001</span>
                    <span>9:16 · 30 fps</span>
                  </div>
                </div>
              </div>

              {/* Right: style picker and CTA */}
              <div className="flex flex-col lg:h-full lg:justify-between lg:py-2">
                <div>
                  <p className="font-mono text-[11px] font-medium uppercase tracking-[0.2em] text-paper/55">
                    Pick a rendered demo to preview
                  </p>
                  <div
                    role="radiogroup"
                    aria-label="Preview a rendered style"
                    className="mt-4 grid gap-1.5"
                  >
                    {STYLE_DEMOS.map((demo) => {
                      const selected = demo.styleId === active.styleId;
                      const demoPalette = getStyleDefaults(demo.styleId).palette;
                      return (
                        <button
                          key={demo.styleId}
                          type="button"
                          role="radio"
                          aria-checked={selected}
                          onClick={() => setActiveId(demo.styleId)}
                          className={cn(
                            "flex items-center justify-between gap-3 rounded-[13px] border px-3 py-2.5 text-left transition-colors",
                            selected
                              ? "border-white/30 bg-white/[0.11] text-paper"
                              : "border-white/10 bg-white/[0.03] text-paper/60 hover:border-white/20 hover:text-paper",
                          )}
                        >
                          <span className="flex min-w-0 items-center gap-2.5">
                            <span
                              className="flex h-7 w-6 shrink-0 items-center justify-center rounded-md border border-white/10"
                              style={{ backgroundColor: demoPalette.background }}
                              aria-hidden="true"
                            >
                              <span
                                className="h-1.5 w-3 rounded-full"
                                style={{ backgroundColor: demoPalette.accent }}
                              />
                            </span>
                            <span className="min-w-0">
                              <span className="block text-[13px] font-medium leading-tight">
                                {demo.name}
                              </span>
                              <span className="mt-0.5 block truncate font-mono text-[9px] uppercase tracking-[0.1em] text-paper/40">
                                {demo.bestFor.slice(0, 2).join(" · ")}
                              </span>
                            </span>
                          </span>
                          {selected ? (
                            <Check className="size-3.5 shrink-0" style={{ color: demoPalette.accent }} />
                          ) : (
                            <ArrowUpRight className="size-3.5 shrink-0 opacity-35" />
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="mt-6">
                  <ButtonLink
                    href={`/studio?style=${active.styleId}`}
                    variant="light"
                    size="md"
                    className="w-full"
                  >
                    Open this look in Studio
                    <ArrowUpRight className="size-4" />
                  </ButtonLink>
                  <p className="mt-3 flex items-start gap-2 text-[11.5px] leading-relaxed text-paper/45">
                    <span
                      className="mt-1.5 size-1.5 shrink-0 rounded-full bg-accent"
                      aria-hidden="true"
                    />
                    <span>{DEMO_DISCLOSURE}</span>
                  </p>
                </div>
              </div>
            </div>
          </div>
        </motion.div>
      </Container>
    </section>
  );
}

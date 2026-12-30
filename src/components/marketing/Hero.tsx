"use client";

import { motion, useReducedMotion } from "framer-motion";
import { ArrowDownRight, ArrowUpRight, CircleSlash, HardDrive, Type } from "lucide-react";
import { ButtonLink } from "@/components/ui/Button";
import { Container } from "@/components/ui/primitives";
import { DEFAULT_PROJECT } from "@/features/studio/constants";
import { BillboardStudy } from "@/features/studio/preview/BillboardStudy";

const EASE = [0.16, 1, 0.3, 1] as const;

const HERO_CHIPS = [
  { icon: Type, label: "Billboard style" },
  { icon: HardDrive, label: "Runs locally" },
  { icon: CircleSlash, label: "No render credits" },
] as const;

const HERO_SPECS = [
  ["Ratio", "9:16 · Reels, Shorts, TikTok"],
  ["Typeface", "Anton · editable in Studio"],
  ["Palette", "Ember · editable in Studio"],
  ["Layers", "Cut · Type · Motion · Camera · Sound"],
  ["Status", "Designed style study"],
] as const;

export function Hero() {
  const prefersReducedMotion = useReducedMotion();

  const fadeUp = (delay: number) => ({
    initial: prefersReducedMotion ? false : { opacity: 0, y: 22 },
    animate: { opacity: 1, y: 0 },
    transition: { duration: 0.8, delay, ease: EASE },
  });

  return (
    <section className="relative overflow-hidden pb-16 pt-[124px] sm:pb-24 sm:pt-[152px]">
      {/* Restrained backdrop: hairline grid fading into paper + one warm glow */}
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
                0.1
              </span>
              Local transcription is live
            </span>
            <span className="inline-flex items-center gap-2 rounded-full border border-line bg-white/75 px-3.5 py-1.5 text-[12.5px] font-medium text-ink-soft backdrop-blur">
              <span className="size-1.5 rounded-full bg-accent" aria-hidden="true" />
              Billboard style study is in Studio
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
            className="mt-6 max-w-[660px] text-balance text-[17px] leading-[1.55] text-muted sm:text-[19px]"
          >
            Zetta turns plain talking-head footage into cinematic short-form — oversized type
            behind the speaker, kinetic captions and camera moves that follow your voice.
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
            <ButtonLink href="#billboard" size="lg" variant="outline" className="w-full sm:w-auto">
              See the Billboard look
              <ArrowDownRight className="size-4" />
            </ButtonLink>
          </motion.div>
        </div>

        {/* ------------------------------------------------------------ */}
        {/*  Hero stage: designed style study, clearly labelled            */}
        {/* ------------------------------------------------------------ */}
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
                background:
                  "radial-gradient(closest-side, rgba(255,74,31,0.22), rgba(255,74,31,0) 72%)",
              }}
              aria-hidden="true"
            />

            <div className="relative grid gap-8 p-5 sm:p-8 lg:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] lg:items-center lg:gap-8 lg:p-10 xl:gap-12">
              {/* Left editorial column */}
              <div className="hidden lg:flex lg:h-full lg:flex-col lg:justify-between lg:py-2">
                <div>
                  <p className="flex items-center gap-2.5 font-mono text-[11px] font-medium uppercase tracking-[0.2em] text-paper/55">
                    <span className="size-2 rounded-[2px] bg-accent" aria-hidden="true" />
                    Now showing
                  </p>
                  <p className="mt-6 font-serif text-[clamp(3rem,4.6vw,4.4rem)] italic leading-[0.95] tracking-[-0.03em] text-paper">
                    Billboard
                  </p>
                  <p className="mt-5 max-w-[270px] text-[15px] leading-relaxed text-paper/65">
                    One giant word behind the speaker for every phrase. A thin lead caption cuts
                    in on the beat. The camera never sits still.
                  </p>
                </div>

                <dl className="mt-10 grid grid-cols-2 gap-4 border-t border-white/10 pt-6">
                  <div>
                    <dt className="font-mono text-[10px] uppercase tracking-[0.18em] text-paper/45">
                      Phrases
                    </dt>
                    <dd className="mt-1.5 text-[22px] font-medium tracking-[-0.03em]">4 in a loop</dd>
                  </div>
                  <div>
                    <dt className="font-mono text-[10px] uppercase tracking-[0.18em] text-paper/45">
                      Layers
                    </dt>
                    <dd className="mt-1.5 text-[22px] font-medium tracking-[-0.03em]">5 per edit</dd>
                  </div>
                </dl>
              </div>

              {/* Centre frame */}
              <div className="flex justify-center">
                <div className="relative w-[min(78vw,292px)] sm:w-[310px] lg:w-[330px] xl:w-[356px]">
                  <div
                    className="pointer-events-none absolute -inset-5 rounded-[36px] border border-white/10"
                    aria-hidden="true"
                  />
                  <div className="relative aspect-[9/16] overflow-hidden rounded-[26px] shadow-[0_30px_70px_-25px_rgba(0,0,0,0.85)] ring-1 ring-white/15">
                    <BillboardStudy
                      palette={DEFAULT_PROJECT.palette}
                      typography={DEFAULT_PROJECT.typography}
                      label="Style study"
                      className="absolute inset-0"
                    />
                  </div>
                  <div className="mt-4 flex items-center justify-between px-1 font-mono text-[10px] uppercase tracking-[0.16em] text-paper/45">
                    <span>Style study 001</span>
                    <span>9:16 · 2.8s / phrase</span>
                  </div>
                </div>
              </div>

              {/* Right spec column */}
              <div className="hidden lg:flex lg:h-full lg:flex-col lg:justify-between lg:py-2">
                <div>
                  <p className="font-mono text-[11px] font-medium uppercase tracking-[0.2em] text-paper/55">
                    In the frame
                  </p>
                  <dl className="mt-5">
                    {HERO_SPECS.map(([term, value]) => (
                      <div
                        key={term}
                        className="flex items-baseline justify-between gap-4 border-b border-white/10 py-3.5"
                      >
                        <dt className="shrink-0 font-mono text-[10px] uppercase tracking-[0.16em] text-paper/45">
                          {term}
                        </dt>
                        <dd className="text-right text-[13px] leading-snug text-paper/85">{value}</dd>
                      </div>
                    ))}
                  </dl>
                </div>

                <div className="mt-8">
                  <p className="rounded-[16px] border border-white/10 bg-white/[0.04] px-4 py-3.5 text-[12.5px] leading-relaxed text-paper/60">
                    A designed preview, not rendered footage. Real clip demos arrive with the
                    local engine.
                  </p>
                  <ButtonLink
                    href="/studio"
                    variant="outline-light"
                    size="md"
                    className="mt-3 w-full"
                  >
                    Open this look in Studio
                    <ArrowUpRight className="size-4" />
                  </ButtonLink>
                </div>
              </div>

              {/* Mobile summary under the frame */}
              <div className="flex flex-col gap-3 lg:hidden">
                <p className="text-center text-[13.5px] leading-relaxed text-paper/65">
                  A designed style study — not rendered footage. The same controls are live in
                  Studio.
                </p>
                <div className="flex justify-center">
                  <ButtonLink href="/studio" variant="outline-light" size="sm">
                    Open this look in Studio
                    <ArrowUpRight className="size-3.5" />
                  </ButtonLink>
                </div>
              </div>
            </div>
          </div>
        </motion.div>
      </Container>
    </section>
  );
}

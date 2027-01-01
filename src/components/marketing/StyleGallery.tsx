import Link from "next/link";
import { ArrowUpRight, Check, Play } from "lucide-react";
import { Badge, Container, SectionLabel } from "@/components/ui/primitives";
import { StyleSpecimen } from "@/components/marketing/StyleSpecimen";
import {
  DEMO_COUNT,
  DEMO_DISCLOSURE,
  LIVE_RECIPE_COUNT,
  STYLE_DEMOS,
} from "@/config/demos";
import { STYLE_CATALOG, getStyleDefaults } from "@/features/styles/catalog";

export function StyleGallery() {
  return (
    <section id="styles" className="py-16 sm:py-24">
      <Container>
        <div className="grid gap-6 lg:grid-cols-[1fr_auto] lg:items-end lg:gap-12">
          <div>
            <SectionLabel>
              {LIVE_RECIPE_COUNT} live recipes · {DEMO_COUNT} rendered demos
            </SectionLabel>
            <h2 className="mt-5 max-w-[780px] text-balance text-[clamp(2.5rem,5.4vw,4.6rem)] font-medium leading-[0.98] tracking-[-0.045em] text-ink">
              Twelve recipes. Real footage.{" "}
              <span className="font-serif font-normal italic tracking-[-0.025em]">
                Real MP4s.
              </span>
            </h2>
          </div>
          <p className="max-w-[380px] text-[16px] leading-relaxed text-muted lg:pb-1.5">
            Five cards below play an actual 8-second short rendered by the local FFmpeg engine.
            Every one of the {LIVE_RECIPE_COUNT} recipes is live in Studio; the other seven render
            on demand from your own media.
          </p>
        </div>

        <div className="mt-11 grid gap-x-4 gap-y-9 sm:grid-cols-2 md:grid-cols-3 xl:grid-cols-4 xl:gap-x-5">
          {STYLE_CATALOG.map((style) => {
            const demo = STYLE_DEMOS.find((item) => item.styleId === style.id);
            const palette = getStyleDefaults(style.id).palette;
            return (
              <article key={style.id} className="group flex min-w-0 flex-col">
                <div
                  className="relative overflow-hidden rounded-[22px] border border-black/10 p-2.5 shadow-[0_30px_60px_-38px_rgba(12,12,13,0.55)] transition-transform duration-500 group-hover:-translate-y-1"
                  style={{
                    background: `linear-gradient(160deg, ${palette.background} 0%, ${palette.background} 55%, ${palette.accent} 180%)`,
                  }}
                >
                  <div className="mb-2 flex items-center justify-between px-1 pt-0.5 font-mono text-[9px] uppercase tracking-[0.16em] text-white/70">
                    <span>
                      {String(style.order).padStart(2, "0")} / {style.name}
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <span
                        className="size-1.5 rounded-full"
                        style={{ backgroundColor: palette.accent }}
                        aria-hidden="true"
                      />
                      {demo ? "8s · MP4" : "Live recipe"}
                    </span>
                  </div>
                  <div className="relative aspect-[9/16] overflow-hidden rounded-[16px] bg-black">
                    {demo ? (
                      <>
                        <video
                          src={demo.videoUrl}
                          poster={demo.posterUrl}
                          controls
                          playsInline
                          preload="metadata"
                          className="h-full w-full object-cover"
                          aria-label={`${demo.name} style demo — real locally rendered short`}
                        />
                        <span className="pointer-events-none absolute right-2.5 top-2.5 inline-flex items-center gap-1 rounded-full bg-black/65 px-2 py-1 font-mono text-[8.5px] uppercase tracking-[0.14em] text-white/85 backdrop-blur-sm">
                          <Play className="size-2.5 fill-current" />
                          Play
                        </span>
                      </>
                    ) : (
                      <StyleSpecimen styleId={style.id} />
                    )}
                  </div>
                </div>

                <div className="mt-4 flex flex-1 flex-col px-0.5">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-[19px] font-medium leading-tight tracking-[-0.03em] text-ink">
                      {style.name}
                    </h3>
                    <Badge tone="live" dot>
                      Live
                    </Badge>
                  </div>
                  <p className="mt-2 text-[13.5px] leading-relaxed text-muted">{style.tagline}</p>
                  <p className="mt-3 font-mono text-[9.5px] uppercase tracking-[0.14em] text-faint">
                    {style.bestFor.slice(0, 2).join(" · ")}
                  </p>
                  <ul className="mt-3.5 space-y-1.5">
                    {style.highlights.slice(0, 2).map((highlight) => (
                      <li
                        key={highlight}
                        className="flex items-start gap-2 text-[12px] leading-snug text-ink-soft"
                      >
                        <Check
                          className="mt-0.5 size-3 shrink-0"
                          style={{ color: palette.accent }}
                          strokeWidth={2.6}
                        />
                        <span>{highlight}</span>
                      </li>
                    ))}
                  </ul>
                  <Link
                    href={`/studio?style=${style.id}`}
                    className="mt-4 inline-flex items-center gap-1.5 self-start rounded-full border border-line-strong bg-white/70 px-3 py-1.5 text-[12px] font-medium text-ink transition-colors hover:border-ink hover:bg-ink hover:text-paper"
                  >
                    Use {style.name}
                    <ArrowUpRight className="size-3.5" />
                  </Link>
                </div>
              </article>
            );
          })}
        </div>

        <div className="mt-9 flex flex-col gap-3 rounded-[20px] border border-line bg-white/55 px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
          <p className="max-w-[760px] text-[12.5px] leading-relaxed text-muted">
            <span className="font-medium text-ink-soft">How these demos were made: </span>
            {DEMO_DISCLOSURE} Read the full recipe breakdown on the{" "}
            <Link href="/styles" className="font-medium text-ink underline decoration-line-strong underline-offset-4 hover:decoration-ink">
              styles page
            </Link>
            .
          </p>
          <Link
            href="/styles"
            className="inline-flex shrink-0 items-center gap-1.5 text-[12.5px] font-medium text-ink transition-colors hover:text-accent-deep"
          >
            Compare all 12 recipes
            <ArrowUpRight className="size-3.5" />
          </Link>
        </div>
      </Container>
    </section>
  );
}

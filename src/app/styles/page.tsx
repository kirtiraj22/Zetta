import type { Metadata } from "next";
import Link from "next/link";
import {
  ArrowUpRight,
  Camera,
  Captions,
  Check,
  Palette,
  Scissors,
  Type as TypeIcon,
  Volume2,
} from "lucide-react";
import { Navbar } from "@/components/marketing/Navbar";
import { Footer } from "@/components/marketing/Footer";
import { StyleSpecimen } from "@/components/marketing/StyleSpecimen";
import { Badge, Container, SectionLabel } from "@/components/ui/primitives";
import { ButtonLink } from "@/components/ui/Button";
import { DEMO_DISCLOSURE, LIVE_RECIPE_COUNT, STYLE_DEMOS } from "@/config/demos";
import { STYLE_CATALOG, getStyleDefaults } from "@/features/styles/catalog";
import { FONT_OPTIONS } from "@/features/studio/constants";

export const metadata: Metadata = {
  title: "12 live styles",
  description:
    "Compare Zetta's 12 editing recipes — Billboard, Eclipse, Layercut, Afterglow, Gridlock, Documentary, Newsprint, Sketchbook, Cinematic, Retro, Explainer and Minimal — with five real locally rendered demo MP4s and editable Studio defaults.",
};

const LAYER_ICONS = [
  { icon: Scissors, label: "Multi-source cut plan" },
  { icon: TypeIcon, label: "Display type & captions" },
  { icon: Captions, label: "Titles, graphics & callouts" },
  { icon: Camera, label: "Camera moves & grade" },
  { icon: Volume2, label: "Procedural sound & audio mix" },
] as const;

function paletteName(presetId: string): string {
  return presetId.charAt(0).toUpperCase() + presetId.slice(1);
}

function DemoFootage({ style }: { style: (typeof STYLE_CATALOG)[number] }) {
  const id = style.id;
  const demo = STYLE_DEMOS.find((item) => item.styleId === id);
  const defaults = getStyleDefaults(id);
  const font = FONT_OPTIONS.find((option) => option.id === defaults.typography.fontId);
  const palette = defaults.palette;

  const lines = demo
    ? demo.script.map((line) =>
        line.split(/(\*[^*]+\*)/g).map((part, index) =>
          part.startsWith("*") && part.endsWith("*") ? (
            <span key={index} className="font-medium text-ink">
              {part.slice(1, -1)}
            </span>
          ) : (
            <span key={index}>{part}</span>
          ),
        ),
      )
    : [];

  return (
    <article
      id={id}
      className="scroll-mt-28 border-t border-line-strong py-12 first:border-t-0 first:pt-0 sm:py-16"
    >
      <div className="grid gap-8 lg:grid-cols-[minmax(0,430px)_minmax(0,1fr)] lg:items-start lg:gap-14 xl:gap-20">
        {/* Real rendered demo, or an honest recipe study when no demo exists */}
        <div className="mx-auto w-full max-w-[390px] lg:sticky lg:top-28">
          <div
            className="rounded-[28px] border border-black/10 p-3 shadow-[0_40px_80px_-48px_rgba(12,12,13,0.55)] sm:p-4"
            style={{
              background: `linear-gradient(160deg, ${palette.background} 0%, ${palette.background} 58%, ${palette.accent} 190%)`,
            }}
          >
            <div className="mb-2.5 flex items-center justify-between px-1 font-mono text-[10px] uppercase tracking-[0.16em] text-white/70">
              <span className="inline-flex items-center gap-2">
                <span
                  className="size-2 rounded-[2px]"
                  style={{ backgroundColor: palette.accent }}
                  aria-hidden="true"
                />
                {demo ? `Real render · ${style.name}` : `Recipe study · ${style.name}`}
              </span>
              <span>{demo ? "9:16 · 30 fps" : "Live · Studio"}</span>
            </div>
            <div className="mx-auto aspect-[9/16] max-w-[320px] overflow-hidden rounded-[20px] bg-black">
              {demo ? (
                <video
                  src={demo.videoUrl}
                  poster={demo.posterUrl}
                  controls
                  playsInline
                  preload="metadata"
                  className="h-full w-full object-cover"
                  aria-label={`${demo.name} style demo — real locally rendered short`}
                />
              ) : (
                <StyleSpecimen styleId={id} />
              )}
            </div>
            <div className="mt-3 flex flex-wrap items-center justify-between gap-2 px-1 font-mono text-[9.5px] uppercase tracking-[0.13em] text-white/55">
              {demo ? (
                <>
                  <span>
                    {demo.output.width}×{demo.output.height} · 8s
                  </span>
                  <Link
                    href={demo.footage.url}
                    target="_blank"
                    rel="noreferrer"
                    className="underline decoration-white/25 underline-offset-4 transition-colors hover:text-white"
                  >
                    Footage: {demo.footage.label}
                  </Link>
                </>
              ) : (
                <>
                  <span>No pre-rendered demo clip</span>
                  <Link
                    href={`/studio?style=${id}`}
                    className="underline decoration-white/25 underline-offset-4 transition-colors hover:text-white"
                  >
                    Render yours in Studio
                  </Link>
                </>
              )}
            </div>
          </div>
        </div>

        {/* Recipe details */}
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-mono text-[11px] font-medium uppercase tracking-[0.18em] text-faint">
              Style {String(style.order).padStart(2, "0")} / {LIVE_RECIPE_COUNT}
            </span>
            <Badge tone="live" dot>
              Live recipe
            </Badge>
          </div>
          <h2 className="mt-3 text-[clamp(2.3rem,4.6vw,3.9rem)] font-medium leading-[0.96] tracking-[-0.045em] text-ink">
            {style.name}
          </h2>
          <p className="mt-4 max-w-[600px] font-serif text-[clamp(1.35rem,2.2vw,1.85rem)] italic leading-[1.2] tracking-[-0.02em] text-ink-soft">
            {style.tagline}
          </p>
          <p className="mt-4 max-w-[620px] text-[15.5px] leading-relaxed text-muted">
            {style.description}
          </p>

          <div className="mt-7 flex flex-wrap gap-2">
            {style.bestFor.map((item) => (
              <span
                key={item}
                className="rounded-full border border-line bg-white/65 px-3 py-1.5 text-[12px] font-medium text-ink-soft"
              >
                {item}
              </span>
            ))}
          </div>

          <dl className="mt-7 grid gap-x-6 gap-y-4 rounded-[20px] border border-line bg-white/55 p-4 sm:grid-cols-3 sm:p-5">
            <div>
              <dt className="flex items-center gap-1.5 font-mono text-[9.5px] uppercase tracking-[0.16em] text-faint">
                <TypeIcon className="size-3" />
                Default type
              </dt>
              <dd className="mt-1.5 text-[13.5px] font-medium text-ink">
                {font?.name ?? defaults.typography.fontId}
              </dd>
            </div>
            <div>
              <dt className="flex items-center gap-1.5 font-mono text-[9.5px] uppercase tracking-[0.16em] text-faint">
                <Palette className="size-3" />
                Default palette
              </dt>
              <dd className="mt-1.5 flex items-center gap-2 text-[13.5px] font-medium text-ink">
                <span className="flex -space-x-1">
                  {[palette.background, palette.foreground, palette.accent].map((color) => (
                    <span
                      key={color}
                      className="size-4 rounded-full border border-black/15"
                      style={{ backgroundColor: color }}
                    />
                  ))}
                </span>
                {paletteName(defaults.palette.presetId)}
              </dd>
            </div>
            <div>
              <dt className="font-mono text-[9.5px] uppercase tracking-[0.16em] text-faint">
                Pacing
              </dt>
              <dd className="mt-1.5 text-[13px] leading-snug text-ink">{style.pacingNote}</dd>
            </div>
          </dl>

          <div className="mt-7 grid gap-6 md:grid-cols-2">
            <div>
              <h3 className="font-mono text-[10px] font-medium uppercase tracking-[0.18em] text-faint">
                What the recipe renders
              </h3>
              <ul className="mt-3 space-y-2.5">
                {style.highlights.map((highlight) => (
                  <li key={highlight} className="flex items-start gap-2.5 text-[13.5px] leading-snug text-ink-soft">
                    <Check
                      className="mt-0.5 size-3.5 shrink-0"
                      style={{ color: palette.accent }}
                      strokeWidth={2.8}
                    />
                    <span>{highlight}</span>
                  </li>
                ))}
              </ul>
            </div>
            <div>
              {demo ? (
                <>
                  <h3 className="font-mono text-[10px] font-medium uppercase tracking-[0.18em] text-faint">
                    Script in the demo render
                  </h3>
                  <ol className="mt-3 space-y-2 border-l border-line-strong pl-4">
                    {lines.map((line, index) => (
                      <li key={index} className="text-[13px] leading-relaxed text-muted">
                        {line}
                      </li>
                    ))}
                  </ol>
                  <p className="mt-3 text-[11.5px] leading-relaxed text-faint">
                    *word* marks the emphasized phrase lead. Demo uses scripted manual copy with
                    procedural sound.
                  </p>
                </>
              ) : (
                <>
                  <h3 className="font-mono text-[10px] font-medium uppercase tracking-[0.18em] text-faint">
                    Recipe grammar
                  </h3>
                  <dl className="mt-3 space-y-2.5 border-l border-line-strong pl-4 text-[12.5px] leading-snug">
                    <div>
                      <dt className="font-mono text-[9px] uppercase tracking-[0.14em] text-faint">
                        Word placement
                      </dt>
                      <dd className="mt-0.5 text-ink-soft">{style.treatment?.wordPlacement ?? "Default"}</dd>
                    </div>
                    <div>
                      <dt className="font-mono text-[9px] uppercase tracking-[0.14em] text-faint">
                        Caption style
                      </dt>
                      <dd className="mt-0.5 text-ink-soft">{style.treatment?.captionStyle ?? "Default"}</dd>
                    </div>
                    <div>
                      <dt className="font-mono text-[9px] uppercase tracking-[0.14em] text-faint">
                        Motion
                      </dt>
                      <dd className="mt-0.5 text-ink-soft">{style.treatment?.motion ?? "Default"}</dd>
                    </div>
                  </dl>
                  <p className="mt-3 text-[11.5px] leading-relaxed text-faint">
                    This recipe is implemented and renders in Studio. There is no pre-rendered demo
                    clip on this site yet, so the panel above is a labeled style study of its live
                    defaults — not a video.
                  </p>
                </>
              )}
            </div>
          </div>

          <div className="mt-8 flex flex-col gap-3 sm:flex-row sm:items-center">
            <ButtonLink href={`/studio?style=${id}`} size="lg">
              Use {style.name} in Studio
              <ArrowUpRight className="size-4" />
            </ButtonLink>
            <Link
              href={`/studio?style=${id}`}
              className="inline-flex items-center gap-1.5 self-start px-1 text-[12.5px] font-medium text-muted transition-colors hover:text-ink"
            >
              Style defaults apply automatically
              <ArrowUpRight className="size-3.5" />
            </Link>
          </div>

          <div className="mt-7 flex flex-wrap gap-x-5 gap-y-2 border-t border-line pt-5">
            {LAYER_ICONS.map(({ icon: Icon, label }) => (
              <span key={label} className="inline-flex items-center gap-1.5 text-[11.5px] text-muted">
                <Icon className="size-3.5 text-ink-soft" />
                {label}
              </span>
            ))}
          </div>
        </div>
      </div>
    </article>
  );
}

export default function StylesPage() {
  return (
    <>
      <Navbar />
      <main id="main">
        <section className="relative overflow-hidden pb-12 pt-[124px] sm:pb-16 sm:pt-[148px]">
          <div
            className="bg-blueprint pointer-events-none absolute inset-x-0 top-0 h-[520px] opacity-70 [mask-image:linear-gradient(to_bottom,black,transparent)]"
            aria-hidden="true"
          />
          <Container className="relative">
            <SectionLabel>Style catalog</SectionLabel>
            <div className="mt-5 grid gap-6 lg:grid-cols-[1fr_auto] lg:items-end lg:gap-14">
              <h1 className="max-w-[860px] text-balance text-[clamp(2.8rem,6.4vw,5.5rem)] font-medium leading-[0.94] tracking-[-0.05em] text-ink">
                Twelve ways to cut a short.{" "}
                <span className="font-serif font-normal italic tracking-[-0.025em] text-accent">
                  All real.
                </span>
              </h1>
              <p className="max-w-[390px] text-[16px] leading-relaxed text-muted lg:pb-2">
                Each style is a complete, versioned recipe — not a colour filter. Pick one in the
                Studio and the type, palette, pacing, cuts, grade, camera moves and sound all
                switch together. Five recipes include a real locally rendered demo below; all 12
                render on demand.
              </p>
            </div>

            <div className="mt-9 flex flex-wrap gap-2">
              {STYLE_CATALOG.map((style) => {
                const palette = getStyleDefaults(style.id).palette;
                return (
                  <a
                    key={style.id}
                    href={`#${style.id}`}
                    className="inline-flex items-center gap-2 rounded-full border border-line bg-white/65 px-3.5 py-2 text-[12.5px] font-medium text-ink-soft transition-colors hover:border-ink hover:text-ink"
                  >
                    <span
                      className="size-2 rounded-full"
                      style={{ backgroundColor: palette.accent }}
                      aria-hidden="true"
                    />
                    {style.name}
                  </a>
                );
              })}
            </div>

            <p className="mt-7 max-w-[900px] rounded-[16px] border border-line bg-white/55 px-4 py-3 text-[12.5px] leading-relaxed text-muted">
              <span className="font-medium text-ink-soft">About these demos: </span>
              {DEMO_DISCLOSURE} Start with{" "}
              <Link
                href="/studio?style=billboard"
                className="font-medium text-ink underline decoration-line-strong underline-offset-4"
              >
                Billboard in the Studio
              </Link>{" "}
              or open the{" "}
              <Link
                href="/renders"
                className="font-medium text-ink underline decoration-line-strong underline-offset-4"
              >
                output library
              </Link>
              .
            </p>
          </Container>
        </section>

        <section className="pb-16 sm:pb-24">
          <Container>
            {STYLE_CATALOG.map((style) => (
              <DemoFootage key={style.id} style={style} />
            ))}
          </Container>
        </section>

        <section className="pb-20 sm:pb-28">
          <Container>
            <div className="grain relative overflow-hidden rounded-[28px] bg-night px-6 py-10 text-paper sm:rounded-[36px] sm:px-10 sm:py-12">
              <div
                className="pointer-events-none absolute right-[-10%] top-[-30%] h-[75%] w-[55%] rounded-full opacity-70 blur-3xl"
                style={{
                  background:
                    "radial-gradient(closest-side, rgba(255,74,31,0.22), transparent 72%)",
                }}
                aria-hidden="true"
              />
              <div className="relative flex flex-col justify-between gap-6 lg:flex-row lg:items-center">
                <div>
                  <p className="font-mono text-[10px] uppercase tracking-[0.18em] text-paper/45">
                    Prefer to just make one?
                  </p>
                  <h2 className="mt-2 text-balance text-[clamp(1.9rem,3.6vw,3rem)] font-medium leading-[1] tracking-[-0.04em]">
                    Import your media. Pick a style.{" "}
                    <span className="font-serif font-normal italic text-accent">
                      Render it here.
                    </span>
                  </h2>
                </div>
                <div className="flex shrink-0 flex-col gap-2.5 sm:flex-row">
                  <ButtonLink href="/studio" size="lg" variant="light">
                    Open Studio
                    <ArrowUpRight className="size-4" />
                  </ButtonLink>
                  <ButtonLink href="/studio?style=eclipse" size="lg" variant="outline-light">
                    Try Eclipse
                  </ButtonLink>
                </div>
              </div>
            </div>
          </Container>
        </section>
      </main>
      <Footer />
    </>
  );
}

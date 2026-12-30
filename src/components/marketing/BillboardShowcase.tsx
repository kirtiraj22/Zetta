import Link from "next/link";
import { ArrowUpRight, Lock } from "lucide-react";
import { Badge, Container, SectionLabel } from "@/components/ui/primitives";
import { buttonStyles } from "@/components/ui/Button";
import { UPCOMING_STYLES } from "@/features/studio/constants";
import { cn } from "@/lib/utils";
import { BeforeAfter } from "./BeforeAfter";

const RECIPE_ROWS = [
  {
    index: "01",
    title: "Cut",
    detail: "Pauses, breaths and retakes trimmed tight — one phrase at a time.",
  },
  {
    index: "02",
    title: "Type",
    detail: "An oversized word for each phrase, set behind the speaker in Anton, Archivo or serif.",
  },
  {
    index: "03",
    title: "Caption",
    detail: "A thin lead line slides in under the word: “Say it”, “Make it”, “Keep it”.",
  },
  {
    index: "04",
    title: "Camera",
    detail: "A slow push-in on every phrase, resetting on the cut so the frame breathes.",
  },
  {
    index: "05",
    title: "Sound",
    detail: "Low impacts and whooshes under the voice, tuned not to fight the words.",
  },
] as const;

const DISPLAYED_TABS = UPCOMING_STYLES.slice(0, 2);

export function BillboardShowcase() {
  return (
    <section id="billboard" className="py-16 sm:py-24">
      <Container>
        {/* Section header */}
        <div className="mb-10 grid gap-6 lg:grid-cols-[1.15fr_0.85fr] lg:items-end lg:gap-12">
          <div>
            <SectionLabel>The style · 01</SectionLabel>
            <h2 className="mt-5 max-w-[720px] text-balance text-[clamp(2.5rem,5.4vw,4.6rem)] font-medium leading-[0.98] tracking-[-0.045em] text-ink">
              One giant word.
              <br />
              <span className="font-serif font-normal italic tracking-[-0.025em]">Behind</span> the speaker.
            </h2>
          </div>
          <div className="lg:pb-1.5">
            <p className="max-w-[430px] text-[16.5px] leading-relaxed text-muted">
              Billboard is Zetta&apos;s first signature recipe. Your phrase becomes the backdrop,
              the speaker stays the hero, and every layer is tuned in the Studio before a frame
              is ever rendered.
            </p>
            <div className="mt-4 flex flex-wrap items-center gap-2">
              <Badge tone="live" dot>
                In Studio · style study
              </Badge>
              <Badge tone="neutral">Render engine in development</Badge>
            </div>
          </div>
        </div>

        {/* Before / after studio card */}
        <div className="rounded-[28px] border border-line bg-paper-deep/75 p-3 sm:rounded-[34px] sm:p-5 lg:p-6">
          {/* Style tabs: only Billboard is live; upcoming styles are labels, not dead buttons */}
          <div className="mb-5 flex flex-wrap items-center gap-x-3 gap-y-2 sm:mb-6">
            <div
              role="tablist"
              aria-label="Style demo"
              className="flex flex-wrap items-center gap-1 rounded-full border border-line bg-white/75 p-1.5"
            >
              <button
                type="button"
                role="tab"
                id="style-tab-billboard"
                aria-selected="true"
                aria-controls="style-demo-panel"
                className="inline-flex h-9 items-center gap-2 rounded-full bg-ink px-4 text-[13px] font-medium leading-none text-paper"
              >
                Billboard
                <span className="rounded-full bg-accent px-1.5 py-0.5 font-mono text-[8.5px] uppercase tracking-[0.1em] text-ink">
                  Live
                </span>
              </button>
              {DISPLAYED_TABS.map((style) => (
                <span
                  key={style.id}
                  className="inline-flex h-9 items-center gap-1.5 rounded-full px-3.5 text-[13px] font-medium leading-none text-muted"
                  title={`${style.name} is still in design`}
                >
                  {style.name}
                  <Lock className="size-3 text-faint" aria-hidden="true" />
                  <span className="sr-only">(not available yet)</span>
                </span>
              ))}
            </div>
            <span className="font-mono text-[10px] uppercase tracking-[0.16em] text-muted lg:ml-auto">
              Designed preview · not rendered footage
            </span>
          </div>

          <div
            id="style-demo-panel"
            role="tabpanel"
            aria-labelledby="style-tab-billboard"
            className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_330px] xl:grid-cols-[minmax(0,1fr)_352px]"
          >
            {/* Before / after */}
            <div className="rounded-[24px] border border-line bg-[linear-gradient(180deg,#f3f0ea_0%,#e7e1d7_100%)] px-3 py-6 sm:px-8 sm:py-8">
              <BeforeAfter />
            </div>

            {/* Recipe sheet */}
            <aside className="flex flex-col rounded-[24px] border border-line bg-white/85 p-5 sm:p-6">
              <p className="font-mono text-[10px] font-medium uppercase tracking-[0.18em] text-muted">
                The Billboard recipe
              </p>
              <h3 className="mt-2 text-[22px] font-medium leading-tight tracking-[-0.03em] text-ink">
                Five layers, one phrase clock.
              </h3>

              <ul className="mt-5 flex-1">
                {RECIPE_ROWS.map((row) => (
                  <li
                    key={row.index}
                    className="grid grid-cols-[30px_64px_minmax(0,1fr)] gap-2 border-t border-line py-3.5 first:border-t-0 first:pt-0"
                  >
                    <span className="font-mono text-[10px] leading-5 tracking-[0.1em] text-faint">
                      {row.index}
                    </span>
                    <span className="text-[13px] font-semibold leading-5 tracking-[-0.01em] text-ink">
                      {row.title}
                    </span>
                    <span className="text-[12.5px] leading-5 text-muted">{row.detail}</span>
                  </li>
                ))}
              </ul>

              <Link href="/studio" className={buttonStyles({ variant: "primary", size: "md", className: "mt-6 w-full" })}>
                Open Billboard in Studio
                <ArrowUpRight className="size-4" />
              </Link>
              <p className="mt-3 text-center text-[11.5px] leading-relaxed text-muted">
                Tune typeface, colour and ratio live. Nothing to install, nothing to upload.
              </p>
            </aside>
          </div>
        </div>

        {/* Next on the bench */}
        <div className="mt-14 sm:mt-16">
          <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
            <div>
              <SectionLabel>Next on the bench</SectionLabel>
              <h3 className="mt-3 text-[clamp(1.6rem,2.7vw,2.25rem)] font-medium leading-tight tracking-[-0.035em] text-ink">
                More looks, same engine.
              </h3>
            </div>
            <p className="max-w-[340px] text-[13.5px] leading-relaxed text-muted">
              Each style is a versioned recipe of type, motion and sound — not a one-off template.
            </p>
          </div>

          <div className="grid gap-4 md:grid-cols-3">
            {UPCOMING_STYLES.map((style) => (
              <article
                key={style.id}
                className="group overflow-hidden rounded-[24px] border border-line bg-white/60 transition-[border-color,transform] duration-300 hover:-translate-y-0.5 hover:border-line-strong"
              >
                <div
                  className="relative flex aspect-[16/10] items-end overflow-hidden p-5"
                  style={{
                    background: `radial-gradient(120% 100% at 20% 0%, ${style.art.from} 0%, ${style.art.to} 100%)`,
                  }}
                >
                  <div
                    className="absolute -right-10 top-2 font-billboard text-[130px] uppercase leading-none opacity-[0.12] transition-transform duration-500 group-hover:-translate-x-2"
                    style={{ color: style.art.accent }}
                    aria-hidden="true"
                  >
                    {style.name.slice(0, 2)}
                  </div>
                  <span
                    className="relative font-billboard text-[clamp(2rem,3.4vw,2.75rem)] uppercase leading-[0.9] tracking-[-0.01em]"
                    style={{ color: style.art.accent }}
                  >
                    {style.art.glyph}
                  </span>
                  <span className="absolute right-4 top-4">
                    <Badge tone="dark">{style.status}</Badge>
                  </span>
                </div>
                <div className="p-5">
                  <div className="flex items-center justify-between gap-2">
                    <h4 className="text-[17px] font-medium tracking-[-0.02em] text-ink">{style.name}</h4>
                    <span
                      className={cn(
                        "font-mono text-[9.5px] uppercase tracking-[0.16em]",
                        style.id === "layercut" ? "text-accent-deep" : "text-muted",
                      )}
                    >
                      {style.id === "layercut" ? "Next up" : "Sketch"}
                    </span>
                  </div>
                  <p className="mt-2 text-[13px] leading-relaxed text-muted">{style.idea}</p>
                </div>
              </article>
            ))}
          </div>
        </div>
      </Container>
    </section>
  );
}

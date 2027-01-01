import { ArrowUpRight, Check, Lock, Minus } from "lucide-react";
import { Badge, Container, SectionLabel } from "@/components/ui/primitives";
import { ButtonLink } from "@/components/ui/Button";
import { PLANS } from "@/features/commercial/plans";
import { cn } from "@/lib/utils";

export function Pricing() {
  return (
    <section id="pricing" className="py-16 sm:py-24">
      <Container>
        <div className="mx-auto max-w-[780px] text-center">
          <SectionLabel className="justify-center">Pricing</SectionLabel>
          <h2 className="mt-5 text-balance text-[clamp(2.5rem,5.4vw,4.6rem)] font-medium leading-[0.98] tracking-[-0.045em] text-ink">
            Free to explore.{" "}
            <span className="font-serif font-normal italic tracking-[-0.025em]">Fair to own.</span>
          </h2>
          <p className="mx-auto mt-5 max-w-[580px] text-[16.5px] leading-relaxed text-muted">
            No credits, no usage meters, no render-count anxiety. Everything live today —
            12 recipes, multi-source editing, the local MCP server, local transcription and local
            MP4 rendering — is free in this build. Paid licences and checkout are planned, not
            connected.
          </p>
        </div>

        <div className="mt-12 grid items-stretch gap-4 lg:grid-cols-3 lg:gap-5">
          {PLANS.map((plan) => {
            const dark = Boolean(plan.featured);
            return (
              <article
                key={plan.id}
                className={cn(
                  "relative flex flex-col rounded-[26px] border p-6 sm:p-7",
                  dark
                    ? "grain overflow-hidden border-night bg-night text-paper shadow-[0_50px_100px_-50px_rgba(12,12,13,0.65)] lg:-translate-y-2"
                    : "border-line bg-white/65 text-ink",
                )}
              >
                {dark ? (
                  <div
                    className="pointer-events-none absolute right-[-25%] top-[-25%] h-[60%] w-[70%] rounded-full opacity-80 blur-3xl"
                    style={{
                      background:
                        "radial-gradient(closest-side, rgba(255,74,31,0.3), transparent 70%)",
                    }}
                    aria-hidden="true"
                  />
                ) : null}

                <div className="relative flex items-center justify-between gap-2">
                  <h3
                    className={cn(
                      "text-[17px] font-medium tracking-[-0.02em]",
                      dark ? "text-paper" : "text-ink",
                    )}
                  >
                    {plan.name}
                  </h3>
                  {dark ? (
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-accent px-2.5 py-1 text-[11px] font-medium leading-none text-ink">
                      <span className="size-1.5 rounded-full bg-ink" aria-hidden="true" />
                      {plan.badge}
                    </span>
                  ) : (
                    <Badge tone={plan.availability === "available" ? "live" : "planned"} dot={plan.availability === "available"}>
                      {plan.badge}
                    </Badge>
                  )}
                </div>

                <div className="relative mt-6 flex items-end gap-2">
                  <span
                    className={cn(
                      "text-[58px] font-medium leading-[0.9] tracking-[-0.055em] tabular-nums",
                      dark ? "text-paper" : "text-ink",
                    )}
                  >
                    {plan.price}
                  </span>
                  <span
                    className={cn(
                      "pb-1.5 text-[13px]",
                      dark ? "text-paper/55" : "text-muted",
                    )}
                  >
                    {plan.priceSuffix}
                  </span>
                </div>
                <p
                  className={cn(
                    "relative mt-2 font-mono text-[10px] uppercase tracking-[0.16em]",
                    dark ? "text-paper/45" : "text-faint",
                  )}
                >
                  {plan.priceNote}
                </p>

                <p
                  className={cn(
                    "relative mt-4 text-[14px] leading-relaxed",
                    dark ? "text-paper/65" : "text-muted",
                  )}
                >
                  {plan.tagline}
                </p>

                <div
                  className={cn(
                    "relative my-6 h-px",
                    dark ? "bg-white/10" : "bg-line",
                  )}
                />

                <ul className="relative flex-1 space-y-3">
                  {plan.features.map((feature) => (
                    <li
                      key={feature.label}
                      className={cn(
                        "flex items-start gap-2.5 text-[13.5px] leading-snug",
                        feature.included
                          ? dark
                            ? "text-paper/85"
                            : "text-ink-soft"
                          : dark
                            ? "text-paper/35"
                            : "text-faint",
                      )}
                    >
                      <span
                        className={cn(
                          "mt-px flex size-[18px] shrink-0 items-center justify-center rounded-full",
                          feature.included
                            ? dark
                              ? "bg-accent text-ink"
                              : "bg-ink text-paper"
                            : dark
                              ? "border border-white/15"
                              : "border border-line-strong",
                        )}
                        aria-hidden="true"
                      >
                        {feature.included ? (
                          <Check className="size-3" strokeWidth={3} />
                        ) : (
                          <Minus className="size-3" />
                        )}
                      </span>
                      <span>{feature.label}</span>
                    </li>
                  ))}
                </ul>

                <div className="relative mt-7">
                  {plan.cta.kind === "studio" ? (
                    <ButtonLink href="/studio" size="lg" className="w-full">
                      {plan.cta.label}
                      <ArrowUpRight className="size-4" />
                    </ButtonLink>
                  ) : (
                    <>
                      <div
                        className={cn(
                          "flex items-center justify-center gap-2 rounded-[14px] border border-dashed px-4 py-3.5 text-center text-[13px] font-medium leading-snug",
                          dark
                            ? "border-white/20 bg-white/[0.04] text-paper/70"
                            : "border-line-strong bg-paper/60 text-muted",
                        )}
                        role="status"
                      >
                        <Lock className="size-3.5 shrink-0" aria-hidden="true" />
                        {plan.cta.label}
                      </div>
                      {plan.cta.note ? (
                        <p
                          className={cn(
                            "mt-2.5 text-center text-[11.5px] leading-snug",
                            dark ? "text-paper/45" : "text-faint",
                          )}
                        >
                          {plan.cta.note}
                        </p>
                      ) : null}
                    </>
                  )}
                </div>
              </article>
            );
          })}
        </div>

        <p className="mx-auto mt-6 max-w-[760px] text-center text-[12px] leading-relaxed text-muted">
          Prices shown are planned launch prices for transparency — nothing is charged in this
          build, no checkout is connected, and rendering is unlocked for free today. Purchases,
          subscriptions and licence activation will be handled server-side by Dodo Payments when
          licences open.
        </p>
      </Container>
    </section>
  );
}

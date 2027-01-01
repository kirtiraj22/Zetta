import { ArrowUpRight } from "lucide-react";
import { ButtonLink } from "@/components/ui/Button";
import { Container, SectionLabel } from "@/components/ui/primitives";

export function FinalCta() {
  return (
    <section className="pb-20 pt-4 sm:pb-28">
      <Container>
        <div className="grain relative overflow-hidden rounded-[32px] bg-night px-6 py-16 text-center text-paper sm:rounded-[40px] sm:px-10 sm:py-24">
          <div
            className="pointer-events-none absolute left-1/2 top-[-30%] h-[75%] w-[70%] -translate-x-1/2 rounded-full opacity-80 blur-3xl"
            style={{
              background: "radial-gradient(closest-side, rgba(255,74,31,0.28), transparent 72%)",
            }}
            aria-hidden="true"
          />
          <span
            className="pointer-events-none absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 select-none whitespace-nowrap font-billboard text-[36vw] uppercase leading-none tracking-[-0.02em] text-transparent sm:text-[27vw] [-webkit-text-stroke:1px_rgba(245,242,236,0.08)]"
            aria-hidden="true"
          >
            Zetta
          </span>

          <div className="relative">
            <SectionLabel tone="light" className="justify-center">
              Start in the Studio
            </SectionLabel>
            <h2 className="mx-auto mt-5 max-w-[920px] text-balance text-[clamp(2.7rem,6.4vw,5.7rem)] font-medium leading-[0.94] tracking-[-0.05em] text-paper">
              Your next short deserves a{" "}
              <span className="font-serif font-normal italic tracking-[-0.025em] text-accent">
                system.
              </span>
            </h2>
            <p className="mx-auto mt-6 max-w-[530px] text-balance text-[16px] leading-relaxed text-paper/65">
              Import video, images or audio, choose one of 12 live recipes and generate a real MP4
              on your own machine. Shape a multi-source timeline if you want, or let the recipe
              handle the edit automatically. No account, no cloud upload, no render credits.
            </p>
            <div className="mt-8 flex flex-col items-center justify-center gap-3 sm:flex-row">
              <ButtonLink href="/studio" size="lg" variant="light" className="w-full sm:w-auto">
                Open Studio
                <ArrowUpRight className="size-4" />
              </ButtonLink>
              <ButtonLink
                href="/styles"
                size="lg"
                variant="outline-light"
                className="w-full sm:w-auto"
              >
                Explore the styles
              </ButtonLink>
            </div>
            <p className="mt-6 font-mono text-[10px] uppercase tracking-[0.18em] text-paper/40">
              12 live recipes · multi-source Studio · local MCP server · payments not connected
            </p>
          </div>
        </div>
      </Container>
    </section>
  );
}

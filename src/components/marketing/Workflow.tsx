import { Badge, Container, SectionLabel } from "@/components/ui/primitives";
import { WORKFLOW_STEPS } from "@/config/marketing";

export function Workflow() {
  return (
    <section id="workflow" className="py-16 sm:py-24">
      <Container>
        <div className="grid gap-6 lg:grid-cols-[1fr_auto] lg:items-end lg:gap-12">
          <div>
            <SectionLabel>The workflow</SectionLabel>
            <h2 className="mt-5 max-w-[700px] text-balance text-[clamp(2.5rem,5.4vw,4.6rem)] font-medium leading-[0.98] tracking-[-0.045em] text-ink">
              From camera roll to cut in{" "}
              <span className="font-serif font-normal italic tracking-[-0.025em]">four moves.</span>
            </h2>
          </div>
          <p className="max-w-[380px] text-[16px] leading-relaxed text-muted lg:pb-1.5">
            All four moves are live in the Studio today: import, pick a style, generate locally
            and download the real MP4. No timeline wrestling required.
          </p>
        </div>

        <ol className="mt-12 grid gap-x-6 gap-y-10 sm:grid-cols-2 lg:grid-cols-4 lg:gap-x-8">
          {WORKFLOW_STEPS.map((step) => (
            <li key={step.index} className="relative border-t border-line-strong pt-6">
              <span
                className="absolute left-0 top-0 h-[2px] w-10 -translate-y-px bg-accent"
                aria-hidden="true"
              />
              <div className="flex items-center justify-between gap-2">
                <span className="font-serif text-[46px] italic leading-none tracking-[-0.02em] text-ink">
                  {step.index}
                </span>
                <Badge tone={step.status === "Live in Studio" ? "live" : "progress"} dot>
                  {step.status}
                </Badge>
              </div>
              <h3 className="mt-7 text-[20px] font-medium leading-tight tracking-[-0.03em] text-ink">
                {step.title}
              </h3>
              <p className="mt-2.5 text-[14px] leading-relaxed text-muted">{step.description}</p>
            </li>
          ))}
        </ol>
      </Container>
    </section>
  );
}

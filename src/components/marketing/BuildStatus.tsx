import { Bot, KeyRound, ListTree, Shapes } from "lucide-react";
import { Badge, Container, SectionLabel } from "@/components/ui/primitives";
import { BUILD_LEDGER } from "@/config/marketing";

const PILLARS = [
  {
    icon: Shapes,
    title: "Style packs, not presets",
    status: "Live",
    description:
      "Every look is a versioned recipe — typography, palette, phrase planner, pacing, cuts, composition, grade, motion and procedural sound stored as data. Twelve are live now: Billboard, Eclipse, Layercut, Afterglow, Gridlock, Documentary, Newsprint, Sketchbook, Cinematic, Retro, Explainer and Minimal.",
  },
  {
    icon: ListTree,
    title: "A deterministic timeline",
    status: "Live",
    description:
      "Your draft and multi-source timeline compile into a deterministic render plan with a content hash. The local FFmpeg engine consumes it to produce the same cut from the same sources, and unchanged renders can be reused from cache.",
  },
  {
    icon: Bot,
    title: "One project core, two doors",
    status: "Live",
    description:
      "Studio and the local MCP stdio server share the same project schema, recipe catalog, validation, composition planner and local renderer. An agent can inspect authorized media, create and validate a plan, then render exactly what you could build yourself — no second editing engine to keep in sync.",
  },
  {
    icon: KeyRound,
    title: "Licensing without guesswork",
    status: "Planned",
    description:
      "Purchases, renewals and device activation will be verified server-side through Dodo Payments. No client-side licence checks, no fake unlock screens, no keys baked into the app.",
  },
] as const;

export function BuildStatus() {
  return (
    <section id="roadmap" className="py-16 sm:py-24">
      <Container>
        <div className="grid gap-6 lg:grid-cols-[1fr_auto] lg:items-end lg:gap-12">
          <div>
            <SectionLabel>Under the hood</SectionLabel>
            <h2 className="mt-5 max-w-[760px] text-balance text-[clamp(2.5rem,5.4vw,4.6rem)] font-medium leading-[0.98] tracking-[-0.045em] text-ink">
              Built like a product, shipped{" "}
              <span className="font-serif font-normal italic tracking-[-0.025em]">in the open.</span>
            </h2>
          </div>
          <p className="max-w-[380px] text-[16px] leading-relaxed text-muted lg:pb-1.5">
            The renderer, recipes and Studio are working software. Here is what ships in this
            build, and exactly what is still on the bench.
          </p>
        </div>

        <div className="mt-12 grid gap-5 lg:grid-cols-[minmax(0,1fr)_400px] xl:grid-cols-[minmax(0,1fr)_430px]">
          {/* Architecture pillars */}
          <div className="rounded-[26px] border border-line bg-white/60">
            {PILLARS.map((pillar, index) => (
              <article
                key={pillar.title}
                className={`flex gap-4 p-5 sm:gap-5 sm:p-6 ${
                  index === 0 ? "" : "border-t border-line"
                }`}
              >
                <span className="flex size-11 shrink-0 items-center justify-center rounded-[13px] border border-line bg-paper text-ink">
                  <pillar.icon className="size-[18px]" />
                </span>
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
                    <h3 className="text-[17px] font-medium leading-tight tracking-[-0.025em] text-ink">
                      {pillar.title}
                    </h3>
                    <Badge tone={pillar.status === "Live" ? "live" : "planned"}>
                      {pillar.status}
                    </Badge>
                  </div>
                  <p className="mt-2 max-w-[600px] text-[13.5px] leading-relaxed text-muted">
                    {pillar.description}
                  </p>
                </div>
              </article>
            ))}
          </div>

          {/* Build ledger */}
          <aside className="grain relative flex flex-col overflow-hidden rounded-[26px] bg-night p-5 text-paper sm:p-6">
            <div className="flex items-center justify-between gap-2">
              <div>
                <p className="font-mono text-[10px] font-medium uppercase tracking-[0.18em] text-paper/45">
                  Build ledger
                </p>
                <h3 className="mt-1.5 text-[19px] font-medium tracking-[-0.025em] text-paper">
                  What is in the box today
                </h3>
              </div>
              <span className="font-mono text-[10px] uppercase tracking-[0.14em] text-paper/40">
                v0.2
              </span>
            </div>

            <ul className="relative mt-5 flex-1">
              {BUILD_LEDGER.map((item) => (
                <li
                  key={item.name}
                  className="flex items-center justify-between gap-3 border-t border-white/10 py-3 first:border-t-0 first:pt-1"
                >
                  <span className="text-[13.5px] leading-snug text-paper/85">{item.name}</span>
                  <Badge
                    tone={
                      item.status === "Available"
                        ? "dark"
                        : item.status === "In development"
                          ? "progress"
                          : "planned"
                    }
                    dot
                    className={
                      item.status === "Available"
                        ? "border-accent/30 bg-accent/15 text-accent"
                        : item.status === "Planned"
                          ? "border-white/10 bg-white/[0.04] text-paper/50"
                          : "border-warning/25 bg-warning/15 text-[#f0c36a]"
                    }
                  >
                    {item.status}
                  </Badge>
                </li>
              ))}
            </ul>

            <p className="mt-5 border-t border-white/10 pt-4 text-[11.5px] leading-relaxed text-paper/45">
              Statuses describe this build, not a delivery promise. The ledger is updated whenever
              a system actually lands.
            </p>
          </aside>
        </div>
      </Container>
    </section>
  );
}

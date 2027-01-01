import type { Metadata } from "next";
import Link from "next/link";
import { ArrowUpRight, HardDrive } from "lucide-react";
import { Navbar } from "@/components/marketing/Navbar";
import { Footer } from "@/components/marketing/Footer";
import { Container, SectionLabel } from "@/components/ui/primitives";
import { RenderLibrary } from "@/features/rendering/components/RenderLibrary";

export const metadata: Metadata = {
  title: "Local output library",
  description:
    "Finished MP4s rendered by Zetta on this machine — play, download or delete them from the local output library.",
};

export default function RendersPage() {
  return (
    <>
      <Navbar />
      <main id="main" className="relative pb-20 pt-[124px] sm:pb-28 sm:pt-[148px]">
        <div
          className="bg-blueprint pointer-events-none absolute inset-x-0 top-0 h-[440px] opacity-70 [mask-image:linear-gradient(to_bottom,black,transparent)]"
          aria-hidden="true"
        />
        <Container className="relative">
          <div className="grid gap-6 lg:grid-cols-[1fr_auto] lg:items-end lg:gap-14">
            <div>
              <SectionLabel>Output shelf</SectionLabel>
              <h1 className="mt-5 max-w-[820px] text-balance text-[clamp(2.8rem,6.2vw,5.2rem)] font-medium leading-[0.94] tracking-[-0.05em] text-ink">
                Finished cuts, kept{" "}
                <span className="font-serif font-normal italic tracking-[-0.025em] text-accent">
                  on this machine.
                </span>
              </h1>
            </div>
            <p className="max-w-[370px] text-[15.5px] leading-relaxed text-muted lg:pb-2">
              Every MP4 rendered in the Studio is saved in the local{" "}
              <code className="font-mono text-[12px] text-ink-soft">.zetta/renders</code> folder
              with its project metadata. Play, download or remove them here — nothing is synced to
              a cloud account.
            </p>
          </div>

          <div className="mt-8 flex flex-wrap items-center gap-x-5 gap-y-2 rounded-[16px] border border-line bg-white/55 px-4 py-3 text-[12px] leading-relaxed text-muted">
            <span className="inline-flex items-center gap-1.5 font-medium text-ink-soft">
              <HardDrive className="size-3.5" />
              Stored locally on this server
            </span>
            <span>H.264 / AAC MP4 · 720p default · 1080p optional</span>
            <Link
              href="/studio"
              className="inline-flex items-center gap-1 font-medium text-ink underline decoration-line-strong underline-offset-4 hover:decoration-ink"
            >
              Open Studio to render
              <ArrowUpRight className="size-3.5" />
            </Link>
          </div>

          <div className="mt-8">
            <RenderLibrary />
          </div>
        </Container>
      </main>
      <Footer />
    </>
  );
}

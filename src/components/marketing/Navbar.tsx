"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { AnimatePresence, motion } from "framer-motion";
import { ArrowUpRight, Menu, X } from "lucide-react";
import { Logo } from "@/components/brand/Logo";
import { ButtonLink } from "@/components/ui/Button";
import { Container } from "@/components/ui/primitives";
import { LIVE_RECIPE_COUNT } from "@/config/demos";
import { PRIMARY_NAV } from "@/config/site";
import { cn } from "@/lib/utils";

export function Navbar() {
  const [scrolled, setScrolled] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 24);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  useEffect(() => {
    if (!menuOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setMenuOpen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [menuOpen]);

  return (
    <header className="fixed inset-x-0 top-0 z-50">
      {/* Announcement strip — collapses once the visitor starts scrolling */}
      <div
        className={cn(
          "overflow-hidden bg-ink text-paper transition-[height] duration-300 ease-out",
          scrolled ? "h-0" : "h-9",
        )}
      >
        <div className="shell flex h-9 items-center justify-center gap-2 text-center text-[12px] leading-none">
          <span className="size-1.5 shrink-0 rounded-full bg-accent" aria-hidden="true" />
          <span className="truncate text-paper/85">
            <span className="font-medium text-paper">Zetta 0.2</span> — {LIVE_RECIPE_COUNT} recipes,
            multi-source timeline &amp; real local MP4 renders
            <span className="hidden md:inline"> · import clips, images &amp; audio, nothing hits a cloud.</span>
          </span>
          <Link
            href="/studio"
            className="hidden shrink-0 items-center gap-1 font-medium text-paper underline decoration-accent decoration-2 underline-offset-4 transition-colors hover:text-accent sm:inline-flex"
          >
            Open Studio
            <ArrowUpRight className="size-3.5" />
          </Link>
        </div>
      </div>

      <div
        className={cn(
          "transition-[background-color,border-color,backdrop-filter] duration-300",
          scrolled || menuOpen
            ? "border-b border-line/80 bg-paper/85 backdrop-blur-xl"
            : "border-b border-transparent bg-transparent",
        )}
      >
        <Container className="flex h-[64px] items-center justify-between gap-4">
          <Logo />

          <nav
            aria-label="Primary"
            className="hidden items-center gap-0.5 rounded-full border border-line bg-white/65 p-1.5 backdrop-blur lg:flex"
          >
            {PRIMARY_NAV.map((link) => (
              <Link
                key={link.href}
                href={link.href}
                className="rounded-full px-3.5 py-2 text-[13.5px] font-medium leading-none text-ink-soft transition-colors hover:bg-paper hover:text-ink xl:px-4"
              >
                {link.label}
              </Link>
            ))}
          </nav>

          <div className="flex items-center gap-2">
            <ButtonLink href="/studio" size="sm" className="hidden sm:inline-flex">
              Open Studio
              <ArrowUpRight className="size-3.5" />
            </ButtonLink>
            <button
              type="button"
              onClick={() => setMenuOpen((open) => !open)}
              aria-expanded={menuOpen}
              aria-controls="mobile-menu"
              aria-label={menuOpen ? "Close menu" : "Open menu"}
              className="inline-flex size-10 items-center justify-center rounded-full border border-line bg-white/70 text-ink transition-colors hover:bg-white lg:hidden"
            >
              {menuOpen ? <X className="size-5" /> : <Menu className="size-5" />}
            </button>
          </div>
        </Container>

        <AnimatePresence initial={false}>
          {menuOpen ? (
            <motion.div
              id="mobile-menu"
              initial={{ height: 0, opacity: 0 }}
              animate={{ height: "auto", opacity: 1 }}
              exit={{ height: 0, opacity: 0 }}
              transition={{ duration: 0.28, ease: [0.16, 1, 0.3, 1] }}
              className="overflow-hidden border-t border-line lg:hidden"
            >
              <Container className="flex flex-col gap-1 py-4">
                {PRIMARY_NAV.map((link) => (
                  <Link
                    key={link.href}
                    href={link.href}
                    onClick={() => setMenuOpen(false)}
                    className="flex items-center justify-between rounded-xl px-3 py-3 text-[16px] font-medium text-ink transition-colors hover:bg-white"
                  >
                    {link.label}
                    <ArrowUpRight className="size-4 text-faint" />
                  </Link>
                ))}
                <ButtonLink
                  href="/studio"
                  size="lg"
                  className="mt-3 w-full"
                  onClick={() => setMenuOpen(false)}
                >
                  Open Studio
                  <ArrowUpRight className="size-4" />
                </ButtonLink>
              </Container>
            </motion.div>
          ) : null}
        </AnimatePresence>
      </div>
    </header>
  );
}

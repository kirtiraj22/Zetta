"use client";

import { useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { Plus } from "lucide-react";
import { Container, SectionLabel } from "@/components/ui/primitives";
import { FAQ_ITEMS } from "@/config/marketing";
import { cn } from "@/lib/utils";

export function Faq() {
  const [openIndex, setOpenIndex] = useState<number | null>(0);
  const prefersReducedMotion = useReducedMotion();

  return (
    <section id="faq" className="py-16 sm:py-24">
      <Container>
        <div className="grid gap-8 lg:grid-cols-[0.82fr_1.18fr] lg:gap-14">
          {/* Sticky heading */}
          <div className="lg:sticky lg:top-28 lg:self-start">
            <SectionLabel>FAQ</SectionLabel>
            <h2 className="mt-5 text-balance text-[clamp(2.5rem,4.8vw,4rem)] font-medium leading-[0.98] tracking-[-0.045em] text-ink">
              Questions,{" "}
              <span className="font-serif font-normal italic tracking-[-0.025em]">answered.</span>
            </h2>
            <p className="mt-5 max-w-[340px] text-[15.5px] leading-relaxed text-muted">
              Plain answers about what works today and what is still on the bench. If a feature
              isn&apos;t in the build ledger, it isn&apos;t live yet.
            </p>

            <div className="mt-7 inline-flex items-center gap-2.5 rounded-full border border-line bg-white/60 px-3.5 py-2 text-[12.5px] text-ink-soft">
              <span className="size-1.5 rounded-full bg-positive" aria-hidden="true" />
              No account required to use the Studio
            </div>
          </div>

          {/* Accordion */}
          <div className="flex flex-col gap-2.5">
            {FAQ_ITEMS.map((item, index) => {
              const open = openIndex === index;
              const panelId = `faq-panel-${index}`;
              const buttonId = `faq-button-${index}`;
              return (
                <div
                  key={item.question}
                  className={cn(
                    "rounded-[18px] border bg-white/70 transition-colors",
                    open ? "border-line-strong bg-white" : "border-line hover:border-line-strong",
                  )}
                >
                  <h3>
                    <button
                      id={buttonId}
                      type="button"
                      aria-expanded={open}
                      aria-controls={panelId}
                      onClick={() => setOpenIndex(open ? null : index)}
                      className="flex w-full items-center justify-between gap-4 rounded-[18px] px-5 py-4 text-left sm:px-6 sm:py-[18px]"
                    >
                      <span className="text-[15.5px] font-medium leading-snug tracking-[-0.015em] text-ink sm:text-[16.5px]">
                        {item.question}
                      </span>
                      <span
                        className={cn(
                          "flex size-8 shrink-0 items-center justify-center rounded-full border transition-[background-color,color,transform,border-color] duration-300",
                          open
                            ? "rotate-45 border-ink bg-ink text-paper"
                            : "border-line bg-paper text-ink",
                        )}
                        aria-hidden="true"
                      >
                        <Plus className="size-4" />
                      </span>
                    </button>
                  </h3>

                  <AnimatePresence initial={false}>
                    {open ? (
                      <motion.div
                        id={panelId}
                        role="region"
                        aria-labelledby={buttonId}
                        initial={prefersReducedMotion ? false : { height: 0, opacity: 0 }}
                        animate={{ height: "auto", opacity: 1 }}
                        exit={prefersReducedMotion ? { opacity: 0 } : { height: 0, opacity: 0 }}
                        transition={{ duration: 0.32, ease: [0.16, 1, 0.3, 1] }}
                        className="overflow-hidden"
                      >
                        <p className="px-5 pb-5 pr-10 text-[14.5px] leading-relaxed text-muted sm:px-6 sm:pb-6">
                          {item.answer}
                        </p>
                      </motion.div>
                    ) : null}
                  </AnimatePresence>
                </div>
              );
            })}
          </div>
        </div>
      </Container>
    </section>
  );
}

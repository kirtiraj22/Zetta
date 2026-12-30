"use client";

import { useRef } from "react";
import { motion, useReducedMotion, useScroll, useTransform, type MotionValue } from "framer-motion";

interface Token {
  text: string;
  serif?: boolean;
  accent?: boolean;
}

const TOKENS: readonly Token[] = [
  { text: "Give" },
  { text: "Zetta" },
  { text: "a" },
  { text: "raw" },
  { text: "clip." },
  { text: "It" },
  { text: "cuts" },
  { text: "the" },
  { text: "dead" },
  { text: "air," },
  { text: "sets" },
  { text: "the" },
  { text: "type" },
  { text: "behind" },
  { text: "your" },
  { text: "voice," },
  { text: "moves" },
  { text: "the" },
  { text: "camera" },
  { text: "on" },
  { text: "the" },
  { text: "beat" },
  { text: "and" },
  { text: "drops" },
  { text: "every" },
  { text: "layer" },
  { text: "into" },
  { text: "one", serif: true },
  { text: "editable", serif: true, accent: true },
  { text: "project.", serif: true },
] as const;

function RevealWord({
  token,
  progress,
  range,
}: {
  token: Token;
  progress: MotionValue<number>;
  range: [number, number];
}) {
  const opacity = useTransform(progress, range, [0.14, 1]);

  return (
    <motion.span
      style={{ opacity }}
      className={
        token.serif
          ? `mr-[0.22em] inline-block font-serif text-[1.06em] font-normal italic tracking-[-0.02em] ${token.accent ? "text-accent" : ""}`
          : "mr-[0.22em] inline-block"
      }
    >
      {token.text}
    </motion.span>
  );
}

export function StatementReveal() {
  const containerRef = useRef<HTMLParagraphElement>(null);
  const prefersReducedMotion = useReducedMotion();
  const { scrollYProgress } = useScroll({
    target: containerRef,
    offset: ["start 0.82", "end 0.52"],
  });

  return (
    <section aria-label="What Zetta does" className="py-16 sm:py-24">
      <div className="shell">
        <p
          ref={containerRef}
          className="mx-auto max-w-[1100px] text-center text-[clamp(1.85rem,4.33vw,3.7rem)] font-medium leading-[1.1] tracking-[-0.04em] text-ink"
        >
          {TOKENS.map((token, index) => {
            const start = (index / TOKENS.length) * 0.88;
            const end = Math.min(1, start + 0.2);
            if (prefersReducedMotion) {
              return (
                <span
                  key={`${token.text}-${index}`}
                  className={
                    token.serif
                      ? `mr-[0.22em] inline-block font-serif text-[1.06em] font-normal italic ${token.accent ? "text-accent" : ""}`
                      : "mr-[0.22em] inline-block"
                  }
                >
                  {token.text}
                </span>
              );
            }
            return (
              <RevealWord
                key={`${token.text}-${index}`}
                token={token}
                progress={scrollYProgress}
                range={[start, end]}
              />
            );
          })}
        </p>
      </div>
    </section>
  );
}

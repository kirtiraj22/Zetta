"use client";

import { useEffect, useState } from "react";
import { useReducedMotion } from "framer-motion";
import { PHRASE_DURATION_MS } from "../constants";

/**
 * Advances a phrase index on a fixed interval. Pauses cleanly and never
 * animates when the visitor prefers reduced motion.
 */
export function useStudyCycle(count: number, durationMs = PHRASE_DURATION_MS, playing = true) {
  const prefersReducedMotion = useReducedMotion();
  const [index, setIndex] = useState(0);
  const reduced = Boolean(prefersReducedMotion);

  useEffect(() => {
    if (!playing || reduced || count <= 1) return;
    const timer = window.setInterval(() => {
      setIndex((current) => (current + 1) % count);
    }, durationMs);
    return () => window.clearInterval(timer);
  }, [playing, reduced, count, durationMs]);

  const safeIndex = count > 0 ? index % count : 0;
  return { index: safeIndex, reduced };
}

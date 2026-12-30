"use client";

import { useEffect, useRef, useState } from "react";

export interface FitSize {
  width: number;
  height: number;
}

/**
 * Fits the largest box with the given aspect ratio inside a container.
 * Uses ResizeObserver so the preview frame scales with the Studio layout
 * for every aspect ratio (9:16, 4:5, 1:1, 16:9).
 */
export function useFitDimensions(ratio: number) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState<FitSize | null>(null);

  useEffect(() => {
    const element = containerRef.current;
    if (!element) return;

    const observer = new ResizeObserver((entries) => {
      const entry = entries[0];
      if (!entry) return;
      const availableWidth = entry.contentRect.width;
      const availableHeight = entry.contentRect.height;
      if (availableWidth <= 0 || availableHeight <= 0) return;

      const width = Math.min(availableWidth, availableHeight * ratio);
      const height = width / ratio;
      setSize({ width: Math.floor(width), height: Math.floor(height) });
    });

    observer.observe(element);
    return () => observer.disconnect();
  }, [ratio]);

  return { containerRef, size };
}

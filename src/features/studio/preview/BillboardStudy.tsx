"use client";

import { PHRASE_DURATION_MS, STUDY_PHRASES } from "../constants";
import type { PaletteSettings, TypographySettings } from "../types";
import { BillboardComposition } from "./BillboardComposition";
import { useStudyCycle } from "./useStudyCycle";

export interface BillboardStudyProps {
  palette: PaletteSettings;
  typography: TypographySettings;
  className?: string;
  chrome?: boolean;
  /** Pause phrase cycling (e.g. when the Before/After reel is paused). */
  playing?: boolean;
  animateWord?: boolean;
  label?: string;
}

/**
 * The animated Billboard style study. Reuses the same composition and
 * project settings as the Studio, so a change in the inspector is visible
 * here immediately.
 */
export function BillboardStudy({
  palette,
  typography,
  className,
  chrome = true,
  playing = true,
  animateWord = true,
  label = "Style study",
}: BillboardStudyProps) {
  const { index } = useStudyCycle(STUDY_PHRASES.length, PHRASE_DURATION_MS, playing);
  const phrase = STUDY_PHRASES[index];

  return (
    <BillboardComposition
      word={phrase.word}
      lead={phrase.lead}
      palette={palette}
      typography={typography}
      chrome={chrome}
      index={index}
      total={STUDY_PHRASES.length}
      animateWord={animateWord}
      className={className}
      label={label}
    />
  );
}

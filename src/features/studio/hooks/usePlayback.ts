"use client";

import { useCallback, useRef, useState } from "react";
import { clamp } from "@/lib/utils";

/**
 * Thin controller around a <video> element for the source preview.
 * All state is driven by the element's own media events.
 */
export function usePlayback() {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [muted, setMuted] = useState(false);

  const play = useCallback(async () => {
    const element = videoRef.current;
    if (!element) return;
    try {
      await element.play();
    } catch {
      setIsPlaying(false);
    }
  }, []);

  const toggle = useCallback(() => {
    const element = videoRef.current;
    if (!element) return;
    if (element.paused) {
      void play();
    } else {
      element.pause();
    }
  }, [play]);

  const seek = useCallback((time: number) => {
    const element = videoRef.current;
    if (!element || !Number.isFinite(element.duration)) return;
    element.currentTime = clamp(time, 0, element.duration);
    setCurrentTime(element.currentTime);
  }, []);

  const toggleMuted = useCallback(() => {
    const element = videoRef.current;
    if (!element) return;
    element.muted = !element.muted;
    setMuted(element.muted);
  }, []);

  const reset = useCallback(() => {
    setIsPlaying(false);
    setCurrentTime(0);
    setDuration(0);
    setMuted(false);
  }, []);

  const events = {
    onPlay: () => setIsPlaying(true),
    onPause: () => setIsPlaying(false),
    onEnded: () => setIsPlaying(false),
    onTimeUpdate: (event: React.SyntheticEvent<HTMLVideoElement>) =>
      setCurrentTime(event.currentTarget.currentTime),
    onDurationChange: (event: React.SyntheticEvent<HTMLVideoElement>) => {
      const next = event.currentTarget.duration;
      if (Number.isFinite(next)) setDuration(next);
    },
  } as const;

  return {
    videoRef,
    isPlaying,
    currentTime,
    duration,
    muted,
    events,
    toggle,
    play,
    seek,
    toggleMuted,
    reset,
  };
}

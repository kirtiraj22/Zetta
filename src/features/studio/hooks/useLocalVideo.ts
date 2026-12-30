"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { VideoMeta } from "../types";

export interface LocalVideo {
  file: File;
  url: string;
}

export interface UseLocalVideoResult {
  video: LocalVideo | null;
  meta: VideoMeta | null;
  /** True when a clip's pixels/size were rejected — the current clip is kept. */
  error: string | null;
  /** True when the browser could not decode the selected clip. */
  playbackFailed: boolean;
  isLoading: boolean;
  /** Returns true when the file was accepted and the preview can load. */
  selectFile: (file: File | null | undefined) => boolean;
  clear: () => void;
  handleLoadedMetadata: (meta: VideoMeta) => void;
  handleVideoError: () => void;
}

const MAX_ACCEPTED_LABEL = "MP4, MOV, WebM or any video your browser can play";

/**
 * Keeps a single user-selected video entirely on the device.
 * The file never leaves the browser: we hold a File handle plus an
 * object URL and revoke it when the clip is replaced or removed.
 */
export function useLocalVideo(): UseLocalVideoResult {
  const [video, setVideo] = useState<LocalVideo | null>(null);
  const [meta, setMeta] = useState<VideoMeta | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [playbackFailed, setPlaybackFailed] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const activeUrlRef = useRef<string | null>(null);

  const releaseActiveUrl = useCallback(() => {
    if (activeUrlRef.current) {
      URL.revokeObjectURL(activeUrlRef.current);
      activeUrlRef.current = null;
    }
  }, []);

  useEffect(() => releaseActiveUrl, [releaseActiveUrl]);

  const selectFile = useCallback(
    (file: File | null | undefined): boolean => {
      if (!file) return false;

      if (!file.type.startsWith("video/")) {
        setError(`“${file.name}” is not a video file. Try ${MAX_ACCEPTED_LABEL}.`);
        return false;
      }
      if (file.size === 0) {
        setError(`“${file.name}” is empty. Choose a clip with picture and sound.`);
        return false;
      }

      releaseActiveUrl();
      const url = URL.createObjectURL(file);
      activeUrlRef.current = url;
      setVideo({ file, url });
      setMeta(null);
      setError(null);
      setPlaybackFailed(false);
      setIsLoading(true);
      return true;
    },
    [releaseActiveUrl],
  );

  const clear = useCallback(() => {
    releaseActiveUrl();
    setVideo(null);
    setMeta(null);
    setError(null);
    setPlaybackFailed(false);
    setIsLoading(false);
  }, [releaseActiveUrl]);

  const handleLoadedMetadata = useCallback((next: VideoMeta) => {
    setMeta(next);
    setPlaybackFailed(false);
    setIsLoading(false);
  }, []);

  const handleVideoError = useCallback(() => {
    setIsLoading(false);
    setPlaybackFailed(true);
    setError(
      "This browser could not decode that clip. Try an MP4 (H.264) or WebM file — the file stayed on your device.",
    );
  }, []);

  return {
    video,
    meta,
    error,
    playbackFailed,
    isLoading,
    selectFile,
    clear,
    handleLoadedMetadata,
    handleVideoError,
  };
}

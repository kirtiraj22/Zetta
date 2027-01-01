"use client";

import type { MediaAsset, MediaKind } from "@/features/editing/contracts";
import { inferMediaKind, isValidMediaId } from "@/features/editing/validation";

let mediaCounter = 0;

/** Browser-safe media asset id matching the shared validation pattern. */
export function createMediaAssetId(): string {
  mediaCounter += 1;
  const random =
    typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
      ? crypto.randomUUID().replace(/-/g, "").slice(0, 10)
      : Math.random().toString(36).slice(2, 12);
  return `m-${Date.now().toString(36)}-${random}-${mediaCounter}`;
}

export function mediaKindForFile(file: File): MediaKind {
  return inferMediaKind({
    kind: undefined,
    mimeType: file.type,
    fileName: file.name,
  });
}

export function createMediaAssetFromFile(file: File, id?: string): MediaAsset {
  const candidate = id && isValidMediaId(id) ? id : createMediaAssetId();
  return {
    id: candidate,
    kind: mediaKindForFile(file),
    fileName: file.name.slice(0, 200) || "media",
    ...(file.type ? { mimeType: file.type.slice(0, 100) } : {}),
    ...(typeof file.size === "number" && file.size > 0 ? { sizeBytes: file.size } : {}),
  };
}


const VIDEO_EXTENSIONS = new Set(["mp4", "mov", "m4v", "webm", "mkv", "avi"]);
const IMAGE_EXTENSIONS = new Set(["jpg", "jpeg", "png", "webp", "bmp", "gif"]);
const AUDIO_EXTENSIONS = new Set(["mp3", "wav", "m4a", "aac", "flac", "ogg", "opus", "aiff"]);

export function isSupportedMediaFile(file: Pick<File, "name" | "type">): boolean {
  const mime = file.type.toLowerCase();
  if (mime.startsWith("video/") || mime.startsWith("image/") || mime.startsWith("audio/")) {
    return true;
  }
  const match = /\.([a-zA-Z0-9]{1,5})$/.exec(file.name);
  const ext = match ? match[1].toLowerCase() : "";
  return VIDEO_EXTENSIONS.has(ext) || IMAGE_EXTENSIONS.has(ext) || AUDIO_EXTENSIONS.has(ext);
}

export function mediaBadgeLabel(kind: MediaKind): string {
  if (kind === "image") return "Image";
  if (kind === "audio") return "Audio";
  return "Video";
}

function waitForMediaEvent(
  element: HTMLMediaElement,
  eventName: "loadedmetadata" | "error",
  timeoutMs = 6000,
): Promise<void> {
  return new Promise((resolve, reject) => {
    let settled = false;
    const cleanup = () => {
      window.clearTimeout(timer);
      element.removeEventListener(eventName, onEvent);
      element.removeEventListener("error", onError);
    };
    const finish = (error?: Error) => {
      if (settled) return;
      settled = true;
      cleanup();
      if (error) reject(error);
      else resolve();
    };
    const onEvent = () => finish();
    const onError = () => finish(new Error("metadata-unavailable"));
    const timer = window.setTimeout(() => finish(new Error("metadata-timeout")), timeoutMs);
    element.addEventListener(eventName, onEvent);
    element.addEventListener("error", onError);
  });
}

/**
 * Read intrinsic dimensions/duration in the browser so the timeline has honest
 * metadata before rendering. The server re-probes every file with FFmpeg.
 */
export async function probeClientMedia(
  file: File,
  kind: MediaKind,
): Promise<Partial<MediaAsset>> {
  if (typeof document === "undefined") return {};
  if (kind === "image") {
    const url = URL.createObjectURL(file);
    try {
      const image = new Image();
      await new Promise<void>((resolve, reject) => {
        const timer = window.setTimeout(() => reject(new Error("image-timeout")), 6000);
        image.onload = () => {
          window.clearTimeout(timer);
          resolve();
        };
        image.onerror = () => {
          window.clearTimeout(timer);
          reject(new Error("image-error"));
        };
        image.src = url;
      });
      return {
        ...(image.naturalWidth > 0 ? { width: image.naturalWidth } : {}),
        ...(image.naturalHeight > 0 ? { height: image.naturalHeight } : {}),
      };
    } catch {
      return {};
    } finally {
      URL.revokeObjectURL(url);
    }
  }

  const url = URL.createObjectURL(file);
  try {
    if (kind === "audio") {
      const audio = document.createElement("audio");
      audio.preload = "metadata";
      const ready = waitForMediaEvent(audio, "loadedmetadata");
      audio.src = url;
      await ready;
      const durationMs = Number.isFinite(audio.duration) ? Math.round(audio.duration * 1000) : 0;
      return durationMs > 0 ? { durationMs } : {};
    }
    const video = document.createElement("video");
    video.preload = "metadata";
    video.muted = true;
    const ready = waitForMediaEvent(video, "loadedmetadata");
    video.src = url;
    await ready;
    const durationMs = Number.isFinite(video.duration) ? Math.round(video.duration * 1000) : 0;
    return {
      ...(durationMs > 0 ? { durationMs } : {}),
      ...(video.videoWidth > 0 ? { width: video.videoWidth } : {}),
      ...(video.videoHeight > 0 ? { height: video.videoHeight } : {}),
    };
  } catch {
    return {};
  } finally {
    URL.revokeObjectURL(url);
  }
}

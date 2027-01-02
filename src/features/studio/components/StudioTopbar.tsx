"use client";

import Link from "next/link";
import { Check, Clapperboard, LoaderCircle, Sparkles, TriangleAlert } from "lucide-react";
import { Logo } from "@/components/brand/Logo";
import { getStyleManifest, isStyleId } from "@/features/styles/catalog";
import type { SaveStatus } from "../store";
import type { StyleId } from "../types";

interface StudioTopbarProps {
  projectName: string;
  hydrated: boolean;
  saveStatus: SaveStatus;
  styleId: StyleId;
  onNameChange: (name: string) => void;
  onGenerate: () => void;
  canGenerate: boolean;
  onMakeReel: () => void;
  canMakeReel: boolean;
  rendering: boolean;
}

export function StudioTopbar({
  projectName,
  hydrated,
  saveStatus,
  styleId,
  onNameChange,
  onGenerate,
  canGenerate,
  onMakeReel,
  canMakeReel,
  rendering,
}: StudioTopbarProps) {
  const styleName = isStyleId(styleId) ? getStyleManifest(styleId).name : "Style";
  const status = !hydrated
    ? { icon: LoaderCircle, text: "Loading draft…", className: "text-muted", spin: true }
    : saveStatus === "unavailable"
      ? {
          icon: TriangleAlert,
          text: "Not saved — browser storage blocked",
          className: "text-warning",
          spin: false,
        }
      : { icon: Check, text: "Saved on this device", className: "text-muted", spin: false };

  const StatusIcon = status.icon;

  return (
    <header className="sticky top-0 z-50 border-b border-line bg-paper/85 backdrop-blur-xl">
      <div className="flex h-[60px] items-center gap-2.5 px-3 sm:gap-3 sm:px-5">
        <Logo href="/" className="shrink-0" />
        <span className="hidden h-5 w-px bg-line-strong sm:block" aria-hidden="true" />
        <input
          type="text"
          value={projectName}
          onChange={(event) => onNameChange(event.target.value)}
          maxLength={64}
          aria-label="Project name"
          spellCheck={false}
          placeholder="Untitled short"
          className="min-w-0 flex-1 rounded-[10px] border border-transparent bg-transparent px-2 py-1.5 text-[13.5px] font-medium tracking-[-0.01em] text-ink outline-none transition-colors placeholder:text-faint hover:border-line hover:bg-white/60 focus:border-line-strong focus:bg-white sm:max-w-[280px]"
        />

        <div className="ml-auto flex shrink-0 items-center gap-1.5 sm:gap-2.5">
          <span
            className={`hidden items-center gap-1.5 text-[12px] md:inline-flex ${status.className}`}
            role="status"
            aria-live="polite"
          >
            <StatusIcon className={`size-3.5 ${status.spin ? "animate-spin" : ""}`} />
            {status.text}
          </span>
          <Link
            href="/renders"
            className="hidden items-center gap-1.5 rounded-lg px-2 py-1 text-[12.5px] font-medium text-muted transition-colors hover:text-ink md:inline-flex"
          >
            <Clapperboard className="size-3.5" />
            Renders
          </Link>
          <Link
            href="/"
            className="hidden rounded-lg px-2 py-1 text-[12.5px] font-medium text-muted transition-colors hover:text-ink xl:inline-flex"
          >
            Site
          </Link>
          <button
            type="button"
            onClick={onMakeReel}
            disabled={!canMakeReel || rendering}
            title={
              rendering
                ? "Rendering on this machine…"
                : canMakeReel
                  ? "Turn this talking-head clip into a designed 1080×1920 Reel"
                  : "Import a talking-head video first"
            }
            className="inline-flex h-9 items-center gap-1.5 rounded-[10px] border border-ink/15 bg-white/85 px-3.5 text-[12.5px] font-semibold text-ink shadow-[0_1px_0_rgba(255,255,255,0.7)_inset] transition-colors hover:bg-white active:translate-y-px disabled:cursor-not-allowed disabled:opacity-40"
          >
            {rendering ? (
              <LoaderCircle className="size-3.5 animate-spin" />
            ) : (
              <Sparkles className="size-3.5" />
            )}
            {rendering ? "Working…" : "Make my Reel"}
          </button>
          <button
            type="button"
            onClick={onGenerate}
            disabled={!canGenerate || rendering}
            title={
              rendering
                ? "Rendering on this machine…"
                : canGenerate
                  ? `Generate a real ${styleName} MP4`
                  : "Import a clip first"
            }
            className="inline-flex h-9 items-center gap-1.5 rounded-[10px] bg-ink px-3.5 text-[12.5px] font-semibold text-paper shadow-[0_1px_0_rgba(255,255,255,0.12)_inset,0_8px_18px_-10px_rgba(12,12,13,0.7)] transition-[background-color,transform] hover:bg-ink-soft active:translate-y-px disabled:cursor-not-allowed disabled:opacity-40"
          >
            {rendering ? (
              <>
                <LoaderCircle className="size-3.5 animate-spin" />
                Rendering…
              </>
            ) : canGenerate ? (
              <>
                <Sparkles className="size-3.5" />
                Generate {styleName}
              </>
            ) : (
              <>
                <Sparkles className="size-3.5" />
                Generate
              </>
            )}
          </button>
        </div>
      </div>
    </header>
  );
}

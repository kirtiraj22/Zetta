"use client";

import Link from "next/link";
import { ArrowUpRight, Check, LoaderCircle, TriangleAlert } from "lucide-react";
import { Logo } from "@/components/brand/Logo";
import { Button } from "@/components/ui/Button";
import type { SaveStatus } from "../store";

interface StudioTopbarProps {
  projectName: string;
  hydrated: boolean;
  saveStatus: SaveStatus;
  onNameChange: (name: string) => void;
  onExportClick: () => void;
}

export function StudioTopbar({
  projectName,
  hydrated,
  saveStatus,
  onNameChange,
  onExportClick,
}: StudioTopbarProps) {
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
            href="/"
            className="hidden rounded-lg px-2 py-1 text-[12.5px] font-medium text-muted transition-colors hover:text-ink xl:inline-flex"
          >
            Back to site
          </Link>
          <Button size="sm" variant="primary" onClick={onExportClick}>
            Export
            <ArrowUpRight className="size-3.5" />
          </Button>
        </div>
      </div>
    </header>
  );
}

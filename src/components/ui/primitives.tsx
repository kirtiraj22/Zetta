import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

export function Container({
  children,
  className,
  wide = false,
}: {
  children: ReactNode;
  className?: string;
  wide?: boolean;
}) {
  return <div className={cn(wide ? "shell-wide" : "shell", className)}>{children}</div>;
}

export function SectionLabel({
  children,
  tone = "ink",
  className,
}: {
  children: ReactNode;
  tone?: "ink" | "light";
  className?: string;
}) {
  return (
    <p
      className={cn(
        "flex items-center gap-2.5 font-mono text-[11px] font-medium uppercase tracking-[0.2em]",
        tone === "light" ? "text-paper/65" : "text-muted",
        className,
      )}
    >
      <span className="inline-block size-2 shrink-0 rounded-[2px] bg-accent" aria-hidden="true" />
      <span>{children}</span>
    </p>
  );
}

type BadgeTone = "neutral" | "live" | "progress" | "planned" | "accent" | "dark" | "outline-light";

const badgeTones: Record<BadgeTone, string> = {
  neutral: "border-line bg-white text-ink-soft",
  live: "border-positive/20 bg-positive-soft text-positive",
  progress: "border-warning/20 bg-warning-soft text-warning",
  planned: "border-line bg-paper-deep/60 text-muted",
  accent: "border-accent/25 bg-accent-soft text-accent-deep",
  dark: "border-white/12 bg-white/8 text-paper/85",
  "outline-light": "border-white/20 bg-transparent text-paper/75",
};

export function Badge({
  children,
  tone = "neutral",
  dot = false,
  className,
}: {
  children: ReactNode;
  tone?: BadgeTone;
  dot?: boolean;
  className?: string;
}) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border px-2.5 py-1 text-[11px] font-medium leading-none tracking-[-0.005em]",
        badgeTones[tone],
        className,
      )}
    >
      {dot ? <span className="size-1.5 rounded-full bg-current" aria-hidden="true" /> : null}
      {children}
    </span>
  );
}

export function EyebrowPill({
  children,
  className,
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-2 rounded-full border border-line bg-white/70 px-3 py-1.5 text-[12.5px] font-medium text-ink-soft backdrop-blur",
        className,
      )}
    >
      {children}
    </span>
  );
}

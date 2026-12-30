import Link from "next/link";
import { cn } from "@/lib/utils";

interface LogoMarkProps {
  className?: string;
  /** `ink` for light surfaces, `paper` for dark surfaces. */
  tone?: "ink" | "paper";
}

export function LogoMark({ className, tone = "ink" }: LogoMarkProps) {
  const isInk = tone === "ink";
  return (
    <svg
      viewBox="0 0 64 64"
      className={cn("h-8 w-8 shrink-0", className)}
      aria-hidden="true"
      role="presentation"
    >
      <rect width="64" height="64" rx="17" fill={isInk ? "#0c0c0d" : "#f5f2ec"} />
      <path
        d="M17 18h30v7.6L28.9 38H47v8H17v-7.4L34.2 26H17v-8Z"
        fill={isInk ? "#f5f2ec" : "#0c0c0d"}
      />
      <rect x="44" y="42" width="8" height="8" rx="2" fill="#ff4a1f" />
    </svg>
  );
}

interface LogoProps {
  className?: string;
  tone?: "ink" | "paper";
  href?: string;
  withWordmark?: boolean;
}

export function Logo({ className, tone = "ink", href = "/", withWordmark = true }: LogoProps) {
  return (
    <Link
      href={href}
      className={cn(
        "inline-flex items-center gap-2.5 rounded-lg transition-opacity hover:opacity-80",
        tone === "paper" ? "text-paper" : "text-ink",
        className,
      )}
      aria-label="Zetta home"
    >
      <LogoMark tone={tone} className="h-8 w-8" />
      {withWordmark ? (
        <span className="text-[22px] font-semibold leading-none tracking-[-0.055em]">zetta</span>
      ) : null}
    </Link>
  );
}

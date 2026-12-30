import Link from "next/link";
import type { ComponentProps } from "react";
import { cn } from "@/lib/utils";

type ButtonVariant = "primary" | "accent" | "outline" | "light" | "outline-light" | "ghost";
type ButtonSize = "sm" | "md" | "lg";

const variantClasses: Record<ButtonVariant, string> = {
  primary:
    "border border-ink bg-ink text-paper hover:border-ink-soft hover:bg-ink-soft active:translate-y-px",
  accent:
    "border border-accent bg-accent text-ink hover:border-[#ff6842] hover:bg-[#ff6842] active:translate-y-px",
  outline:
    "border border-line-strong bg-transparent text-ink hover:border-ink/40 hover:bg-white active:translate-y-px",
  light:
    "border border-paper bg-paper text-ink hover:border-white hover:bg-white active:translate-y-px",
  "outline-light":
    "border border-white/20 bg-transparent text-paper hover:border-white/40 hover:bg-white/8 active:translate-y-px",
  ghost: "border border-transparent text-ink hover:bg-ink/5",
};

const sizeClasses: Record<ButtonSize, string> = {
  sm: "h-9 gap-1.5 rounded-[10px] px-3.5 text-[13px]",
  md: "h-11 gap-2 rounded-[12px] px-5 text-[15px]",
  lg: "h-[52px] gap-2 rounded-[14px] px-6 text-base",
};

export function buttonStyles({
  variant = "primary",
  size = "md",
  className,
}: {
  variant?: ButtonVariant;
  size?: ButtonSize;
  className?: string;
} = {}) {
  return cn(
    "inline-flex select-none items-center justify-center whitespace-nowrap font-medium leading-none transition-[background-color,border-color,color,transform,opacity] duration-200 disabled:pointer-events-none disabled:opacity-45 aria-disabled:pointer-events-none aria-disabled:opacity-55",
    variantClasses[variant],
    sizeClasses[size],
    className,
  );
}

type ButtonProps = ComponentProps<"button"> & {
  variant?: ButtonVariant;
  size?: ButtonSize;
};

export function Button({ variant = "primary", size = "md", className, type = "button", ...props }: ButtonProps) {
  return <button type={type} className={buttonStyles({ variant, size, className })} {...props} />;
}

type ButtonLinkProps = ComponentProps<typeof Link> & {
  variant?: ButtonVariant;
  size?: ButtonSize;
};

export function ButtonLink({ variant = "primary", size = "md", className, ...props }: ButtonLinkProps) {
  return <Link className={buttonStyles({ variant, size, className })} {...props} />;
}

type ButtonAnchorProps = ComponentProps<"a"> & {
  variant?: ButtonVariant;
  size?: ButtonSize;
};

/** For mailto / external links that should not go through next/link. */
export function ButtonAnchor({ variant = "primary", size = "md", className, ...props }: ButtonAnchorProps) {
  return <a className={buttonStyles({ variant, size, className })} {...props} />;
}

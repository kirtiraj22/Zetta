"use client";

import { cn } from "@/lib/utils";

interface ToggleProps {
  id: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
  label: string;
  description?: string;
  disabled?: boolean;
}

export function Toggle({ id, checked, onChange, label, description, disabled = false }: ToggleProps) {
  return (
    <div className="flex items-start justify-between gap-4">
      <div className="min-w-0">
        <label htmlFor={id} className="block text-[13.5px] font-medium leading-tight text-ink">
          {label}
        </label>
        {description ? (
          <p className="mt-1 text-[12.5px] leading-snug text-muted">{description}</p>
        ) : null}
      </div>
      <button
        id={id}
        type="button"
        role="switch"
        aria-checked={checked}
        aria-label={label}
        disabled={disabled}
        onClick={() => onChange(!checked)}
        className={cn(
          "relative mt-0.5 h-6 w-11 shrink-0 rounded-full border transition-colors duration-200 disabled:opacity-45",
          checked ? "border-ink bg-ink" : "border-line-strong bg-paper-deep",
        )}
      >
        <span
          aria-hidden="true"
          className={cn(
            "absolute top-1/2 size-4 -translate-y-1/2 rounded-full bg-white shadow-[0_1px_3px_rgba(12,12,13,0.25)] transition-[left] duration-200",
            checked ? "left-[calc(100%-1.15rem)]" : "left-1",
          )}
        />
      </button>
    </div>
  );
}

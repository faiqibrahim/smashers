"use client";

import { cn } from "@/lib/cn";

export interface StepperProps {
  value: number;
  onChange: (next: number) => void;
  min?: number;
  max?: number;
  step?: number;
  /** Render the value (e.g. format minutes as a time). Defaults to the number. */
  format?: (value: number) => string;
  ariaLabel?: string;
  className?: string;
}

/** − / value / + control with min/max clamping (start time, duration, players). */
export function Stepper({
  value,
  onChange,
  min = -Infinity,
  max = Infinity,
  step = 1,
  format,
  ariaLabel,
  className,
}: StepperProps) {
  const clamp = (n: number) => Math.min(max, Math.max(min, n));
  const dec = () => onChange(clamp(value - step));
  const inc = () => onChange(clamp(value + step));

  const btn =
    "flex size-9 items-center justify-center rounded-[var(--radius-control)] border " +
    "border-[var(--hairline)] bg-[var(--surface)] text-lg leading-none text-[var(--text)] " +
    "transition-colors hover:border-[var(--text-faint)] disabled:cursor-not-allowed disabled:opacity-40 " +
    "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--orange-2)]";

  return (
    <div
      className={cn("inline-flex items-center gap-3", className)}
      role="group"
      aria-label={ariaLabel}
    >
      <button type="button" className={btn} onClick={dec} disabled={value <= min} aria-label="Decrease">
        −
      </button>
      <span
        className="min-w-16 text-center font-mono text-sm tabular-nums text-[var(--text)]"
        aria-live="polite"
      >
        {format ? format(value) : value}
      </span>
      <button type="button" className={btn} onClick={inc} disabled={value >= max} aria-label="Increase">
        +
      </button>
    </div>
  );
}

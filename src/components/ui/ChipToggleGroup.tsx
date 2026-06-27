"use client";

import { cn } from "@/lib/cn";

export interface ChipOption<T extends string | number> {
  value: T;
  label: string;
}

export interface ChipToggleGroupProps<T extends string | number> {
  options: ChipOption<T>[];
  /** Currently-selected values. */
  selected: T[];
  onChange: (next: T[]) => void;
  /** Disabled values (e.g. unavailable tables). */
  disabled?: T[];
  ariaLabel?: string;
  className?: string;
}

/** Multi-select chips — tables and weekday (Su–Sa) toggles. */
export function ChipToggleGroup<T extends string | number>({
  options,
  selected,
  onChange,
  disabled = [],
  ariaLabel,
  className,
}: ChipToggleGroupProps<T>) {
  const toggle = (value: T) => {
    onChange(
      selected.includes(value)
        ? selected.filter((v) => v !== value)
        : [...selected, value],
    );
  };

  return (
    <div className={cn("flex flex-wrap gap-2", className)} role="group" aria-label={ariaLabel}>
      {options.map((opt) => {
        const isOn = selected.includes(opt.value);
        const isOff = disabled.includes(opt.value);
        return (
          <button
            key={String(opt.value)}
            type="button"
            aria-pressed={isOn}
            disabled={isOff}
            onClick={() => toggle(opt.value)}
            className={cn(
              "min-w-9 rounded-[var(--radius-pill)] border px-3 py-1.5 text-sm font-semibold transition-colors",
              "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--orange-2)]",
              "disabled:cursor-not-allowed disabled:opacity-35",
              isOn
                ? "border-[var(--orange)] bg-[var(--orange)] text-[#0a0a0c]"
                : "border-[var(--hairline)] bg-[var(--surface)] text-[var(--text-muted)] hover:border-[var(--text-faint)] hover:text-[var(--text)]",
            )}
          >
            {opt.label}
          </button>
        );
      })}
    </div>
  );
}

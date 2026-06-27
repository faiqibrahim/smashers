import { cn } from "@/lib/cn";

export interface StatBlockProps {
  value: string;
  label: string;
  className?: string;
}

/** Big Anton number + mono caption — the design's hero/dashboard stat. */
export function StatBlock({ value, label, className }: StatBlockProps) {
  return (
    <div className={cn("flex flex-col gap-1", className)}>
      <span className="font-display text-3xl leading-none sm:text-4xl">
        {value}
      </span>
      <span className="font-mono text-[11px] uppercase tracking-[0.16em] text-[var(--text-muted)]">
        {label}
      </span>
    </div>
  );
}

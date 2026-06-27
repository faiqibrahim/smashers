import type { HTMLAttributes } from "react";
import { cn } from "@/lib/cn";

type Tone = "member" | "walkin" | "neutral" | "brand";

const tones: Record<Tone, string> = {
  member: "bg-[#e7eefb] text-[#2f6fdb]",
  walkin: "bg-[#eef0f3] text-[#687180]",
  neutral: "bg-[var(--surface-raised)] text-[var(--text-muted)] border border-[var(--hairline)]",
  brand: "bg-[var(--orange)]/15 text-[var(--orange)]",
};

export interface BadgeProps extends HTMLAttributes<HTMLSpanElement> {
  tone?: Tone;
}

/** Small pill tag — customer type (member/walk-in), counts, labels. */
export function Badge({ tone = "neutral", className, ...rest }: BadgeProps) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-[var(--radius-pill)] px-2 py-0.5",
        "font-mono text-[11px] font-bold uppercase tracking-[0.1em]",
        tones[tone],
        className,
      )}
      {...rest}
    />
  );
}

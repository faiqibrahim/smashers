import type { HTMLAttributes } from "react";
import { cn } from "@/lib/cn";

export interface EyebrowProps extends HTMLAttributes<HTMLParagraphElement> {
  /** Optional leading index, e.g. "01" → renders "01 / LABEL". */
  index?: string;
}

/** Mono, uppercase, letter-spaced label — the design's section eyebrow. */
export function Eyebrow({ index, className, children, ...rest }: EyebrowProps) {
  return (
    <p
      className={cn(
        "font-mono text-xs uppercase tracking-[0.18em] text-[var(--text-muted)]",
        className,
      )}
      {...rest}
    >
      {index && <span className="text-[var(--orange)]">{index} / </span>}
      {children}
    </p>
  );
}

import type { HTMLAttributes } from "react";
import { cn } from "@/lib/cn";

export interface CardProps extends HTMLAttributes<HTMLDivElement> {
  /** Lift + brighten the border on hover (design card behavior). */
  hover?: boolean;
}

export function Card({ hover, className, ...rest }: CardProps) {
  return (
    <div
      className={cn(
        "rounded-[var(--radius-card)] border border-[var(--hairline)] bg-[var(--surface)] p-5",
        "shadow-[0_20px_60px_rgba(0,0,0,0.12)]",
        hover &&
          "transition-[transform,border-color] duration-200 hover:-translate-y-1 hover:border-[var(--text-faint)]",
        className,
      )}
      {...rest}
    />
  );
}

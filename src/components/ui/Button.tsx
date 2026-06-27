import { forwardRef, type ButtonHTMLAttributes } from "react";
import { cn } from "@/lib/cn";

type Variant = "primary" | "ghost" | "subtle";
type Size = "sm" | "md" | "lg";

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant;
  size?: Size;
  loading?: boolean;
}

const base =
  "inline-flex items-center justify-center gap-2 rounded-[var(--radius-control)] " +
  "font-semibold transition-[transform,box-shadow,background-color,border-color] duration-150 " +
  "disabled:cursor-not-allowed disabled:opacity-55 " +
  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--orange-2)] focus-visible:ring-offset-2 " +
  "focus-visible:ring-offset-[var(--bg)]";

const variants: Record<Variant, string> = {
  // The design's CTA: orange fill, near-black text, orange glow, lift on hover.
  primary:
    "bg-[var(--orange)] text-[#0a0a0c] shadow-[0_10px_36px_rgba(255,94,26,0.4)] " +
    "hover:-translate-y-0.5 hover:bg-[var(--orange-2)] active:translate-y-0",
  ghost:
    "border border-[var(--hairline)] bg-transparent text-[var(--text)] " +
    "hover:-translate-y-0.5 hover:border-[var(--text-faint)]",
  subtle:
    "bg-[var(--surface-raised)] text-[var(--text)] hover:bg-[var(--surface)] " +
    "border border-[var(--hairline)]",
};

const sizes: Record<Size, string> = {
  sm: "px-3 py-1.5 text-xs",
  md: "px-5 py-2.5 text-sm",
  lg: "px-7 py-4 text-base",
};

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(
  function Button(
    { variant = "primary", size = "md", loading, className, children, disabled, ...rest },
    ref,
  ) {
    return (
      <button
        ref={ref}
        className={cn(base, variants[variant], sizes[size], className)}
        disabled={disabled || loading}
        aria-busy={loading || undefined}
        {...rest}
      >
        {loading && (
          <span
            className="size-3.5 animate-spin rounded-full border-2 border-current border-t-transparent"
            aria-hidden
          />
        )}
        {children}
      </button>
    );
  },
);

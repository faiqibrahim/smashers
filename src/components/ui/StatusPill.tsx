import { cn } from "@/lib/cn";
import type { BookingStatus } from "@/types";

const statusStyles: Record<BookingStatus, { chip: string; label: string }> = {
  confirmed: { chip: "bg-[#e7f6ee] text-[#1f9d57]", label: "Confirmed" },
  cancelled: { chip: "bg-[#fdeceb] text-[#d8453d]", label: "Cancelled" },
  "no-show": { chip: "bg-[#fbf2dc] text-[#c98a00]", label: "No-show" },
  held: { chip: "bg-[#eef1fb] text-[#3d5bd8]", label: "Held" },
  awaiting: { chip: "bg-[#fbf2dc] text-[#c98a00]", label: "Awaiting approval" },
  denied: { chip: "bg-[#fdeceb] text-[#d8453d]", label: "Payment denied" },
  expired: { chip: "bg-[#efefef] text-[#77777f]", label: "Expired" },
};

export interface StatusPillProps {
  status: BookingStatus;
  className?: string;
}

/** Filled chip for a booking status (staff table, account modal). */
export function StatusPill({ status, className }: StatusPillProps) {
  const s = statusStyles[status];
  return (
    <span
      className={cn(
        "inline-flex items-center rounded-[var(--radius-pill)] px-2 py-0.5",
        "font-mono text-[11px] font-bold uppercase tracking-[0.1em]",
        s.chip,
        className,
      )}
    >
      {s.label}
    </span>
  );
}

export interface LiveDotProps {
  /** Dot + glow color. Defaults to the acid "live" green. */
  color?: string;
  label: string;
  /** Pulse the dot (the design's open/live indicator). */
  pulse?: boolean;
  className?: string;
}

/** Dot + label indicator — open/closed, live status (the design's nav pill). */
export function LiveDot({
  color = "var(--acid)",
  label,
  pulse = true,
  className,
}: LiveDotProps) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-2 font-mono text-[11px] uppercase tracking-[0.16em]",
        className,
      )}
      style={{ color }}
    >
      <span
        className={cn("size-2 rounded-full", pulse && "animate-[sm-pulse_1.6s_ease-in-out_infinite]")}
        style={{ background: color, boxShadow: `0 0 10px ${color}` }}
        aria-hidden
      />
      {label}
    </span>
  );
}

"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { cn } from "@/lib/cn";

/**
 * Bespoke dark modal shell for the customer surface — the design's gradient
 * panel with a floating close button, rather than the generic titled `Modal`.
 * Handles the portal, Escape, click-outside, scroll-lock and focus, so the
 * three customer modals just supply their body. Renders nothing until `open`
 * (and `open` is always false at hydration), so there is no SSR mismatch.
 */
export function ModalShell({
  open,
  onClose,
  children,
  maxWidth = "max-w-[420px]",
  align = "center",
  testId,
}: {
  open: boolean;
  onClose: () => void;
  children: ReactNode;
  /** Tailwind max-width utility for the panel. */
  maxWidth?: string;
  /** Vertical alignment of the panel within the viewport. */
  align?: "center" | "top";
  testId?: string;
}) {
  const panelRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKey);
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    panelRef.current?.focus();
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = prevOverflow;
    };
  }, [open, onClose]);

  if (!open || typeof document === "undefined") return null;

  return createPortal(
    <div
      className={cn(
        "theme-customer fixed inset-0 z-[200] flex justify-center bg-[rgba(8,8,10,0.74)] backdrop-blur-[8px]",
        align === "top" ? "items-start px-4 py-6 sm:px-6 sm:py-12" : "items-center p-4 sm:p-6",
      )}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        tabIndex={-1}
        data-testid={testId}
        className={cn(
          "relative max-h-[88vh] max-h-[88dvh] w-full overflow-auto overscroll-contain rounded-[20px] border border-white/[0.12]",
          "bg-[linear-gradient(180deg,#17171c,#101013)] p-[22px] sm:p-[30px] text-[var(--text)]",
          "shadow-[0_30px_80px_rgba(0,0,0,0.6)] outline-none animate-[sm-rise_0.2s_ease-out]",
          maxWidth,
        )}
      >
        <button
          type="button"
          onClick={onClose}
          aria-label="Close"
          className="absolute right-[18px] top-[18px] h-[30px] w-[30px] rounded-lg border border-white/10 bg-white/[0.05] text-base leading-none text-[#c8c8cf] transition-colors hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--orange-2)]"
        >
          ×
        </button>
        {children}
      </div>
    </div>,
    document.body,
  );
}

/** Shared input style for the dark customer modal forms. */
export const modalInputClass =
  "w-full min-w-0 rounded-[10px] border border-white/[0.14] bg-white/[0.04] px-3.5 py-[13px] text-sm text-[#f4f4f2] outline-none transition-colors placeholder:text-[#6b6b74] focus:border-[var(--orange-2)]";

/** Shared error caption for the customer modals. */
export function ModalError({ message }: { message: string }) {
  if (!message) return null;
  return <div className="mt-3 text-[13px] leading-[1.4] text-[#ff8a7a]">{message}</div>;
}

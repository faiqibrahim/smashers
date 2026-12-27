"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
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
  phoneFull = false,
}: {
  open: boolean;
  onClose: () => void;
  children: ReactNode;
  /** Tailwind max-width utility for the panel. */
  maxWidth?: string;
  /** Vertical alignment of the panel within the viewport. */
  align?: "center" | "top";
  testId?: string;
  /** Phones: a full screen that slides in from the right with a ← Back bar (My bookings, client 2026-12-28). */
  phoneFull?: boolean;
}) {
  const panelRef = useRef<HTMLDivElement>(null);
  // Stay on screen for the closing animation (client, 2026-12-28: smooth, app-like windows).
  const [shown, setShown] = useState(open);
  if (open && !shown) setShown(true);
  const closing = shown && !open;
  useEffect(() => {
    if (!closing) return;
    const t = window.setTimeout(() => setShown(false), 220);
    return () => window.clearTimeout(t);
  }, [closing]);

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

  if (!shown || typeof document === "undefined") return null;

  return createPortal(
    <div
      className={cn(
        "theme-customer fixed inset-0 z-[200] flex justify-center bg-[rgba(8,8,10,0.74)] backdrop-blur-[8px] motion-reduce:animate-none",
        closing ? "pointer-events-none animate-[sm-fade-out_0.22s_ease-in_forwards]" : "animate-[sm-fade-in_0.2s_ease-out]",
        // Phones: a sheet that slides up from the bottom; bigger screens: centred (or near the top).
        "max-sm:items-end max-sm:p-0",
        align === "top" ? "sm:items-start sm:px-6 sm:py-12" : "sm:items-center sm:p-6",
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
          "shadow-[0_30px_80px_rgba(0,0,0,0.6)] outline-none motion-reduce:animate-none",
          phoneFull
            ? "max-sm:h-[100dvh] max-sm:max-h-none max-sm:rounded-none max-sm:border-0 max-sm:pb-[max(22px,env(safe-area-inset-bottom))] max-sm:pt-0"
            : "max-sm:max-h-[92dvh] max-sm:rounded-b-none max-sm:border-b-0 max-sm:pb-[max(22px,env(safe-area-inset-bottom))] max-sm:pt-[30px]",
          closing
            ? `${phoneFull ? "max-sm:animate-[sm-page-out_0.22s_ease-in_forwards]" : "max-sm:animate-[sm-sheet-out_0.22s_ease-in_forwards]"} sm:animate-[sm-fade-out_0.2s_ease-in_forwards]`
            : `${phoneFull ? "max-sm:animate-[sm-page-in_0.3s_cubic-bezier(0.22,0.8,0.3,1)]" : "max-sm:animate-[sm-sheet-in_0.34s_cubic-bezier(0.22,0.8,0.3,1)]"} sm:animate-[sm-rise_0.24s_ease-out]`,
          maxWidth,
        )}
      >
        {phoneFull ? (
          <div className="sticky top-0 z-[6] -mx-[22px] mb-4 flex h-[calc(52px+env(safe-area-inset-top))] items-center border-b border-white/[0.08] bg-[rgba(16,16,19,0.94)] px-3 pt-[env(safe-area-inset-top)] backdrop-blur-[10px] sm:hidden">
            <button
              type="button"
              onClick={onClose}
              data-testid={testId ? `${testId}-back` : undefined}
              className="flex h-10 items-center gap-1.5 rounded-lg px-2 text-[15px] font-semibold text-[#e4e4ea]"
            >
              <span aria-hidden className="text-[20px] leading-none">←</span> Back
            </button>
          </div>
        ) : (
          <span aria-hidden className="absolute left-1/2 top-2.5 h-1 w-10 -translate-x-1/2 rounded-full bg-white/20 sm:hidden" />
        )}
        <button
          type="button"
          onClick={onClose}
          aria-label="Close"
          className={`${phoneFull ? "max-sm:hidden " : ""}absolute right-[18px] top-[18px] h-[30px] w-[30px] rounded-lg border border-white/10 bg-white/[0.05] text-base leading-none text-[#c8c8cf] transition-colors hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--orange-2)]`}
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

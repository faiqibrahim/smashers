"use client";

import {
  useEffect,
  useRef,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";
import { cn } from "@/lib/cn";

export interface ModalProps {
  open: boolean;
  onClose: () => void;
  title?: ReactNode;
  children: ReactNode;
  /** Max width utility, e.g. "max-w-lg". */
  size?: string;
  /** Theme class so the modal matches its surface when portaled to <body>. */
  themeClass?: "theme-customer" | "theme-staff";
}

/** Centered modal: backdrop blur, click-outside + Escape to close, scroll-lock. */
export function Modal({
  open,
  onClose,
  title,
  children,
  size = "max-w-lg",
  themeClass = "theme-customer",
}: ModalProps) {
  const panelRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKey);
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    // Move focus into the dialog.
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
        themeClass,
        "fixed inset-0 z-50 flex items-center justify-center p-4",
        "bg-black/55 backdrop-blur-sm",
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
        className={cn(
          "w-full rounded-[var(--radius-card)] border border-[var(--hairline)] bg-[var(--surface)] text-[var(--text)]",
          "shadow-[0_30px_80px_rgba(0,0,0,0.45)] outline-none",
          "max-h-[90vh] overflow-y-auto animate-[sm-rise_0.2s_ease-out]",
          size,
        )}
      >
        <div className="flex items-start justify-between gap-4 border-b border-[var(--hairline)] p-5">
          <div className="font-display text-xl uppercase">{title}</div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="-m-1 rounded-md p-1 text-xl leading-none text-[var(--text-muted)] transition-colors hover:text-[var(--text)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--orange-2)]"
          >
            ×
          </button>
        </div>
        <div className="p-5">{children}</div>
      </div>
    </div>,
    document.body,
  );
}

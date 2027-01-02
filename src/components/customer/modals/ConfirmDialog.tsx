"use client";

import { useEffect, type ReactNode } from "react";
import { createPortal } from "react-dom";

/**
 * "Are you sure?" for actions a stray tap shouldn't do at once (client,
 * 2027-01-02: removing the profile photo). The safe button has the focus; a tap
 * outside or Escape keeps things as they are.
 */
export function ConfirmDialog({
  title,
  children,
  keepLabel,
  confirmLabel,
  pendingLabel,
  pending = false,
  testId,
  onConfirm,
  onClose,
}: {
  title: string;
  children?: ReactNode;
  keepLabel: string;
  confirmLabel: string;
  pendingLabel?: string;
  pending?: boolean;
  testId: string;
  onConfirm: () => void;
  onClose: () => void;
}) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.stopPropagation(); // close only this question, not the window under it
      onClose();
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [onClose]);

  return createPortal(
    <div
      role="alertdialog"
      aria-modal="true"
      aria-label={title}
      data-testid={testId}
      className="fixed inset-0 z-[210] flex animate-[sm-fade-in_0.18s_ease-out] items-center justify-center bg-[rgba(8,8,10,0.78)] p-5 backdrop-blur-[2px] motion-reduce:animate-none"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && !pending) onClose();
      }}
    >
      <div className="w-full max-w-[360px] animate-[sm-rise_0.22s_ease-out] rounded-2xl border border-white/10 bg-[#141418] p-5 text-center shadow-[0_20px_60px_rgba(0,0,0,.6)] motion-reduce:animate-none">
        <h4 className="mb-2 font-display text-[22px] uppercase">{title}</h4>
        {children && <div className="mb-5 text-[13.5px] leading-[1.55] text-[#c8c8cf]">{children}</div>}
        <div className="flex gap-2.5">
          <button
            type="button"
            data-testid={`${testId}-no`}
            onClick={onClose}
            disabled={pending}
            autoFocus
            className="flex-1 rounded-xl border border-white/15 p-3 text-[14px] font-semibold text-[#f4f4f2] hover:border-white/30 disabled:opacity-60"
          >
            {keepLabel}
          </button>
          <button
            type="button"
            data-testid={`${testId}-yes`}
            onClick={onConfirm}
            disabled={pending}
            className="flex-1 rounded-xl bg-[#ff5e4a] p-3 text-[14px] font-bold text-[#0a0a0c] disabled:opacity-60"
          >
            {pending ? (pendingLabel ?? confirmLabel) : confirmLabel}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}

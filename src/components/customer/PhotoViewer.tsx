"use client";

import { useEffect, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";

/**
 * Tap a profile photo to see it big (client, 2026-12-28): wraps the small
 * photo in a button; the photo opens full screen with the name under it.
 * Close with ✕, a tap anywhere or Esc. Rendered into <body>, so it sits above
 * modals (Account → Profile). `className` styles the button (size / shape).
 */
export function ViewablePhoto({ src, name, className = "", children }: { src: string; name: string; className?: string; children: ReactNode }) {
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation(); // close the photo, not the modal under it
        setOpen(false);
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [open]);

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label={`View ${name}'s photo`}
        data-testid="view-photo"
        className={`cursor-zoom-in outline-none focus-visible:ring-2 focus-visible:ring-[var(--orange)] ${className}`}
      >
        {children}
      </button>
      {open &&
        createPortal(
          <div
            role="dialog"
            aria-modal="true"
            aria-label={`${name}'s photo`}
            data-testid="photo-viewer"
            onClick={() => setOpen(false)}
            className="fixed inset-0 z-[300] flex animate-[sm-fade-in_0.2s_ease-out] flex-col items-center justify-center gap-4 motion-reduce:animate-none bg-[rgba(6,6,8,0.94)] p-5 backdrop-blur-[6px]"
          >
            <button
              type="button"
              aria-label="Close"
              onClick={() => setOpen(false)}
              className="absolute right-4 top-4 flex h-11 w-11 items-center justify-center rounded-full border border-white/15 bg-white/[0.06] text-[20px] text-white"
            >
              ✕
            </button>
            {/* eslint-disable-next-line @next/next/no-img-element -- our own /api/photos route (or a demo data URL) */}
            <img
              src={src}
              alt={`${name}'s photo`}
              className="max-h-[78vh] w-auto max-w-full rounded-2xl object-contain shadow-[0_30px_80px_rgba(0,0,0,0.6)]"
            />
            <div className="text-center font-display text-[22px] uppercase tracking-[0.02em] text-white">{name}</div>
          </div>,
          document.body,
        )}
    </>
  );
}

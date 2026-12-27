"use client";

import { useState, type ReactNode } from "react";

/**
 * A footer column that folds on phones (client, 2026-12-28: the phone footer
 * was a very long column). Below 560 px the title is a tap-to-open row
 * (`aside` shows next to it, e.g. OPEN NOW); from 560 px up it is a plain
 * title with the content always shown.
 */
export function FooterFold({ title, aside, children, testId }: { title: string; aside?: ReactNode; children: ReactNode; testId?: string }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="max-[559px]:border-b max-[559px]:border-white/[0.07]">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        data-testid={testId}
        className="flex w-full items-center justify-between gap-3 text-left max-[559px]:min-h-[54px] min-[560px]:pointer-events-none min-[560px]:mb-[18px]"
      >
        <span className="font-mono text-[11px] uppercase tracking-[0.16em] text-[var(--orange-2)]">{title}</span>
        <span className="flex items-center gap-3 min-[560px]:hidden">
          {aside}
          <span aria-hidden className={`text-[14px] text-[#9d9da6] transition-transform duration-200 ${open ? "rotate-180" : ""}`}>
            ▾
          </span>
        </span>
      </button>
      <div className={`${open ? "max-[559px]:animate-[sm-appear_0.26s_ease-out]" : "max-[559px]:hidden"} max-[559px]:pb-5`}>{children}</div>
    </div>
  );
}

"use client";

import { useState } from "react";
import { googleCalendarUrl, icsFile, type CalendarEvent } from "@/lib/calendar";

/**
 * "Add to calendar" (client, 2026-12-28): Google Calendar, or an .ics file that
 * Apple Calendar / Outlook / Samsung open — both with a reminder an hour before.
 */
export function CalendarButton({ event, testId, className = "" }: { event: CalendarEvent; testId?: string; className?: string }) {
  const [open, setOpen] = useState(false);
  const downloadIcs = () => {
    const url = URL.createObjectURL(new Blob([icsFile(event)], { type: "text/calendar;charset=utf-8" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = "smashers-booking.ics";
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
    setOpen(false);
  };
  const item =
    "flex min-h-[40px] items-center gap-2 rounded-lg px-3 text-left text-[13px] font-semibold text-[#f4f4f2] no-underline transition-colors hover:bg-white/[0.06]";
  return (
    <span className={`relative inline-block ${className}`}>
      <button
        type="button"
        data-testid={testId}
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        className="flex items-center gap-1.5 rounded-[9px] border border-white/15 bg-white/[0.04] px-3.5 py-[7px] text-xs font-semibold text-[#f4f4f2] transition-colors hover:border-white/30"
      >
        <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden>
          <rect x="3.5" y="5" width="17" height="15.5" rx="2.5" />
          <path d="M3.5 10h17M8 3v4M16 3v4M12 13v4M10 15h4" />
        </svg>
        Add to calendar
      </button>
      {open && (
        <span
          role="menu"
          className="absolute bottom-full left-0 z-[8] mb-1.5 flex w-[220px] animate-[sm-appear_0.18s_ease-out] flex-col rounded-xl border border-white/10 bg-[#1a1a20] p-1.5 shadow-[0_14px_40px_rgba(0,0,0,0.55)] motion-reduce:animate-none"
        >
          <a role="menuitem" href={googleCalendarUrl(event)} target="_blank" rel="noopener noreferrer" onClick={() => setOpen(false)} className={item}>
            Google Calendar
          </a>
          <button type="button" role="menuitem" onClick={downloadIcs} className={item}>
            Apple / other calendar
          </button>
        </span>
      )}
    </span>
  );
}

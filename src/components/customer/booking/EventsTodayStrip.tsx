import type { EventToday } from "@/lib/grid";

/** Events and table closures on the selected day, or a "nothing booked" note. */
export function EventsTodayStrip({
  sumDate,
  freeNote,
  events,
  tablesN,
}: {
  sumDate: string;
  freeNote: string;
  events: EventToday[];
  tablesN: number;
}) {
  // Phones (client, 2026-12-28): a day without events shows nothing here — "all tables open" adds nothing.
  return (
    <div className={events.length === 0 ? "max-sm:hidden" : undefined}>
      <div className="mb-3 flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <div className="whitespace-nowrap font-mono text-[11px] uppercase tracking-[0.14em] text-[#9d9da6]">
          On the schedule<span className="hidden min-[420px]:inline"> · {sumDate}</span>
        </div>
        <div className="whitespace-nowrap font-mono text-[10.5px] tracking-[0.08em] text-[var(--orange-2)]">
          {freeNote}
        </div>
      </div>
      <div className="mb-7 flex flex-col gap-2">
        {events.length === 0 ? (
          <div className="rounded-[10px] border border-[rgba(198,255,0,0.18)] bg-[rgba(198,255,0,0.06)] px-3.5 py-[11px] text-[13.5px] text-[#cfe98a]">
            No events scheduled — all {tablesN} tables open all day.
          </div>
        ) : (
          events.map((ev, i) => (
            <div
              key={`${ev.name}-${ev.range}-${i}`}
              className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-[10px] border border-white/[0.07] bg-white/[0.025] px-3.5 py-2.5"
              style={{ borderLeft: `3px solid ${ev.color}` }}
            >
              <span className="flex-1 text-sm font-semibold text-[var(--text)]">
                {ev.name}
              </span>
              <span className="whitespace-nowrap font-mono text-[11px] text-[#c8c8cf]">
                {ev.range}
              </span>
              <span className="whitespace-nowrap rounded-md bg-white/[0.05] px-2.5 py-1 font-mono text-[10px] tracking-[0.04em] text-[#9d9da6]">
                {ev.tablesLabel}
              </span>
            </div>
          ))
        )}
      </div>
    </div>
  );
}

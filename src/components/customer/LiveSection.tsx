"use client";

import { useState } from "react";
import type { Config } from "@/types";
import { useBookings } from "@/lib/hooks";
import { useArenaClock } from "@/lib/hooks/useArenaClock";
import { buildLiveBoard, type TableNowState } from "@/lib/schedule";
import { SectionTitle } from "./SectionTitle";
import { Skeleton } from "./Skeleton";

const STATE_STYLE: Record<TableNowState, { dot: string; label: string; text: string }> = {
  playing: { dot: "var(--orange)", label: "In play", text: "text-[var(--orange-2)]" },
  event: { dot: "#2f86d8", label: "Event", text: "text-[#7fb6ec]" },
  free: { dot: "var(--acid)", label: "Free now", text: "text-[var(--acid)]" },
  closed: { dot: "#55555c", label: "Closed", text: "text-[#9d9da6]" },
  blocked: { dot: "#8a8a93", label: "Table closed", text: "text-[#c8c8cf]" },
};

/**
 * `#live`: what's on each table right now, plus the next bookings and event
 * holds over the coming week, with who booked each slot (client request; the
 * public API sends names but never phones or amounts).
 * Refreshes with the bookings query (every minute) and the arena clock.
 */
export function LiveSection({ config, loading = false }: { config: Config; loading?: boolean }) {
  const { data: bookingsData } = useBookings();
  const clock = useArenaClock();
  const waiting = loading || bookingsData === undefined;
  // Phones: the next 3 in "Coming up", then "Show more" (no scrolling inside a box).
  const [more, setMore] = useState(false);
  const PHONE_N = 3;

  // Cheap to derive (a week of rows), so no memo.
  const board = clock && !waiting ? buildLiveBoard({ config, bookings: bookingsData ?? [], clock, limit: 30 }) : null;

  return (
    <section
      id="live"
      className="relative z-[2] mx-auto max-w-[1280px] scroll-mt-24 px-5 sm:px-10 py-[36px] sm:py-[52px]"
    >
      <div className="mb-[34px]">
        <SectionTitle
          label="Live schedule"
          sub="Which tables are free right now, and what's on next."
          extra={
            board?.open && (
              <span className="h-2 w-2 animate-[sm-pulse_1.6s_ease-in-out_infinite] rounded-full bg-[var(--acid)] motion-reduce:animate-none" />
            )
          }
        >
          On the tables <em>now</em>
        </SectionTitle>
      </div>

      <div className="grid grid-cols-1 items-start gap-[22px] min-[900px]:grid-cols-[1fr_1.2fr]">
        {/* Now: one row per table */}
        <div className="flex flex-col gap-2 sm:gap-3" data-testid="live-now">
          {(board?.tables ?? config.tableList.map((t) => ({ table: t.number, name: t.name, size: t.size, state: "closed" as const, detail: "" }))).map(
            (t) => {
              const st = STATE_STYLE[t.state];
              return (
                <div
                  key={t.table}
                  data-testid={`live-table-${t.table}`}
                  data-state={board ? t.state : undefined}
                  className="flex items-center justify-between gap-4 rounded-2xl border border-white/[0.08] bg-[#141418] transition-[border-color,background-color] duration-300 hover:border-[rgba(255,94,26,0.3)] hover:bg-[#17171c] px-4 py-3.5 sm:px-5 sm:py-4 min-[900px]:min-h-[96px]"
                >
                  <div className="min-w-0">
                    <div className="truncate font-display text-[19px] uppercase leading-none sm:text-[22px]">{t.name}</div>
                    {t.size && (
                      <div className="mt-1.5 font-mono text-[12px] tracking-[0.06em] text-[#9d9da6] max-sm:hidden">
                        {t.size}
                      </div>
                    )}
                  </div>
                  {waiting && <Skeleton className="h-[34px] w-[96px] rounded-lg" />}
                  {board && (
                    <div className="text-right">
                      <div className={`flex items-center justify-end gap-2 font-mono text-[11px] uppercase tracking-[0.14em] ${st.text}`}>
                        <span className="h-[7px] w-[7px] rounded-full" style={{ background: st.dot }} />
                        {st.label}
                      </div>
                      {t.detail && t.state !== "closed" && !st.label.toLowerCase().startsWith(t.detail.trim().toLowerCase()) && (
                        <div className="mt-1 text-[13px] text-[#c8c8cf]">{t.detail}</div>
                      )}
                    </div>
                  )}
                </div>
              );
            },
          )}
        </div>

        {/* Upcoming */}
        <div className="rounded-[20px] border border-white/[0.08] bg-[#111115] p-5" data-testid="live-upcoming">
          <div className="mb-3 font-mono text-[11px] uppercase tracking-[0.16em] text-[#9d9da6]">
            Coming up
          </div>
          {waiting && (
            <div className="flex flex-col gap-2.5">
              {[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-[52px] rounded-[10px]" />)}
            </div>
          )}
          {board && board.upcoming.length === 0 && (
            <div className="rounded-[10px] border border-[rgba(198,255,0,0.18)] bg-[rgba(198,255,0,0.06)] px-3.5 py-[11px] text-[13.5px] text-[#cfe98a]">
              Nothing booked yet. Every table is open.
            </div>
          )}
          {/* Fixed height: more events/bookings scroll inside the box. On phones the scroll
              carries on to the page at the box's end (no overscroll-contain: it trapped the finger). */}
          <div className="overflow-y-auto [scrollbar-width:thin] [scrollbar-color:rgba(255,255,255,0.18)_transparent] [&>*]:shrink-0 -mr-2 flex flex-col pr-2 sm:max-h-[380px] sm:overscroll-contain" data-testid="live-upcoming-list">
            {board?.upcoming.map((u, i) => (
              <div
                key={u.key}
                className={`${!more && i >= PHONE_N ? "max-sm:hidden " : i >= PHONE_N ? "max-sm:animate-[sm-appear_0.3s_ease-out] " : ""}grid grid-cols-[86px_1fr] items-center gap-3 border-b border-white/[0.06] py-2.5 last:border-b-0 min-[480px]:grid-cols-[96px_1fr_auto]`}
              >
                <div className="font-mono text-[11px] uppercase tracking-[0.06em] text-[#9d9da6]">{u.day}</div>
                <div className="min-w-0">
                  <div className="text-sm font-semibold text-[var(--text)]">{u.time}</div>
                  {u.who && (
                    <div className="truncate text-[13px] text-[var(--orange-2)]" data-testid={`live-who-${u.key}`}>
                      {u.who}
                    </div>
                  )}
                  <div className="text-[12.5px] leading-snug text-[#9d9da6]">
                    {u.kind === "event" ? (
                      <span style={{ color: u.color }}>{u.label}</span>
                    ) : (
                      u.label
                    )}
                    {" · "}
                    {u.tables}
                  </div>
                </div>
                <div className="col-span-2 hidden text-right min-[480px]:col-span-1 min-[480px]:block">
                  <span
                    className={`rounded-md px-2 py-1 font-mono text-[10px] tracking-[0.08em] ${
                      u.kind === "event"
                        ? "bg-[rgba(47,134,216,0.15)] text-[#7fb6ec]"
                        : u.kind === "closure"
                          ? "bg-[rgba(255,94,26,0.12)] text-[#ffb792]"
                          : "bg-white/[0.06] text-[#c8c8cf]"
                    }`}
                  >
                    {u.kind === "event" ? "EVENT" : u.kind === "closure" ? "CLOSED" : "BOOKED"}
                  </span>
                </div>
              </div>
            ))}
          </div>
          {board && board.upcoming.length > PHONE_N && (
            <button
              type="button"
              data-testid="live-more"
              onClick={() => setMore((m) => !m)}
              className="mt-2 flex min-h-[44px] w-full items-center justify-center rounded-xl border border-white/[0.1] bg-white/[0.03] text-[13.5px] font-semibold text-[#c8c8cf] sm:hidden"
            >
              {more ? "Show less ↑" : `Show ${board.upcoming.length - PHONE_N} more ↓`}
            </button>
          )}
          <a
            href="#booking"
            className="mt-4 inline-block font-mono text-xs uppercase tracking-[0.12em] text-[var(--acid)] no-underline"
          >
            Book a free slot →
          </a>
        </div>
      </div>
    </section>
  );
}

"use client";

import { useMemo, useState } from "react";
import type { Booking, Config } from "@/types";
import { useChangeBooking } from "@/lib/hooks";
import { arenaClock, fromISODate, weekdayOf } from "@/lib/date";
import { changeDays, changeStarts } from "@/lib/changeBooking";
import { cutoffLabel } from "@/lib/events";
import { tableName } from "@/lib/grid";
import { clockLabel } from "@/lib/time";

const DOWS = ["SUN", "MON", "TUE", "WED", "THU", "FRI", "SAT"];

/**
 * Account → "Change": move a confirmed booking to another day / time / table.
 * Same length, session and number of tables, so the price stays the same and
 * nothing new is paid (server: `changeBooking`; docs/14 "Changing a booking").
 */
export function ChangeBookingDialog({
  booking,
  bookings,
  config,
  onClose,
}: {
  booking: Booking;
  /** Everyone's bookings (others redacted) — to show which slots are free. */
  bookings: Booking[];
  config: Config;
  onClose: () => void;
}) {
  const change = useChangeBooking();
  // The booking as it was when the dialog opened (the list refetches after saving).
  const [before] = useState(booking);
  const [clock] = useState(() => arenaClock());
  const days = useMemo(() => changeDays(config, clock), [config, clock]);
  const [dateISO, setDateISO] = useState(days.includes(booking.dateISO) ? booking.dateISO : days[0]);
  const starts = useMemo(
    () => (dateISO ? changeStarts({ config, bookings, booking, dateISO, clock }) : []),
    [config, bookings, booking, dateISO, clock],
  );
  const [startMin, setStartMin] = useState<number | null>(dateISO === booking.dateISO ? booking.startMin : null);
  const [tables, setTables] = useState<number[]>(dateISO === booking.dateISO ? booking.tables : []);
  const [err, setErr] = useState("");
  const [done, setDone] = useState(false);

  const length = booking.endMin - booking.startMin;
  const need = booking.tables.length;
  const free = starts.find((s) => s.startMin === startMin)?.freeTables ?? [];
  const sameAsNow =
    dateISO === booking.dateISO && startMin === booking.startMin && [...tables].sort().join() === [...booking.tables].sort().join();
  const ready = startMin != null && tables.length === need && tables.every((t) => free.includes(t)) && !sameAsNow;

  const pickDay = (d: string) => {
    setDateISO(d);
    setStartMin(null);
    setTables([]);
    setErr("");
  };
  const pickStart = (s: number, freeTables: number[]) => {
    setStartMin(s);
    // Keep the current tables when they're free then; else preselect the first free ones.
    const keep = booking.tables.every((t) => freeTables.includes(t));
    setTables(keep ? booking.tables : freeTables.slice(0, need));
    setErr("");
  };
  const toggleTable = (t: number) => {
    setErr("");
    setTables((cur) =>
      cur.includes(t) ? cur.filter((x) => x !== t) : need === 1 ? [t] : cur.length < need ? [...cur, t] : cur,
    );
  };
  const save = () => {
    if (!ready || startMin == null) return;
    change.mutate(
      { id: booking.id, change: { dateISO, startMin, tables } },
      { onSuccess: () => setDone(true), onError: (e) => setErr(e.message) },
    );
  };

  const when = (d: string, s: number) => {
    const x = fromISODate(d);
    // Non-breaking spaces inside each time so "10:00 PM" never splits across lines.
    const t = (m: number) => clockLabel(m).replace(" ", "\u00a0");
    return `${DOWS[weekdayOf(d)].slice(0, 1)}${DOWS[weekdayOf(d)].slice(1).toLowerCase()} ${x.getDate()} · ${t(s)} – ${t(s + length)}`;
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Change booking"
      data-testid="change-dialog"
      className="fixed inset-0 z-[210] flex items-center justify-center bg-[rgba(8,8,10,0.78)] p-4 backdrop-blur-[2px]"
    >
      <div className="flex max-h-[92vh] w-full max-w-[440px] flex-col rounded-2xl border border-white/10 bg-[#141418] p-5 shadow-[0_20px_60px_rgba(0,0,0,.6)]">
        <div className="mb-1 font-mono text-[10.5px] uppercase tracking-[0.14em] text-[#9d9da6]">
          {done ? "Was" : "Now"}: {when(before.dateISO, before.startMin)}
        </div>
        <h4 className="mb-2 font-display text-[22px] uppercase">{done ? "Booking changed" : "Change booking"}</h4>

        {done ? (
          <>
            <p data-testid="change-done" className="mb-4 text-[13.5px] leading-[1.55] text-[#c8c8cf]">
              Your booking is now on <b className="text-[#f4f4f2]">{when(dateISO, startMin!)}</b> ·{" "}
              {tables.map((t) => tableName(config.tableList, t)).join(" + ")}. We&apos;ve sent the new details on WhatsApp.
            </p>
            <button
              type="button"
              data-testid="change-close"
              onClick={onClose}
              className="w-full rounded-xl border border-white/15 p-3 text-[14px] font-semibold text-[#f4f4f2] hover:border-white/30"
            >
              OK
            </button>
          </>
        ) : (
          <>
            <p className="mb-3 text-[12.5px] leading-[1.5] text-[#9d9da6]">
              Same length and session, so the price stays the same. Changes are possible up to{" "}
              {cutoffLabel(config.cancelCutoff)} before the start.
            </p>

            <div className="-mr-2 flex-1 overflow-y-auto overscroll-contain pr-2 [scrollbar-width:thin]">
              <Label>Day</Label>
              <div className="mb-3 flex gap-1.5 overflow-x-auto pb-1 [scrollbar-width:none]">
                {days.map((d) => (
                  <button
                    key={d}
                    type="button"
                    data-testid={`change-day-${d}`}
                    onClick={() => pickDay(d)}
                    className={`flex min-w-[48px] shrink-0 flex-col items-center rounded-[10px] border px-2 py-1.5 ${
                      d === dateISO
                        ? "border-[var(--orange)] bg-[rgba(255,94,26,0.14)] text-[#f4f4f2]"
                        : "border-white/10 text-[#c8c8cf] hover:border-white/25"
                    }`}
                  >
                    <span className="font-mono text-[9.5px] tracking-[0.1em]">{DOWS[weekdayOf(d)]}</span>
                    <span className="text-[15px] font-bold">{fromISODate(d).getDate()}</span>
                  </button>
                ))}
              </div>

              <Label>Start time</Label>
              {starts.length ? (
                <div className="mb-3 grid grid-cols-4 gap-1.5">
                  {starts.map((s) => (
                    <button
                      key={s.startMin}
                      type="button"
                      data-testid={`change-start-${s.startMin}`}
                      onClick={() => pickStart(s.startMin, s.freeTables)}
                      className={`rounded-[9px] border px-1 py-1.5 font-mono text-[11.5px] ${
                        s.startMin === startMin
                          ? "border-[var(--orange)] bg-[rgba(255,94,26,0.14)] text-[#f4f4f2]"
                          : "border-white/10 text-[#c8c8cf] hover:border-white/25"
                      }`}
                    >
                      {clockLabel(s.startMin)}
                    </button>
                  ))}
                </div>
              ) : (
                <p className="mb-3 text-[13px] text-[#9d9da6]">No free times that day — try another day.</p>
              )}

              {startMin != null && (
                <>
                  <Label>{need === 1 ? "Table" : `Tables (pick ${need})`}</Label>
                  <div className="mb-1 flex flex-wrap gap-1.5">
                    {config.tableList.map((t) => {
                      const ok = free.includes(t.number);
                      return (
                        <button
                          key={t.number}
                          type="button"
                          disabled={!ok}
                          data-testid={`change-table-${t.number}`}
                          onClick={() => toggleTable(t.number)}
                          className={`rounded-[9px] border px-3 py-1.5 text-[13px] disabled:cursor-not-allowed disabled:opacity-35 ${
                            tables.includes(t.number)
                              ? "border-[var(--orange)] bg-[rgba(255,94,26,0.14)] text-[#f4f4f2]"
                              : "border-white/10 text-[#c8c8cf] hover:border-white/25"
                          }`}
                        >
                          {t.name || tableName(config.tableList, t.number)}
                          {!ok && " · taken"}
                        </button>
                      );
                    })}
                  </div>
                </>
              )}
            </div>

            {err && (
              <div data-testid="change-error" className="mt-3 text-[12.5px] text-[#ff8a7a]">
                {err}
              </div>
            )}
            {ready && startMin != null && (
              <div data-testid="change-summary" className="mt-3 text-[12.5px] text-[#c8c8cf]">
                New: <b className="text-[#f4f4f2]">{when(dateISO, startMin)}</b> ·{" "}
                {tables.map((t) => tableName(config.tableList, t)).join(" + ")}
              </div>
            )}
            <div className="mt-4 flex gap-2.5">
              <button
                type="button"
                data-testid="change-cancel"
                onClick={onClose}
                className="flex-1 rounded-xl border border-white/15 p-3 text-[14px] font-semibold text-[#f4f4f2] hover:border-white/30"
              >
                Keep as is
              </button>
              <button
                type="button"
                data-testid="change-save"
                onClick={save}
                disabled={!ready || change.isPending}
                className="flex-1 rounded-xl bg-[var(--orange)] p-3 text-[14px] font-bold text-[#0a0a0c] disabled:opacity-40"
              >
                {change.isPending ? "Saving…" : "Save change"}
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

function Label({ children }: { children: React.ReactNode }) {
  return <div className="mb-1.5 font-mono text-[10px] uppercase tracking-[0.14em] text-[#6b6b74]">{children}</div>;
}

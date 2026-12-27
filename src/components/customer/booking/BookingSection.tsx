"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import type { Config, Session } from "@/types";
import { useBookings, useStaffAuth } from "@/lib/hooks";
import { unavailabilityReason } from "@/lib/occupancy";
import { clockLabel, SLOT_MINUTES } from "@/lib/time";
import { BOOK_AGAIN_EVENT, useBookingDraft, type BookAgainDetail } from "@/lib/hooks/useBookingDraft";
import { glideTo } from "@/lib/smoothScroll";
import { buildBookingView, tableName } from "@/lib/grid";
import { businessNow, dayWindow } from "@/lib/hours";
import { addDaysISO, arenaClock, fromISODate, minutesUntil, weekdayOf } from "@/lib/date";
import { useArenaClock } from "@/lib/hooks/useArenaClock";
import { DayPicker } from "./DayPicker";
import { EventsTodayStrip } from "./EventsTodayStrip";
import { TimeControls } from "./TimeControls";
import { BookingGrid } from "./BookingGrid";
import { BookingBar, BookingSummary } from "./BookingSummary";
import { money } from "@/lib/format";
import { BookingModal } from "../modals/BookingModal";
import { useToast } from "@/components/ui";
import { SectionTitle } from "../SectionTitle";

const DOWS = ["SUN", "MON", "TUE", "WED", "THU", "FRI", "SAT"];

/** The booking the grid has assembled — snapshotted for the confirm modal. */
export interface BookingPending {
  tables: number[];
  dateISO: string;
  startMin: number;
  endMin: number;
  durLabel: string;
  total: number;
  /** Session type id + label (Singles / Doubles / Mix). */
  session: string;
  sessionLabel: string;
  /** Display labels captured at confirm time so the modal stays consistent. */
  tableLabel: string;
  sumDate: string;
  rangeLabel: string;
}

/**
 * `#booking` — the live booking feature. Orchestrates the day picker, events
 * strip, time controls, grid, and summary over `useBookingDraft` + the pure
 * `buildBookingView` model, reading real bookings for availability. `onConfirm`
 * opens the booking modal (checkpoint 3); `onViewBookings` opens the account
 * modal.
 */
/** Stand-in "today" before the client clock is known (never shown). */
const PLACEHOLDER_DATE = "2000-01-02";

export function BookingSection({
  config,
  session,
  onViewBookings,
  onRequestLogin,
  loading = false,
}: {
  config: Config;
  session: Session | null;
  onViewBookings: () => void;
  onRequestLogin: () => void;
  /** The sheet's config is still loading. */
  loading?: boolean;
}) {
  // Refresh every 30 s so holds, approvals and new bookings show up promptly.
  const { data: bookingsData } = useBookings({ pollMs: 30_000 });
  const bookings = useMemo(() => bookingsData ?? [], [bookingsData]);
  // Re-draw the grid the moment the next unpaid hold lapses (its slot frees up).
  const [holdTick, setHoldTick] = useState(0);
  useEffect(() => {
    const next = Math.min(
      ...bookings
        .filter((b) => b.status === "held" && b.holdExpiresAt)
        .map((b) => Date.parse(b.holdExpiresAt!))
        .filter((t) => t > Date.now()),
    );
    if (!Number.isFinite(next)) return;
    const id = setTimeout(() => setHoldTick((n) => n + 1), next - Date.now() + 250);
    return () => clearTimeout(id);
  }, [bookings, holdTick]);

  const { toast } = useToast();
  const { data: staffView = false } = useStaffAuth();
  // Why a typed start time was moved (before opening / too late to fit).
  const [typedNote, setTypedNote] = useState("");
  const [pending, setPending] = useState<BookingPending | null>(null);
  const [bookOpen, setBookOpen] = useState(false);
  // Booking needs an account: a logged-out confirm asks to log in, keeps the
  // selection, and reopens the confirm step once the session arrives.
  const [resumeAfterLogin, setResumeAfterLogin] = useState(false);
  const isUser = !!session;
  if (resumeAfterLogin && session) {
    setResumeAfterLogin(false);
    setBookOpen(true);
  }

  // `null` during SSR/hydration (the page is prerendered at build time); the
  // real date arrives right after. Until then a fixed placeholder date keeps the
  // grid computable while the day numbers render blank.
  // The club's business day: until last night's closing (1 AM / 4 AM) it is
  // still last night, so 12:30 AM can book the 12:30 – 1 AM slot.
  const clock = useArenaClock();
  const today = clock ? businessNow(config, clock).dateISO : null;
  const days = useMemo(() => {
    const base = today ?? PLACEHOLDER_DATE;
    return Array.from({ length: 7 }, (_, i) => {
      const iso = addDaysISO(base, i);
      const dow = weekdayOf(iso);
      return {
        iso,
        dow,
        dowLabel: i === 0 ? "TODAY" : today ? DOWS[dow] : "",
        num: today ? fromISODate(iso).getDate() : null,
      };
    });
  }, [today]);

  const windowFor = (i: number) => {
    const d = days[Math.min(i, days.length - 1)];
    const w = dayWindow(config, d.iso, d.dow);
    return w ? { openMin: w.openMin, span: w.lastEndMin - w.openMin } : { openMin: 0, span: 0 };
  };
  const draft = useBookingDraft(windowFor);

  // "Book again" from My bookings (client, 2026-12-28): the same tables, session,
  // start and length on the first of the next 7 days where it fits and hasn't
  // started yet. The customer still checks the grid and books as usual.
  const { applyPreset } = draft;
  useEffect(() => {
    if (!today) return;
    const apply = (p: BookAgainDetail) => {
      const i = days.findIndex((d, idx) => {
        const w = dayWindow(config, d.iso, d.dow);
        if (!w || p.startMin < w.openMin || p.startMin + p.durMin > w.lastEndMin) return false;
        return idx > 0 || minutesUntil(d.iso, p.startMin, arenaClock()) > 5;
      });
      if (i < 0) {
        toast("That time isn't open in the next 7 days — pick another time.", "info");
        return;
      }
      applyPreset({
        dateIndex: i,
        startMin: p.startMin,
        durSlots: Math.max(1, Math.round(p.durMin / SLOT_MINUTES)),
        tables: p.tables.filter((t) => t >= 1 && t <= config.tables),
        sessionId: config.pricing.sessions.some((s) => s.id === p.sessionId) ? p.sessionId : "",
      });
      const section = document.getElementById("booking");
      if (section) glideTo(section);
      toast(`Same booking picked for ${i === 0 ? "today" : i === 1 ? "tomorrow" : fromISODate(days[i].iso).toLocaleDateString("en-GB", { weekday: "long" })} — check it and book.`, "success");
    };
    const onAgain = (e: Event) => {
      const p = (e as CustomEvent<BookAgainDetail>).detail;
      if (p) apply(p);
    };
    // Came from another page: "/?again={…}#booking".
    const fromLink = new URLSearchParams(window.location.search).get("again");
    if (fromLink) {
      history.replaceState(null, "", `${window.location.pathname}#booking`);
      try {
        const p = JSON.parse(fromLink) as BookAgainDetail;
        if (Number.isFinite(p.startMin) && Number.isFinite(p.durMin) && Array.isArray(p.tables)) apply(p);
      } catch {
        // A broken link: just show the booking section.
      }
    }
    window.addEventListener(BOOK_AGAIN_EVENT, onAgain);
    return () => window.removeEventListener(BOOK_AGAIN_EVENT, onAgain);
  }, [today, days, config, applyPreset, toast]);
  const selected = days[Math.min(draft.dateIndex, days.length - 1)];

  // Minutes since today's opening right now (null before the client clock is
  // known, or when the club isn't open yet / has closed for the day).
  const sinceOpenNow = (() => {
    if (!today || draft.dateIndex !== 0) return null;
    const w = windowFor(0);
    if (w.span <= 0) return null;
    const m = -minutesUntil(today, w.openMin, arenaClock());
    return m > 0 && m < w.span ? m : null;
  })();
  // Open today's grid at the current time: start the draft at the next
  // half-hour once (later picks are the customer's own).
  const [startedAtNow, setStartedAtNow] = useState(false);
  if (!startedAtNow && today) {
    setStartedAtNow(true);
    if (sinceOpenNow != null) {
      const w = windowFor(0);
      draft.setStartMin(w.openMin + Math.ceil(sinceOpenNow / SLOT_MINUTES) * SLOT_MINUTES, w);
    }
  }
  // Today: the grid scrolls to the current time; other days to the chosen start.
  const focusSlot = sinceOpenNow != null ? Math.floor(sinceOpenNow / SLOT_MINUTES) : Math.floor(draft.startOffset / SLOT_MINUTES);
  const scrollKey = `${selected.iso}:${today ? "ready" : "pending"}`;
  const sumDate = draft.dateIndex === 0 ? "Today" : `${DOWS[selected.dow]} ${selected.num}`;

  const view = useMemo(
    () =>
      buildBookingView({
        config,
        bookings,
        dateISO: selected.iso,
        dow: selected.dow,
        startOffset: draft.startOffset,
        durSlots: draft.durSlots,
        selectedTables: draft.selectedTables,
        sessionId: draft.sessionId,
        viewer: { phone: session?.phone ?? null, staff: staffView },
      }),
    // holdTick: recompute when a hold lapses (availability depends on the clock).
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [config, bookings, selected.iso, selected.dow, draft.startOffset, draft.durSlots, draft.selectedTables, draft.sessionId, session?.phone, staffView, holdTick],
  );
  const selectedSession = config.pricing.sessions.find((s) => s.id === view.sessionId);

  /** A typed start: fit it into the day's hours and say so when it had to move. */
  const handleStartSet = (min: number) => {
    const w = windowFor(draft.dateIndex);
    const latest = w.openMin + w.span - draft.durSlots * SLOT_MINUTES;
    let note = "";
    if (w.span <= 0) note = "";
    else if (min < w.openMin) {
      note = `Bookings start from ${clockLabel(w.openMin)}, so we moved your start to ${clockLabel(w.openMin)}.`;
    } else if (min > latest) {
      const latestOk = Math.max(w.openMin, latest);
      note = `A ${view.durLabel} session has to end by ${clockLabel(w.openMin + w.span)} (closing), so the latest start is ${clockLabel(latestOk)}.`;
    }
    setTypedNote(note);
    draft.setStartMin(min);
  };

  // Selected tables that can't be booked at this time, and why.
  const takenNote = (() => {
    if (view.closed || draft.confirmed) return ""; // just booked: the success panel says it
    const blocked = draft.selectedTables
      .filter((t) => t <= config.tables && !view.activeTables.includes(t))
      .map((t) => ({
        t,
        reason: unavailabilityReason({
          config, bookings, table: t, dateISO: selected.iso, dow: selected.dow,
          startMin: view.startMin, endMin: view.endMin,
        }),
      }))
      .filter((x) => x.reason);
    if (!blocked.length) return "";
    const why = { booking: "already booked", event: "held for an event", maintenance: "closed" } as const;
    return (
      blocked.map((x) => `${tableName(config.tableList, x.t)} is ${why[x.reason!]}`).join(", ") +
      ` between ${view.rangeLabel}. Pick a free table or another time.`
    );
  })();

  const handleConfirm = () => {
    if (!view.valid) return;
    setPending({
      tables: view.activeTables,
      dateISO: selected.iso,
      startMin: view.startMin,
      endMin: view.endMin,
      durLabel: view.durLabel,
      total: view.total,
      session: view.sessionId,
      sessionLabel: view.rateLabel,
      tableLabel: view.tableLabel,
      sumDate,
      rangeLabel: view.rangeLabel,
    });
    if (!session) {
      setResumeAfterLogin(true);
      toast("Log in or create an account to book", "info");
      onRequestLogin();
      return;
    }
    setBookOpen(true);
  };

  // The modal stays open on confirmation (it shows the outcome); just flag the summary.
  const { setConfirmed } = draft;
  const handlePlaced = useCallback(() => setConfirmed(true), [setConfirmed]);

  return (
    <section id="booking" className="relative z-[2] mx-auto max-w-[1280px] scroll-mt-24 px-5 sm:px-10 py-[36px] sm:py-[52px]">
      <div className="mb-[46px]">
        <SectionTitle label="Book a table" sub="Pick a day, a start time and a table — you see the price before you book.">
          Grab your <em>table</em>
        </SectionTitle>
      </div>

      <div className="grid grid-cols-1 items-start gap-[22px] min-[900px]:grid-cols-[1.7fr_1fr]">
        <div className="rounded-[20px] border border-white/[0.08] bg-[#111115] p-[26px]">
          <DayPicker
            days={days}
            activeIndex={draft.dateIndex}
            onSelect={draft.setDateIndex}
          />
          {view.closed ? (
            <div className="rounded-[14px] border border-white/[0.08] bg-[#0d0d11] px-5 py-10 text-center text-sm text-[#c8c8cf]">
              The club is closed on {sumDate === "Today" ? "today" : sumDate}. Please pick another day.
            </div>
          ) : (
            <>
              <EventsTodayStrip
                sumDate={sumDate}
                freeNote={view.freeNote}
                events={view.eventsToday}
                tablesN={config.tables}
              />
              {/* Who's playing — sets the rate (was in the summary). */}
              <div className="mb-5">
                <div className="mb-2.5 font-mono text-[11px] uppercase tracking-[0.16em] text-[#9d9da6]">Session</div>
                <div role="radiogroup" aria-label="Session type" className="grid grid-cols-3 gap-1 rounded-[12px] bg-white/[0.04] p-1 sm:gap-2.5 sm:rounded-none sm:bg-transparent sm:p-0">
                  {config.pricing.sessions.map((s) => {
                    const on = s.id === view.sessionId;
                    return (
                      <button
                        key={s.id}
                        type="button"
                        role="radio"
                        aria-checked={on}
                        data-testid={`session-${s.id}`}
                        onClick={() => draft.setSession(s.id)}
                        className={`min-h-[42px] rounded-[9px] border px-1 py-1.5 text-center min-[400px]:px-2 sm:min-h-[52px] sm:rounded-[11px] sm:py-2 transition-colors ${
                          on ? "border-[var(--orange)] bg-[rgba(255,94,26,0.12)]" : "border-transparent sm:border-white/[0.1] sm:bg-white/[0.03] hover:border-white/25"
                        }`}
                      >
                        {/* Phones: a long name ("Singles & Doubles Mix") shows its last word, so all three fit on one line. */}
                        <span className="block text-[14px] font-bold" title={s.label}>
                          <span className="sm:hidden">{shortSession(s.label)}</span>
                          <span className="max-sm:hidden">{s.label}</span>
                        </span>
                        <span className={`block whitespace-nowrap font-mono text-[11px] max-sm:hidden ${on ? "text-[var(--orange-2)]" : "text-[#a8a8b0]"}`}>{money(s.price)}/hr</span>
                      </button>
                    );
                  })}
                </div>
                {selectedSession && (
                  <div className="mt-2 font-mono text-[11.5px] text-[#a8a8b0] sm:hidden" data-testid="session-price">
                    <span className="text-[var(--orange-2)]">{money(selectedSession.price)}/hr</span> per table · 30 min = half
                  </div>
                )}
              </div>
              <TimeControls
                startMin={view.startMin}
                durLabel={view.durLabel}
                startNote={[typedNote, takenNote].filter(Boolean).join(" ")}
                onStartSet={handleStartSet}
                onStartStep={(d) => {
                  setTypedNote("");
                  draft.startStep(d);
                }}
                onDurStep={draft.durStep}
                onDurSet={draft.durSet}
              />
              <BookingGrid
                view={view}
                tablesN={config.tables}
                onPickCell={draft.pickCell}
                onToggleTable={draft.toggleTable}
                staffView={staffView}
                focusSlot={focusSlot}
                scrollKey={scrollKey}
                nowMin={sinceOpenNow}
                loading={loading || bookingsData === undefined}
              />
            </>
          )}
        </div>

        {/* Phones use the bar at the bottom instead. */}
        <div className="max-[899px]:hidden">
          <BookingSummary
          view={view}
          sumDate={sumDate}
          sessions={config.pricing.sessions}
          sessionId={view.sessionId}
          onSessionChange={draft.setSession}
          confirmed={draft.confirmed}
          placed={pending}
          isUser={isUser}
          onConfirm={handleConfirm}
          onViewBookings={onViewBookings}
          hideSessions
          />
        </div>
      </div>

      {!view.closed && <BookingBar view={view} sumDate={sumDate} isUser={isUser} onConfirm={handleConfirm} />}

      <BookingModal
        open={bookOpen}
        onClose={() => setBookOpen(false)}
        session={session}
        pending={pending}
        config={config}
        onPlaced={handlePlaced}
        onRequestLogin={() => {
          setBookOpen(false);
          onRequestLogin();
        }}
      />
    </section>
  );
}

/** "Singles & Doubles Mix" → "Mix"; short names stay as they are. */
function shortSession(label: string): string {
  const t = label.trim();
  return t.length <= 10 ? t : (t.split(/\s+/).pop() ?? t);
}

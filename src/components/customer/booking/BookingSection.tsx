"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import type { Config, Session } from "@/types";
import { useBookings, useStaffAuth } from "@/lib/hooks";
import { unavailabilityReason } from "@/lib/occupancy";
import { clockLabel, SLOT_MINUTES } from "@/lib/time";
import { useBookingDraft } from "@/lib/hooks/useBookingDraft";
import { buildBookingView, tableName } from "@/lib/grid";
import { businessNow, dayWindow } from "@/lib/hours";
import { addDaysISO, arenaClock, fromISODate, minutesUntil, weekdayOf } from "@/lib/date";
import { useArenaClock } from "@/lib/hooks/useArenaClock";
import { DayPicker } from "./DayPicker";
import { EventsTodayStrip } from "./EventsTodayStrip";
import { TimeControls } from "./TimeControls";
import { BookingGrid } from "./BookingGrid";
import { BookingSummary } from "./BookingSummary";
import { BookingModal } from "../modals/BookingModal";
import { useToast } from "@/components/ui";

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
}: {
  config: Config;
  session: Session | null;
  onViewBookings: () => void;
  onRequestLogin: () => void;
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
    <section id="booking" className="relative z-[2] mx-auto max-w-[1280px] scroll-mt-24 px-5 pb-[110px] pt-[60px] sm:px-10">
      <div className="mb-[46px]">
        <div className="mb-3.5 font-mono text-xs uppercase tracking-[0.2em] text-[var(--orange)]">
          04 / Book a table
        </div>
        <h2 className="font-display text-[clamp(34px,5vw,64px)] uppercase leading-[0.96] tracking-[-0.01em]">
          Grab your table
          <br />
          in real time.
        </h2>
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
              />
            </>
          )}
        </div>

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
        />
      </div>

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

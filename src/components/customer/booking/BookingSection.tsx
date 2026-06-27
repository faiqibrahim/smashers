"use client";

import { useMemo } from "react";
import type { Config } from "@/types";
import { useBookings } from "@/lib/hooks";
import { useBookingDraft } from "@/lib/hooks/useBookingDraft";
import { buildBookingView } from "@/lib/grid";
import { slotCount } from "@/lib/time";
import { addDaysISO, fromISODate, todayISO, weekdayOf } from "@/lib/date";
import { DayPicker } from "./DayPicker";
import { EventsTodayStrip } from "./EventsTodayStrip";
import { TimeControls } from "./TimeControls";
import { BookingGrid } from "./BookingGrid";
import { BookingSummary } from "./BookingSummary";

const DOWS = ["SUN", "MON", "TUE", "WED", "THU", "FRI", "SAT"];

/** The booking the grid has assembled — handed to the confirm modal. */
export interface BookingPending {
  tables: number[];
  dateISO: string;
  startMin: number;
  endMin: number;
  durLabel: string;
  total: number;
  players: number;
}

/**
 * `#booking` — the live booking feature. Orchestrates the day picker, events
 * strip, time controls, grid, and summary over `useBookingDraft` + the pure
 * `buildBookingView` model, reading real bookings for availability. `onConfirm`
 * opens the booking modal (checkpoint 3); `onViewBookings` opens the account
 * modal.
 */
export function BookingSection({
  config,
  isUser,
  onConfirm,
  onViewBookings,
}: {
  config: Config;
  isUser: boolean;
  onConfirm: (pending: BookingPending) => void;
  onViewBookings: () => void;
}) {
  const { data: bookingsData } = useBookings();
  const bookings = useMemo(() => bookingsData ?? [], [bookingsData]);

  const count = slotCount(config.openFrom, config.openTo);
  const draft = useBookingDraft(count);

  const days = useMemo(() => {
    const today = todayISO();
    return Array.from({ length: 7 }, (_, i) => {
      const iso = addDaysISO(today, i);
      const dow = weekdayOf(iso);
      return { iso, dow, dowLabel: i === 0 ? "TODAY" : DOWS[dow], num: fromISODate(iso).getDate() };
    });
  }, []);

  const selected = days[Math.min(draft.dateIndex, days.length - 1)];
  const sumDate = draft.dateIndex === 0 ? "Today" : `${DOWS[selected.dow]} ${selected.num}`;

  const view = useMemo(
    () =>
      buildBookingView({
        config,
        bookings,
        dateISO: selected.iso,
        dow: selected.dow,
        startSlot: draft.startSlot,
        durSlots: draft.durSlots,
        selectedTables: draft.selectedTables,
      }),
    [config, bookings, selected.iso, selected.dow, draft.startSlot, draft.durSlots, draft.selectedTables],
  );

  const handleConfirm = () => {
    if (!view.valid) return;
    onConfirm({
      tables: view.activeTables,
      dateISO: selected.iso,
      startMin: view.startMin,
      endMin: view.endMin,
      durLabel: view.durLabel,
      total: view.total,
      players: draft.players,
    });
  };

  return (
    <section id="booking" className="relative z-[2] mx-auto max-w-[1280px] scroll-mt-24 px-5 pb-[110px] pt-[60px] sm:px-10">
      <div className="mb-[46px]">
        <div className="mb-3.5 font-mono text-xs uppercase tracking-[0.2em] text-[var(--orange)]">
          02 / Live booking
        </div>
        <h2 className="font-display text-[clamp(34px,5vw,64px)] uppercase leading-[0.96] tracking-[-0.01em]">
          Grab your table
          <br />
          in real time.
        </h2>
      </div>

      <div className="grid grid-cols-1 items-start gap-[22px] min-[900px]:grid-cols-[1.7fr_1fr]">
        <div className="rounded-[20px] border border-white/[0.08] bg-[#111115] p-[26px]">
          <DayPicker days={days} activeIndex={draft.dateIndex} onSelect={draft.setDateIndex} />
          <EventsTodayStrip
            sumDate={sumDate}
            freeNote={view.freeNote}
            events={view.eventsToday}
            tablesN={config.tables}
          />
          <TimeControls
            startLabel={view.rangeLabel.split(" – ")[0]}
            durLabel={view.durLabel}
            onStartStep={draft.startStep}
            onDurStep={draft.durStep}
            onDurSet={draft.durSet}
          />
          <BookingGrid
            view={view}
            tablesN={config.tables}
            onPickCell={draft.pickCell}
            onToggleTable={draft.toggleTable}
          />
        </div>

        <BookingSummary
          view={view}
          sumDate={sumDate}
          players={draft.players}
          onIncPlayers={draft.incPlayers}
          onDecPlayers={draft.decPlayers}
          confirmed={draft.confirmed}
          isUser={isUser}
          onConfirm={handleConfirm}
          onViewBookings={onViewBookings}
        />
      </div>
    </section>
  );
}

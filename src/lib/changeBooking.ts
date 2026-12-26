/**
 * Choices for moving a confirmed booking (Account → Change): the days the club
 * is open in the next two weeks, and on one day the start times where enough
 * tables are free for the booking's length. Same length, session and number of
 * tables as before, so the price never changes (server: `changeBooking`).
 */
import type { Booking, Config, DateISO } from "@/types";
import { addDaysISO, minutesUntil, weekdayOf } from "@/lib/date";
import { businessNow, dayWindow } from "@/lib/hours";
import { unavailabilityReason } from "@/lib/occupancy";
import { SLOT_MINUTES } from "@/lib/time";

export type Clock = { dateISO: DateISO; minutes: number };

/** Open days from the club's business "today" (after midnight = last night until closing). */
export function changeDays(config: Config, clock: Clock, count = 14): DateISO[] {
  const today = businessNow(config, clock).dateISO;
  return Array.from({ length: count }, (_, i) => addDaysISO(today, i)).filter((d) => dayWindow(config, d, weekdayOf(d)));
}

export interface ChangeStart {
  startMin: number;
  /** Tables free for the whole booking at this start (the booking's own slot counts as free). */
  freeTables: number[];
}

/** Half-hour starts on `dateISO` with at least as many free tables as the booking uses. */
export function changeStarts(args: {
  config: Config;
  bookings: Booking[];
  booking: Booking;
  dateISO: DateISO;
  clock: Clock;
  now?: Date;
}): ChangeStart[] {
  const { config, bookings, booking, dateISO, clock } = args;
  const win = dayWindow(config, dateISO, weekdayOf(dateISO));
  if (!win) return [];
  const length = booking.endMin - booking.startMin;
  const dow = weekdayOf(dateISO);
  const out: ChangeStart[] = [];
  for (let s = win.openMin; s + length <= win.lastEndMin; s += SLOT_MINUTES) {
    if (minutesUntil(dateISO, s, clock) < 0) continue;
    const freeTables = config.tableList
      .map((t) => t.number)
      .filter(
        (table) =>
          unavailabilityReason({
            config, bookings, table, dateISO, dow, startMin: s, endMin: s + length, now: args.now ?? new Date(), ignoreBookingId: booking.id,
          }) === null,
      );
    if (freeTables.length >= booking.tables.length) out.push({ startMin: s, freeTables });
  }
  return out;
}

/**
 * Occupancy engine. `eventOn` is ported verbatim from `smashers-data.js`.
 *
 * `isTableAvailable` unifies the two occupancy checks the design duplicated: the
 * customer grid's per-30-min-slot check and the staff composer's interval-overlap
 * clash detection (`docs/11-observations.md` #4). Both are interval overlaps — a
 * single 30-min slot is just the interval `[slotMin, slotMin + 30)`.
 */

import { blocksSlot } from "@/lib/bookingStatus";
import type { ArenaEvent, Booking, Config, DateISO, Weekday } from "@/types";

/** Do two half-open intervals `[aStart, aEnd)` and `[bStart, bEnd)` overlap? */
function overlaps(
  aStart: number,
  aEnd: number,
  bStart: number,
  bEnd: number,
): boolean {
  return aStart < bEnd && aEnd > bStart;
}

/**
 * Does event `e` occur on the given date? An event occurs when it holds tables
 * AND (`dateISO` matches, OR — when it has no `dateISO` — `dow` is in `days`).
 */
export function eventOn(e: ArenaEvent, dateISO: DateISO, dow: Weekday): boolean {
  if (!e.tables || !e.tables.length) return false;
  if (e.dateISO) return e.dateISO === dateISO;
  if (e.days && e.days.length) return e.days.includes(dow);
  return false;
}

/** Inputs for an availability check over a table + time interval on a date. */
export interface AvailabilityQuery {
  config: Config;
  bookings: Booking[];
  table: number;
  dateISO: DateISO;
  dow: Weekday;
  /** Interval start, day-minutes (inclusive). */
  startMin: number;
  /** Interval end, day-minutes (exclusive). */
  endMin: number;
  /** Booking id to ignore (e.g. the one being edited in the staff composer). */
  ignoreBookingId?: string;
  /** Clock for hold/approval timers (defaults to now). */
  now?: Date;
}

/** Why a table is unavailable, or `null` if it is free. */
export type Unavailability = "event" | "maintenance" | "booking" | null;

/**
 * Reason a table is unavailable over `[startMin, endMin)` on the given date, or
 * `null` if free. A table is blocked when an event holds it, a maintenance block
 * covers it, or a held / awaiting / confirmed booking overlaps it (in that precedence).
 */
export function unavailabilityReason(q: AvailabilityQuery): Unavailability {
  const { config, bookings, table, dateISO, dow, startMin, endMin } = q;

  for (const e of config.events) {
    if (
      eventOn(e, dateISO, dow) &&
      e.tables.includes(table) &&
      overlaps(startMin, endMin, e.startMin, e.endMin)
    ) {
      return "event";
    }
  }

  for (const m of config.maintenance) {
    if (m.table === table && (m.dateISO === dateISO || !m.dateISO)) {
      return "maintenance";
    }
  }

  for (const b of bookings) {
    if (
      b.id !== q.ignoreBookingId &&
      blocksSlot(b, q.now) &&
      b.dateISO === dateISO &&
      b.tables.includes(table) &&
      overlaps(startMin, endMin, b.startMin, b.endMin)
    ) {
      return "booking";
    }
  }

  return null;
}

/** Convenience boolean wrapper around {@link unavailabilityReason}. */
export function isTableAvailable(q: AvailabilityQuery): boolean {
  return unavailabilityReason(q) === null;
}

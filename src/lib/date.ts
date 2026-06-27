/**
 * Calendar-date helpers (`YYYY-MM-DD`). These centralize the **real current
 * date**, replacing the design's hard-coded `2026-06-27` (docs/11-observations.md
 * #1). Dates are computed in local time so "today" matches the user's clock.
 */

import type { DateISO, Weekday } from "@/types";

/** Format a `Date` as a local `YYYY-MM-DD` string. */
export function toISODate(d: Date): DateISO {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

/** Today's date as `YYYY-MM-DD` (local). Pass a clock for deterministic tests. */
export function todayISO(now: Date = new Date()): DateISO {
  return toISODate(now);
}

/** Parse a `YYYY-MM-DD` string into a local `Date` at midnight. */
export function fromISODate(iso: DateISO): Date {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(y, m - 1, d);
}

/** Add `n` days (may be negative) to a `YYYY-MM-DD` string. */
export function addDaysISO(iso: DateISO, n: number): DateISO {
  const d = fromISODate(iso);
  d.setDate(d.getDate() + n);
  return toISODate(d);
}

/** Weekday (0=Sun..6=Sat) for a `YYYY-MM-DD` string. */
export function weekdayOf(iso: DateISO): Weekday {
  return fromISODate(iso).getDay() as Weekday;
}

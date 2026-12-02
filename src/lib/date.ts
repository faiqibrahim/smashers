/**
 * Calendar-date helpers (`YYYY-MM-DD`). These centralize the **real current
 * date**, replacing the design's hard-coded `2026-06-27` (docs/11-observations.md
 * #1). "Today" and "now" are in **arena time (Asia/Karachi)** — not the device's
 * timezone — so the browser and the server always agree on which day it is.
 * Pure calendar arithmetic (`addDaysISO`, `weekdayOf`) is timezone-independent.
 */

import type { DateISO, Weekday } from "@/types";

/** Format a `Date` as a local `YYYY-MM-DD` string. */
export function toISODate(d: Date): DateISO {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

/** The arena's timezone (Lahore: UTC+5, no DST). */
export const ARENA_TZ = "Asia/Karachi";

const arenaFmt = new Intl.DateTimeFormat("en-CA", {
  timeZone: ARENA_TZ,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

/** The arena's wall clock at `now`: its calendar date and minutes past midnight. */
export function arenaClock(now: Date = new Date()): { dateISO: DateISO; minutes: number } {
  const p = Object.fromEntries(arenaFmt.formatToParts(now).map((x) => [x.type, x.value]));
  return { dateISO: `${p.year}-${p.month}-${p.day}`, minutes: Number(p.hour) * 60 + Number(p.minute) };
}

/** Today's date at the arena as `YYYY-MM-DD`. Pass a clock for deterministic tests. */
export function todayISO(now: Date = new Date()): DateISO {
  return arenaClock(now).dateISO;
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

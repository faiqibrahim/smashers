/**
 * Opening hours. Staff manage them as rows (the sheet's **Hours** tab): one row
 * per weekday for the normal hours, plus optional dated rows that override a
 * single date (open late for a tournament, closed for a holiday…).
 *
 * The club runs past midnight, so each "business day" is keyed by the date it
 * **opened** on: Friday 3 PM → 4 AM is Friday's session, and a booking at
 * 1 AM that night is stored on Friday's date with `startMin = 1500`.
 * The last booking must end `closingBuffer` minutes before closing.
 */

import type { Config, DateISO, HoursRule, Weekday } from "@/types";
import { addDaysISO, weekdayOf } from "./date";
import { minLabel, SLOT_MINUTES } from "./time";

/** One day's bookable window, in day-minutes of the date it opened on. */
export interface DayWindow {
  openMin: number;
  closeMin: number;
  /** Latest minute a booking may end (`closeMin - closingBuffer`, snapped to a slot). */
  lastEndMin: number;
}

/** The rule in force for a date: a dated row wins over the weekday row. */
export function hoursRuleFor(cfg: Config, dateISO: DateISO, dow: Weekday): HoursRule | null {
  return (
    cfg.hours.find((h) => h.dateISO === dateISO) ??
    cfg.hours.find((h) => h.dateISO == null && h.day === dow) ??
    null
  );
}

/**
 * The bookable window for a date, or `null` when the club is closed that day
 * (an explicit closed row, no row for the weekday, or no time left to book).
 */
export function dayWindow(cfg: Config, dateISO: DateISO, dow: Weekday): DayWindow | null {
  const rule = hoursRuleFor(cfg, dateISO, dow);
  if (!rule || rule.closed) return null;
  const openMin = Math.ceil(rule.openMin / SLOT_MINUTES) * SLOT_MINUTES;
  const closeMin = rule.closeMin;
  const buffer = Math.max(0, cfg.closingBuffer || 0);
  const lastEndMin = Math.floor((closeMin - buffer) / SLOT_MINUTES) * SLOT_MINUTES;
  if (lastEndMin <= openMin) return null;
  return { openMin, closeMin, lastEndMin };
}

/**
 * Map an arena wall-clock reading to the business day it belongs to. Between
 * midnight and the previous evening's closing time, it's still "yesterday"
 * (minutes + 1440). Otherwise it's today.
 */
export function businessNow(
  cfg: Config,
  clock: { dateISO: DateISO; minutes: number },
): { dateISO: DateISO; minutes: number } {
  const y = addDaysISO(clock.dateISO, -1);
  const yw = dayWindow(cfg, y, weekdayOf(y)) ?? rawWindow(cfg, y);
  if (yw && clock.minutes + 1440 < yw.closeMin) {
    return { dateISO: y, minutes: clock.minutes + 1440 };
  }
  return clock;
}

/** Open/close of a date even if too short to book (used for the open-now pill). */
function rawWindow(cfg: Config, dateISO: DateISO): { openMin: number; closeMin: number } | null {
  const rule = hoursRuleFor(cfg, dateISO, weekdayOf(dateISO));
  if (!rule || rule.closed) return null;
  return { openMin: rule.openMin, closeMin: rule.closeMin };
}

/** Is the club open at this arena wall-clock reading? */
export function isOpenAt(cfg: Config, clock: { dateISO: DateISO; minutes: number }): boolean {
  const b = businessNow(cfg, clock);
  const w = rawWindow(cfg, b.dateISO);
  return !!w && b.minutes >= w.openMin && b.minutes < w.closeMin;
}

const DOW_SHORT = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
/** Week order for display: Monday first. */
const WEEK: Weekday[] = [1, 2, 3, 4, 5, 6, 0];

export interface HoursLine {
  /** "Mon – Thu" / "Sat" */
  days: string;
  /** "3 PM – 1 AM" / "Closed" */
  range: string;
}

/** The weekly hours as display lines, grouping consecutive days with equal hours. */
export function weeklyHours(cfg: Config): HoursLine[] {
  const rangeOf = (d: Weekday) => {
    const r = cfg.hours.find((h) => h.dateISO == null && h.day === d);
    if (!r || r.closed) return "Closed";
    return `${minLabel(r.openMin)} – ${minLabel(r.closeMin)}`;
  };
  const lines: HoursLine[] = [];
  let i = 0;
  while (i < WEEK.length) {
    const range = rangeOf(WEEK[i]);
    let j = i;
    while (j + 1 < WEEK.length && rangeOf(WEEK[j + 1]) === range) j++;
    const days =
      i === j ? DOW_SHORT[WEEK[i]] : `${DOW_SHORT[WEEK[i]]} – ${DOW_SHORT[WEEK[j]]}`;
    lines.push({ days, range });
    i = j + 1;
  }
  return lines;
}

/**
 * Time helpers. Times are **day-minutes from midnight**; the booking grid runs
 * `openFrom`→`openTo` in 30-minute slots. `openTo` may exceed 24 (25 = 1 AM next
 * day), so display labels wrap via `% 24`. Ported from `smashers-data.js`.
 */

/** Minutes per booking slot. */
export const SLOT_MINUTES = 30;

/** `17 -> "5 PM"`. Accepts hours ≥ 24 (wraps via `% 24`). */
export function hourLabel(h24: number): string {
  const ap = h24 % 24 >= 12 ? "PM" : "AM";
  let h = (h24 % 24) % 12;
  if (h === 0) h = 12;
  return h + " " + ap;
}

/** `1020 -> "5 PM"`, `1290 -> "9:30 PM"`. Accepts minutes ≥ 1440 (wraps via `% 24`). */
export function minLabel(min: number): string {
  const h24 = Math.floor(min / 60) % 24;
  const m = min % 60;
  const ap = h24 >= 12 ? "PM" : "AM";
  let h = h24 % 12;
  if (h === 0) h = 12;
  return h + (m ? ":" + (m < 10 ? "0" : "") + m : "") + " " + ap;
}

/** Number of 30-minute slots on the booking grid for the given open hours. */
export function slotCount(openFrom: number, openTo: number): number {
  return (openTo - openFrom) * 2;
}

/** Day-minute at the start of slot `index` (0-based) given `openFrom`. */
export function slotStartMin(openFrom: number, index: number): number {
  return openFrom * 60 + index * SLOT_MINUTES;
}

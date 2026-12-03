/**
 * Time helpers. Times are **day-minutes from midnight**; the booking grid runs
 * from the day's opening time to its last booking end (see `lib/hours`) in
 * 30-minute slots. Times past midnight exceed 1440 (1500 = 1 AM next morning),
 * so display labels wrap via `% 24`. Ported from `smashers-data.js`.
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

/** `1020 -> "5:00 PM"`, `1290 -> "9:30 PM"`. Always shows minutes (grid/summary). */
export function clockLabel(min: number): string {
  const h24 = Math.floor(min / 60) % 24;
  const m = min % 60;
  const ap = h24 >= 12 ? "PM" : "AM";
  let h = h24 % 12;
  if (h === 0) h = 12;
  return h + ":" + String(m).padStart(2, "0") + " " + ap;
}

/** Number of 30-minute slots between two day-minutes (`end` exclusive). */
export function slotCount(startMin: number, endMin: number): number {
  return Math.max(0, Math.floor((endMin - startMin) / SLOT_MINUTES));
}

/** Day-minute at the start of slot `index` (0-based) on a grid opening at `openMin`. */
export function slotStartMin(openMin: number, index: number): number {
  return openMin + index * SLOT_MINUTES;
}

/** Times before 6 AM belong to the previous evening's session (the club closes after midnight). */
export const ROLLOVER_MIN = 6 * 60;

/** Day-minutes → an `<input type="time">` value, `1446 -> "00:06"`. */
export function toTimeInput(min: number): string {
  const h = Math.floor(min / 60) % 24;
  return String(h).padStart(2, "0") + ":" + String(min % 60).padStart(2, "0");
}

/**
 * An `<input type="time">` value (`"18:06"`) → day-minutes, or `null`. Times
 * from midnight to 5:59 AM roll over to the next morning (`"00:30" -> 1470`).
 */
export function fromTimeInput(v: string): number | null {
  const m = /^(\d{1,2}):(\d{2})/.exec(v.trim());
  if (!m) return null;
  const h = Number(m[1]);
  const mm = Number(m[2]);
  if (h > 23 || mm > 59) return null;
  const min = h * 60 + mm;
  return min < ROLLOVER_MIN ? min + 1440 : min;
}

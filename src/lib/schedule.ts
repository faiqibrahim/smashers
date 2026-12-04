/**
 * Live & upcoming schedule for the public site: what is on each table right
 * now, and the next bookings / event holds. Built from the same public data the
 * booking grid uses (other people's bookings arrive redacted — no names or
 * phones), so it shows availability only, never who booked.
 */

import type { Booking, Config, DateISO } from "@/types";
import { closureOn, closureRange, eventOn } from "./occupancy";
import { blocksSlot } from "./bookingStatus";
import { addDaysISO, weekdayOf } from "./date";
import { businessNow, dayWindow } from "./hours";
import { clockLabel } from "./time";
import { isoLabel } from "./events";
import { tablesLabel } from "./grid";

/** `closed` = the club is closed; `blocked` = this table is closed (Maintenance tab). */
export type TableNowState = "playing" | "event" | "free" | "closed" | "blocked";

export interface TableNow {
  table: number;
  name: string;
  size: string;
  state: TableNowState;
  /** "Ali Khan until 7:30 PM" ("Booked until …" if no name) / "Group Training until 7:00 PM" / "Free until 8:00 PM" / "Free" / "Closed now". */
  detail: string;
}

export interface UpcomingItem {
  key: string;
  kind: "booking" | "event" | "closure";
  /** "Today" / "Tomorrow" / "Sat 6 Dec". */
  day: string;
  time: string;
  tables: string;
  /** Session type (bookings) or event title (events). */
  label: string;
  /** Who booked it (bookings; "" if unknown). */
  who?: string;
  /** Hex accent for events. */
  color?: string;
}

export interface LiveBoard {
  open: boolean;
  tables: TableNow[];
  upcoming: UpcomingItem[];
}

interface Slot {
  kind: "booking" | "event" | "closure";
  dateISO: DateISO;
  startMin: number;
  endMin: number;
  tables: number[];
  label: string;
  who?: string;
  color?: string;
  key: string;
}

/** Bookings + event holds occurring on one business date. */
function slotsOn(config: Config, bookings: Booking[], dateISO: DateISO): Slot[] {
  const dow = weekdayOf(dateISO);
  const window = dayWindow(config, dateISO, dow);
  const sessionLabel = (id?: string) =>
    config.pricing.sessions.find((s) => s.id === id)?.label ?? "Booked";
  // Only tables that exist now (old rows may reference since-removed tables).
  const known = new Set(config.tableList.map((t) => t.number));
  const out: Slot[] = bookings
    .filter((b) => blocksSlot(b) && b.dateISO === dateISO)
    .map((b) => ({ ...b, tables: b.tables.filter((t) => known.has(t)) }))
    .filter((b) => b.tables.length > 0)
    // Old rows from before the current hours (e.g. 9 AM test bookings) are noise.
    .filter((b) => !window || b.endMin > window.openMin)
    .map((b) => ({
      kind: "booking" as const,
      dateISO,
      startMin: b.startMin,
      endMin: b.endMin,
      tables: b.tables,
      label: sessionLabel(b.session),
      who: `${b.firstName} ${b.lastName}`.trim(),
      key: b.id,
    }));
  for (const e of config.events) {
    if (!eventOn(e, dateISO, dow)) continue;
    out.push({
      kind: "event",
      dateISO,
      startMin: e.startMin,
      endMin: e.endMin,
      tables: e.tables,
      label: e.title,
      color: e.color,
      key: `${e.id}-${dateISO}`,
    });
  }
  // Manual closures (Maintenance tab): a time range, or the whole opening window.
  for (const m of config.maintenance) {
    const tables = config.tableList.map((t) => t.number).filter((t) => closureOn(m, t, dateISO));
    if (!tables.length) continue;
    const whole = m.startMin == null || m.endMin == null;
    const r = closureRange(m);
    const startMin = whole ? (window?.openMin ?? 0) : r.startMin;
    const endMin = whole ? (window?.closeMin ?? 1440) : r.endMin;
    if (window && (endMin <= window.openMin || startMin >= window.closeMin)) continue;
    out.push({
      kind: "closure",
      dateISO,
      startMin,
      endMin,
      tables,
      label: m.note || "Closed",
      key: `${m.id}-${dateISO}`,
    });
  }
  return out.sort((a, b) => a.startMin - b.startMin);
}

/**
 * Build the board for the arena wall clock `clock`. `days` limits how far ahead
 * "upcoming" looks; `limit` caps the list length.
 */
export function buildLiveBoard(args: {
  config: Config;
  bookings: Booking[];
  clock: { dateISO: DateISO; minutes: number };
  days?: number;
  limit?: number;
}): LiveBoard {
  const { config, bookings, clock, days = 7, limit = 8 } = args;
  const now = businessNow(config, clock);
  const window = dayWindow(config, now.dateISO, weekdayOf(now.dateISO));
  const open = !!window && now.minutes >= window.openMin && now.minutes < window.closeMin;
  const today = slotsOn(config, bookings, now.dateISO);

  const tables: TableNow[] = config.tableList.map((t) => {
    const base = { table: t.number, name: t.name, size: t.size };
    if (!open || !window) return { ...base, state: "closed", detail: "Closed now" };
    // A closure wins over anything else on the table.
    const current =
      today.find((s) => s.kind === "closure" && s.tables.includes(t.number) && s.startMin <= now.minutes && now.minutes < s.endMin) ??
      today.find((s) => s.tables.includes(t.number) && s.startMin <= now.minutes && now.minutes < s.endMin);
    if (current) {
      if (current.kind === "closure") {
        return {
          ...base,
          state: "blocked",
          detail: current.endMin >= window.closeMin ? "Closed today" : `Closed until ${clockLabel(current.endMin)}`,
        };
      }
      return current.kind === "event"
        ? { ...base, state: "event", detail: `${current.label} until ${clockLabel(current.endMin)}` }
        : {
            ...base,
            state: "playing",
            detail: `${current.who || "Booked"} until ${clockLabel(current.endMin)}`,
          };
    }
    const next = today.find((s) => s.tables.includes(t.number) && s.startMin > now.minutes);
    return {
      ...base,
      state: "free",
      detail: next ? `Free until ${clockLabel(next.startMin)}` : "Free",
    };
  });

  const dayLabel = (d: DateISO) =>
    d === now.dateISO ? "Today" : d === addDaysISO(now.dateISO, 1) ? "Tomorrow" : isoLabel(d);
  const upcoming: UpcomingItem[] = [];
  for (let i = 0; i < days && upcoming.length < limit; i++) {
    const d = addDaysISO(now.dateISO, i);
    for (const s of slotsOn(config, bookings, d)) {
      if (i === 0 && s.startMin <= now.minutes) continue; // started already (shown as live)
      upcoming.push({
        key: s.key,
        kind: s.kind,
        day: dayLabel(d),
        time: `${clockLabel(s.startMin)} – ${clockLabel(s.endMin)}`,
        tables: tablesLabel(s.tables, config.tableList),
        label: s.label,
        who: s.who,
        color: s.color,
      });
      if (upcoming.length >= limit) break;
    }
  }

  return { open, tables, upcoming };
}

/**
 * Pure derivation of the live booking grid + summary from config, real bookings,
 * and the current draft (selected day/start/duration/tables). Mirrors the
 * design's `renderVals` booking logic but as a framework-free, unit-tested model
 * — components map this straight to JSX and attach handlers via `cell.slot` /
 * `cell.table`. Availability precedence (event → maintenance → booking) comes
 * from `lib/occupancy` so it stays the single source of truth.
 */

import type { Booking, Config, DateISO, TableInfo, Weekday } from "@/types";
import { eventOn, unavailabilityReason } from "@/lib/occupancy";
import { computeTotal, sessionFor } from "@/lib/pricing";
import { dayWindow } from "@/lib/hours";
import { clockLabel, hourLabel, slotCount, slotStartMin, SLOT_MINUTES } from "@/lib/time";

export type CellState =
  | "open" // free, outside the selected band
  | "in-slot" // free, inside the selected time band (faint highlight)
  | "picked" // free, in band, and this table is selected (solid orange)
  | "booked"
  | "maintenance"
  | "event";

export interface GridCell {
  table: number;
  slot: number;
  state: CellState;
  /** Event color when `state === "event"`. */
  color?: string;
  title: string;
  /** Open cells are clickable to set the start slot + pick the table. */
  selectable: boolean;
}

export interface GridRow {
  slot: number;
  axisLabel: string;
  onHour: boolean;
  cells: GridCell[];
}

export interface TableHead {
  table: number;
  label: string;
  /** Court size, e.g. "15 ft × 28 ft" (may be blank). */
  size: string;
  available: boolean;
  selected: boolean;
}

export interface EventToday {
  name: string;
  color: string;
  range: string;
  tablesLabel: string;
}

export interface BookingView {
  /** The club is closed on this date (no bookable window). */
  closed: boolean;
  /** Day-minute the grid starts at (slot 0). */
  openMin: number;
  count: number;
  /** The draft's start slot / duration, clamped to this day's grid. */
  startSlot: number;
  durSlots: number;
  tableHeads: TableHead[];
  rows: GridRow[];
  eventsToday: EventToday[];
  noEvents: boolean;
  freeNote: string;
  activeTables: number[];
  startMin: number;
  endMin: number;
  durLabel: string;
  rangeLabel: string;
  tableLabel: string;
  total: number;
  /** Hourly rate of the chosen session type. */
  startRate: number;
  /** The chosen session type's label, e.g. "Doubles". */
  rateLabel: string;
  /** The chosen session type's id. */
  sessionId: string;
  valid: boolean;
  anyFree: boolean;
  warnMsg: string;
}

export interface BookingDraft {
  startSlot: number;
  durSlots: number;
  selectedTables: number[];
  /** Session type id (Singles / Doubles / Mix). */
  sessionId: string;
}

interface BuildArgs extends BookingDraft {
  config: Config;
  bookings: Booking[];
  dateISO: DateISO;
  dow: Weekday;
}

/** Zero-padded table label: `1 -> "01"`. */
export function tableTag(n: number): string {
  return (n < 10 ? "0" : "") + n;
}

/** A table's display name ("DC203"), falling back to "Table 0X". */
export function tableName(list: TableInfo[], n: number): string {
  return list.find((t) => t.number === n)?.name || "Table " + tableTag(n);
}

/** "Both tables" / "All N tables" / "DC203" / "DC203 + Apollo Onyx 2". */
export function tablesLabel(arr: number[], list: TableInfo[]): string {
  if (list.length > 1 && arr.length >= list.length) {
    return list.length === 2 ? "Both tables" : "All " + list.length + " tables";
  }
  return [...arr]
    .sort((a, b) => a - b)
    .map((n) => tableName(list, n))
    .join(" + ");
}

/** Human duration from a slot count: `3 -> "1 hr 30 min"`. */
export function durationLabel(durSlots: number): string {
  const totalMin = durSlots * SLOT_MINUTES;
  const h = Math.floor(totalMin / 60);
  const m = totalMin % 60;
  const label =
    (h ? h + " hr" : "") + (h && m ? " " : "") + (m ? m + " min" : "");
  return label || "0 min";
}

/** Summary label for the selected tables. */
function selectedTablesLabel(active: number[], list: TableInfo[]): string {
  if (active.length === 0) return "Select tables";
  return active.map((n) => tableName(list, n)).join(" + ");
}

export function buildBookingView(args: BuildArgs): BookingView {
  const { config, bookings, dateISO, dow, selectedTables, sessionId } = args;
  const tablesN = config.tables;
  const list = config.tableList;
  const window = dayWindow(config, dateISO, dow);
  const openMin = window?.openMin ?? 0;
  const count = window ? slotCount(window.openMin, window.lastEndMin) : 0;
  // Clamp the draft to this day's grid (days can have different hours).
  const durSlots = Math.max(1, Math.min(args.durSlots, Math.max(count, 1)));
  const startSlot = Math.max(0, Math.min(args.startSlot, count - durSlots));

  // Events scheduled on this day, with their held tables + time range.
  const dayEvents = config.events.filter((e) => eventOn(e, dateISO, dow));
  const eventsToday: EventToday[] = dayEvents.map((e) => ({
    name: e.title,
    color: e.color,
    range: clockLabel(e.startMin) + " – " + clockLabel(e.endMin),
    tablesLabel: tablesLabel(e.tables, list),
  }));
  const noEvents = dayEvents.length === 0;
  const freeNote = noEvents
    ? "All tables open"
    : dayEvents.length + (dayEvents.length === 1 ? " event" : " events");

  const reasonAt = (table: number, from: number, to: number) =>
    unavailabilityReason({ config, bookings, table, dateISO, dow, startMin: from, endMin: to });

  // The event object holding a table at a given minute (for cell color/title).
  const eventAt = (table: number, min: number) =>
    dayEvents.find(
      (e) => e.tables.includes(table) && min >= e.startMin && min < e.endMin,
    ) ?? null;

  // A table is bookable if the whole requested span fits the grid and is free.
  const bandStart = slotStartMin(openMin, startSlot);
  const bandEnd = bandStart + durSlots * SLOT_MINUTES;
  const freeSpan = (table: number) =>
    count > 0 && startSlot + durSlots <= count && reasonAt(table, bandStart, bandEnd) === null;

  const tableHeads: TableHead[] = Array.from({ length: tablesN }, (_, k) => {
    const table = k + 1;
    const available = freeSpan(table);
    return {
      table,
      label: tableName(list, table),
      size: list.find((t) => t.number === table)?.size ?? "",
      available,
      selected: selectedTables.includes(table) && available,
    };
  });

  const bandEndSlot = startSlot + durSlots;
  const rows: GridRow[] = Array.from({ length: count }, (_, r) => {
    const min = slotStartMin(openMin, r);
    const onHour = min % 60 === 0;
    const inBand = r >= startSlot && r < bandEndSlot;
    const cells: GridCell[] = Array.from({ length: tablesN }, (_, c) => {
      const table = c + 1;
      const reason = reasonAt(table, min, min + SLOT_MINUTES);
      if (reason === "event") {
        const ev = eventAt(table, min);
        return {
          table,
          slot: r,
          state: "event",
          color: ev?.color,
          title: ev
            ? ev.title + " · " + clockLabel(ev.startMin) + "–" + clockLabel(ev.endMin)
            : "Event",
          selectable: false,
        };
      }
      if (reason === "maintenance") {
        return { table, slot: r, state: "maintenance", title: "Blocked — maintenance", selectable: false };
      }
      if (reason === "booking") {
        return { table, slot: r, state: "booked", title: "Booked", selectable: false };
      }
      // Free cell.
      const picked = inBand && selectedTables.includes(table) && freeSpan(table);
      const state: CellState = picked ? "picked" : inBand ? "in-slot" : "open";
      return {
        table,
        slot: r,
        state,
        title: "Open · " + clockLabel(min) + " · " + tableName(list, table),
        selectable: true,
      };
    });
    return { slot: r, axisLabel: onHour ? hourLabel(Math.floor(min / 60)) : ":30", onHour, cells };
  });

  const activeTables = selectedTables.filter(freeSpan).sort((a, b) => a - b);
  const startMin = bandStart;
  const endMin = bandEnd;
  const durLabel = durationLabel(durSlots);
  const rangeLabel = clockLabel(startMin) + " – " + clockLabel(endMin);
  const session = sessionFor(config, sessionId);
  const total = computeTotal(config, session?.id, activeTables, durSlots);
  const startRate = session?.price ?? 0;
  const rateLabel = session?.label ?? "Standard rate";

  const valid = activeTables.length > 0;
  const anyFree = tableHeads.some((t) => t.available);
  const warnMsg = !window
    ? "The club is closed on this day. Please pick another day."
    : valid
    ? ""
    : anyFree
      ? "Tap the highlighted tables to add them to your booking."
      : "No tables are free for the full " +
        durLabel +
        " from " +
        clockLabel(startMin) +
        ". Try a shorter session or another time.";

  return {
    closed: !window,
    openMin,
    count,
    startSlot,
    durSlots,
    tableHeads,
    rows,
    eventsToday,
    noEvents,
    freeNote,
    activeTables,
    startMin,
    endMin,
    durLabel,
    rangeLabel,
    tableLabel: selectedTablesLabel(activeTables, list),
    total,
    startRate,
    rateLabel,
    sessionId: session?.id ?? "",
    valid,
    anyFree,
    warnMsg,
  };
}

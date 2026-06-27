/**
 * Pure derivation of the live booking grid + summary from config, real bookings,
 * and the current draft (selected day/start/duration/tables). Mirrors the
 * design's `renderVals` booking logic but as a framework-free, unit-tested model
 * — components map this straight to JSX and attach handlers via `cell.slot` /
 * `cell.table`. Availability precedence (event → maintenance → booking) comes
 * from `lib/occupancy` so it stays the single source of truth.
 */

import type { Booking, Config, DateISO, Weekday } from "@/types";
import { eventOn, unavailabilityReason } from "@/lib/occupancy";
import { computeTotal, rateAt } from "@/lib/pricing";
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
  count: number;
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
  startRate: number;
  rateLabel: string;
  valid: boolean;
  anyFree: boolean;
  warnMsg: string;
}

export interface BookingDraft {
  startSlot: number;
  durSlots: number;
  selectedTables: number[];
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

/** Design's `tablesLabel`: "All N tables" / "Table 0X" / "Tables 0X–0Y" / list. */
export function tablesLabel(arr: number[], tablesN: number): string {
  if (arr.length >= tablesN) return "All " + tablesN + " tables";
  const s = [...arr].sort((a, b) => a - b);
  if (s.length === 1) return "Table " + tableTag(s[0]);
  const contiguous = s.every((v, i) => i === 0 || v === s[i - 1] + 1);
  if (contiguous) return "Tables " + tableTag(s[0]) + "–" + tableTag(s[s.length - 1]);
  return "Tables " + s.map(tableTag).join(", ");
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
function selectedTablesLabel(active: number[]): string {
  if (active.length === 0) return "Select tables";
  if (active.length === 1) return "Table " + tableTag(active[0]);
  return active.length + " tables · " + active.map(tableTag).join(", ");
}

export function buildBookingView(args: BuildArgs): BookingView {
  const { config, bookings, dateISO, dow, startSlot, durSlots, selectedTables } = args;
  const tablesN = config.tables;
  const count = slotCount(config.openFrom, config.openTo);

  // Events scheduled on this day, with their held tables + time range.
  const dayEvents = config.events.filter((e) => eventOn(e, dateISO, dow));
  const eventsToday: EventToday[] = dayEvents.map((e) => ({
    name: e.title,
    color: e.color,
    range: clockLabel(e.startMin) + " – " + clockLabel(e.endMin),
    tablesLabel: tablesLabel(e.tables, tablesN),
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
  const bandStart = slotStartMin(config.openFrom, startSlot);
  const bandEnd = bandStart + durSlots * SLOT_MINUTES;
  const freeSpan = (table: number) =>
    startSlot + durSlots <= count && reasonAt(table, bandStart, bandEnd) === null;

  const tableHeads: TableHead[] = Array.from({ length: tablesN }, (_, k) => {
    const table = k + 1;
    const available = freeSpan(table);
    return {
      table,
      label: tableTag(table),
      available,
      selected: selectedTables.includes(table) && available,
    };
  });

  const bandEndSlot = startSlot + durSlots;
  const rows: GridRow[] = Array.from({ length: count }, (_, r) => {
    const min = slotStartMin(config.openFrom, r);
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
        title: "Open · " + clockLabel(min) + " · Table " + tableTag(table),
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
  const total = computeTotal(config, activeTables, startMin, durSlots, dow);
  const startRate = rateAt(config, activeTables[0] ?? 1, startMin, dow);

  // Label of the price rule in force at the start (or "Standard rate").
  const startRule = config.pricing.rules.find(
    (rule) =>
      startMin >= rule.from &&
      startMin < rule.to &&
      (rule.tables.length === 0 || rule.tables.includes(activeTables[0] ?? 1)) &&
      (rule.days.length === 0 || rule.days.includes(dow)),
  );
  const rateLabel = startRule ? startRule.label : "Standard rate";

  const valid = activeTables.length > 0;
  const anyFree = tableHeads.some((t) => t.available);
  const warnMsg = valid
    ? ""
    : anyFree
      ? "Tap the highlighted tables to add them to your booking."
      : "No tables are free for the full " +
        durLabel +
        " from " +
        clockLabel(startMin) +
        ". Try a shorter session or another time.";

  return {
    count,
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
    tableLabel: selectedTablesLabel(activeTables),
    total,
    startRate,
    rateLabel,
    valid,
    anyFree,
    warnMsg,
  };
}

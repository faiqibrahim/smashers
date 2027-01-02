/**
 * Pure derivation of the live booking grid + summary from config, real bookings,
 * and the current draft (selected day/start/duration/tables). Mirrors the
 * design's `renderVals` booking logic but as a framework-free, unit-tested model
 * — components map this straight to JSX and attach handlers via `cell.slot` /
 * `cell.table`. Availability precedence (event → maintenance → booking) comes
 * from `lib/occupancy` so it stays the single source of truth.
 */

import type { Booking, Config, DateISO, TableInfo, Weekday } from "@/types";
import { closureAt, closureOn, eventOn, unavailabilityReason } from "@/lib/occupancy";
import { closureRange } from "@/lib/occupancy";
import { blocksSlot } from "@/lib/bookingStatus";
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

/**
 * A coloured bar drawn over a table's column for the full span of a booking,
 * an event or a closure (exact minutes, e.g. 6:06–7:36 PM).
 */
export interface GridBar {
  key: string;
  table: number;
  kind: "booking" | "mine" | "event" | "closed";
  /** Minutes from the grid's start (slot 0) to the bar's start. */
  offsetMin: number;
  /** Bar length, minutes. */
  lengthMin: number;
  /** First line: the customer's name (staff / own booking), "Booked", the event, or "Closed". */
  label: string;
  /** Second line: time range (and session type). */
  detail: string;
  /** Hover text (staff also see the phone). */
  title: string;
  /** Event color. */
  color?: string;
  /**
   * Booking status shown on the bar: `held` = "On hold" with a countdown to
   * `holdExpiresAt` (the slot frees up if no payment arrives), `awaiting` =
   * payment sent, pending approval. Absent = confirmed ("Booked").
   */
  pending?: "held" | "awaiting";
  holdExpiresAt?: string;
}

/** Who is looking at the grid: names show only to staff and to a booking's own customer. */
export interface GridViewer {
  phone: string | null;
  staff: boolean;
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
  /** Latest minute a booking may end on this day. */
  lastEndMin: number;
  count: number;
  /** The grid row holding the start minute, and the draft's duration (30-min slots), clamped to this day. */
  startSlot: number;
  durSlots: number;
  /** Minutes after opening the booking starts (any minute — not only on a slot). */
  startOffset: number;
  tableHeads: TableHead[];
  rows: GridRow[];
  /** Bookings / events / closures as bars over the grid. */
  bars: GridBar[];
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
  /** Start, in minutes after the day's opening time (any minute). */
  startOffset: number;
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
  /** Default: a logged-out visitor (no names). */
  viewer?: GridViewer;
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

/**
 * Fit a draft into a day `span` minutes long (opening → last booking end):
 * duration ≥ 1 slot and ≤ what fits, start ≥ 0 and early enough to finish.
 */
export function clampDraft(
  startOffset: number,
  durSlots: number,
  span: number,
): { startOffset: number; durSlots: number } {
  const maxSlots = Math.max(1, Math.floor(span / SLOT_MINUTES));
  const dur = Math.max(1, Math.min(Math.round(durSlots) || 1, maxSlots));
  const start = Math.max(0, Math.min(Math.round(startOffset) || 0, span - dur * SLOT_MINUTES));
  return { startOffset: Math.max(0, start), durSlots: dur };
}

export function buildBookingView(args: BuildArgs): BookingView {
  const { config, bookings, dateISO, dow, selectedTables, sessionId } = args;
  const tablesN = config.tables;
  const list = config.tableList;
  const window = dayWindow(config, dateISO, dow);
  const openMin = window?.openMin ?? 0;
  const lastEndMin = window?.lastEndMin ?? 0;
  const count = window ? slotCount(window.openMin, window.lastEndMin) : 0;
  // Clamp the draft to this day's window (days can have different hours).
  const clamped = clampDraft(args.startOffset, args.durSlots, lastEndMin - openMin);
  const { startOffset, durSlots } = clamped;
  const startSlot = Math.floor(startOffset / SLOT_MINUTES);

  // Events scheduled on this day, with their held tables + time range.
  const dayEvents = config.events.filter((e) => eventOn(e, dateISO, dow));
  const eventsToday: EventToday[] = dayEvents.map((e) => ({
    name: e.title,
    color: e.color,
    range: clockLabel(e.startMin) + " – " + clockLabel(e.endMin),
    tablesLabel: tablesLabel(e.tables, list),
  }));
  // Manual closures (Maintenance tab) on this day, listed alongside events.
  const dayClosures = config.maintenance.filter((m) =>
    list.some((t) => closureOn(m, t.number, dateISO)),
  );
  for (const m of dayClosures) {
    const tables = list.map((t) => t.number).filter((t) => closureOn(m, t, dateISO));
    eventsToday.push({
      name: "Closed" + (m.note ? " · " + m.note : ""),
      color: "#8a8a93",
      range:
        m.startMin != null && m.endMin != null
          ? clockLabel(m.startMin) + " – " + clockLabel(m.endMin)
          : "All day",
      tablesLabel: tablesLabel(tables, list),
    });
  }
  const noEvents = eventsToday.length === 0;
  const freeNote = noEvents
    ? "All tables open"
    : [
        dayEvents.length ? dayEvents.length + (dayEvents.length === 1 ? " event" : " events") : "",
        dayClosures.length ? dayClosures.length + (dayClosures.length === 1 ? " closure" : " closures") : "",
      ]
        .filter(Boolean)
        .join(" · ");

  const reasonAt = (table: number, from: number, to: number) =>
    unavailabilityReason({ config, bookings, table, dateISO, dow, startMin: from, endMin: to });

  // The event object holding a table at a given minute (for cell color/title).
  const eventAt = (table: number, min: number) =>
    dayEvents.find(
      (e) => e.tables.includes(table) && min >= e.startMin && min < e.endMin,
    ) ?? null;

  // A table is bookable if the whole requested span fits the day and is free.
  const bandStart = openMin + startOffset;
  const bandEnd = bandStart + durSlots * SLOT_MINUTES;
  const freeSpan = (table: number) =>
    count > 0 && bandEnd <= lastEndMin && reasonAt(table, bandStart, bandEnd) === null;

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

  const rows: GridRow[] = Array.from({ length: count }, (_, r) => {
    const min = slotStartMin(openMin, r);
    const onHour = min % 60 === 0;
    // Rows the booking touches (a 6:06 start shades the 6:00 row).
    const inBand = min < bandEnd && min + SLOT_MINUTES > bandStart;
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
        const m = closureAt(config, table, dateISO, min, min + SLOT_MINUTES);
        const range =
          m && m.startMin != null && m.endMin != null
            ? clockLabel(m.startMin) + "–" + clockLabel(m.endMin)
            : "all day";
        return {
          table,
          slot: r,
          state: "maintenance",
          title: "Closed · " + range + (m?.note ? " · " + m.note : ""),
          selectable: false,
        };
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

  const bars = buildBars({
    config,
    bookings,
    dateISO,
    dayEvents,
    dayClosures,
    openMin,
    gridEnd: openMin + count * SLOT_MINUTES,
    viewer: args.viewer ?? { phone: null, staff: false },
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
    lastEndMin,
    count,
    startSlot,
    durSlots,
    startOffset,
    tableHeads,
    rows,
    bars,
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

/** "6:06 – 7:36 PM" style range for a bar. */
function barRange(start: number, end: number): string {
  return clockLabel(start) + "–" + clockLabel(end);
}

function buildBars(a: {
  config: Config;
  bookings: Booking[];
  dateISO: DateISO;
  dayEvents: Config["events"];
  dayClosures: Config["maintenance"];
  openMin: number;
  gridEnd: number;
  viewer: GridViewer;
}): GridBar[] {
  const { config, viewer, openMin, gridEnd } = a;
  const bars: GridBar[] = [];
  const tables = config.tableList.map((t) => t.number);
  const push = (bar: Omit<GridBar, "offsetMin" | "lengthMin">, start: number, end: number) => {
    const s = Math.max(start, openMin);
    const e = Math.min(end, gridEnd);
    if (e <= s) return;
    bars.push({ ...bar, offsetMin: s - openMin, lengthMin: e - s });
  };

  for (const m of a.dayClosures) {
    const r = closureRange(m);
    const whole = m.startMin == null || m.endMin == null;
    for (const t of tables) {
      if (!closureOn(m, t, a.dateISO)) continue;
      push(
        {
          key: `c-${m.id}-${t}`,
          table: t,
          kind: "closed",
          label: "Closed",
          detail: (whole ? "All day" : barRange(r.startMin, r.endMin)) + (m.note ? " · " + m.note : ""),
          title: "Closed · " + (whole ? "all day" : barRange(r.startMin, r.endMin)) + (m.note ? " · " + m.note : ""),
        },
        r.startMin,
        r.endMin,
      );
    }
  }

  for (const e of a.dayEvents) {
    for (const t of e.tables) {
      push(
        {
          key: `e-${e.id}-${t}`,
          table: t,
          kind: "event",
          label: e.title,
          detail: barRange(e.startMin, e.endMin),
          title: e.title + " · " + barRange(e.startMin, e.endMin),
          color: e.color,
        },
        e.startMin,
        e.endMin,
      );
    }
  }

  for (const b of a.bookings) {
    if (b.dateISO !== a.dateISO || !blocksSlot(b)) continue;
    const mine = !!viewer.phone && b.phone === viewer.phone;
    const name = `${b.firstName} ${b.lastName}`.trim();
    // Everyone sees who booked the slot (client request); the customer sees "You".
    const showName = !!name;
    const session = b.session ? sessionFor(config, b.session)?.label : "";
    const range = barRange(b.startMin, b.endMin);
    // Own bookings just say "You" (fits narrow phone columns); the name is in the tooltip.
    // A slot someone is still paying for says "On hold" (with a countdown) so
    // others know it may free up; "Pending" once the payment awaits approval.
    const pending = b.status === "held" || b.status === "awaiting" ? b.status : undefined;
    const label = mine ? "You" : pending === "held" ? "On hold" : pending === "awaiting" ? "Pending" : showName ? name : "Booked";
    for (const t of b.tables) {
      push(
        {
          key: `b-${b.id}-${t}`,
          table: t,
          kind: mine ? "mine" : "booking",
          label,
          ...(pending ? { pending } : {}),
          ...(pending === "held" && b.holdExpiresAt ? { holdExpiresAt: b.holdExpiresAt } : {}),
          detail: range + (session && (viewer.staff || mine) ? " · " + session : ""),
          title:
            (mine && name ? "You · " + name : label) +
            (pending === "held" ? " (unpaid — frees up if not paid in time)" : pending === "awaiting" ? " (payment pending approval)" : "") +
            " · " + range +
            (session && (viewer.staff || mine) ? " · " + session : "") +
            (viewer.staff && b.phone ? " · " + b.phone : ""),
        },
        b.startMin,
        b.endMin,
      );
    }
  }
  return bars;
}

/**
 * Pure view-models for the events catalog and the account modal. Mirrors the
 * design's `eventsView` / `myUpcoming` / `myPast` / `myRegs` derivations
 * (Smashers.dc.html `renderVals`) but, per docs/11-observations.md, **links
 * registrations by `event.id` not title** — `Registration.eventName` holds the
 * event id in the port, and we resolve the display title from `config.events`.
 *
 * Kept free of React/data-access so it can be unit-tested in isolation; the
 * components below just render these shapes.
 */

import type { ArenaEvent, Booking, Registration, Session, SessionType, TableInfo } from "@/types";
import { addDaysISO, fromISODate, weekdayOf } from "./date";
import { eventOccursOn } from "./occupancy";
import { money } from "./format";
import { clockLabel } from "./time";
import { tableName } from "./grid";

const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const DOW = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

/** "Tue 30 Jun" — a compact date label for account rows / registrations. */
export function isoLabel(iso: string): string {
  const d = fromISODate(iso);
  return `${DOW[d.getDay()]} ${d.getDate()} ${MON[d.getMonth()]}`;
}

/** "DC203" / "DC203 + Apollo Onyx 2" — booking title from its table numbers. */
export function bookingTitle(tables: number[], list: TableInfo[] = []): string {
  return [...tables]
    .sort((a, b) => a - b)
    .map((n) => tableName(list, n))
    .join(" + ");
}

const MON_UP = MON.map((m) => m.toUpperCase());
const DOW_UP = DOW.map((d) => d.toUpperCase());

/**
 * The card's date badge. Explicit `day`/`month` win; a dated event shows its
 * date; a weekly event shows its weekdays ("SAT" / "& SUN").
 */
export function eventBadge(e: ArenaEvent): { day: string; month: string } {
  if (e.day || e.month) return { day: e.day, month: e.month };
  if (e.dateISO) {
    const d = fromISODate(e.dateISO);
    return { day: String(d.getDate()).padStart(2, "0"), month: MON_UP[d.getMonth()] };
  }
  const days = [...(e.days ?? [])].sort((a, b) => ((a + 6) % 7) - ((b + 6) % 7)); // Mon-first
  if (!days.length) return { day: "", month: "" };
  if (days.length === 7) return { day: "DAILY", month: "" };
  return {
    day: DOW_UP[days[0]],
    month: days.length > 1 ? "& " + days.slice(1).map((d) => DOW_UP[d]).join(" & ") : "WEEKLY",
  };
}

// ── Registration by day ──

/** How far ahead customers can register, and how many event days are offered. */
export const REG_LOOKAHEAD_DAYS = 14;
export const REG_MAX_DATES = 4;
/** A dated one-off can be registered for this far ahead. */
export const REG_ONE_OFF_DAYS = 60;

/**
 * The event's upcoming days customers can register for: from `today` (inclusive)
 * over the next {@link REG_LOOKAHEAD_DAYS} days, at most {@link REG_MAX_DATES}.
 * A dated one-off yields just its date (if not past and within
 * {@link REG_ONE_OFF_DAYS}).
 */
export function eventOccurrences(
  e: ArenaEvent,
  today: string,
  lookahead = REG_LOOKAHEAD_DAYS,
  max = REG_MAX_DATES,
): string[] {
  if (e.dateISO) {
    return e.dateISO >= today && e.dateISO <= addDaysISO(today, REG_ONE_OFF_DAYS) ? [e.dateISO] : [];
  }
  const out: string[] = [];
  for (let i = 0; i < lookahead && out.length < max; i++) {
    const d = addDaysISO(today, i);
    if (eventOccursOn(e, d, weekdayOf(d))) out.push(d);
  }
  return out;
}

/** Rs due for registering for `days` event days (fee per participant per day). */
export function registrationTotal(e: ArenaEvent, days: number): number {
  return Math.max(0, e.fee || 0) * Math.max(0, days);
}

/** The card's price label: the sheet's `price` text, else derived from `fee`. */
export function eventPriceLabel(e: ArenaEvent): string {
  if (e.price) return e.price;
  return e.fee > 0 ? `${money(e.fee)} / day` : "";
}

/** Live (not cancelled) registrations for an event. */
function liveRegs(registrations: Registration[], eventId: string): Registration[] {
  return registrations.filter((r) => r.eventName === eventId && r.status !== "cancelled");
}

/** Does a registration cover `date`? Older undated registrations count for every day. */
export function regCovers(r: Registration, date: string): boolean {
  return !r.dates || r.dates.length === 0 || r.dates.includes(date);
}

/** Dates this phone is already registered for (undated legacy registrations cover all). */
export function registeredDates(
  registrations: Registration[],
  eventId: string,
  phone: string,
  dates: string[],
): string[] {
  const mine = liveRegs(registrations, eventId).filter((r) => r.phone === phone);
  return dates.filter((d) => mine.some((r) => regCovers(r, d)));
}

/** Places left on `date` (`Infinity` when the event has no cap). */
export function spotsLeft(e: ArenaEvent, registrations: Registration[], date: string): number {
  if (!e.capacity) return Infinity;
  const taken = liveRegs(registrations, e.id).filter((r) => regCovers(r, date)).length;
  return Math.max(0, e.capacity - taken);
}

export interface RegDayOption {
  dateISO: string;
  /** "Sat 6 Dec" */
  label: string;
  /** Already registered for this day. */
  registered: boolean;
  /** Full (capacity reached). */
  full: boolean;
  /** "3 spots left" / "Full" / "" */
  note: string;
}

/** The checkbox list for the register modal. */
export function regDayOptions(args: {
  event: ArenaEvent;
  registrations: Registration[];
  phone: string | null;
  today: string;
}): RegDayOption[] {
  const { event, registrations, phone, today } = args;
  const dates = eventOccurrences(event, today);
  const mine = phone ? registeredDates(registrations, event.id, phone, dates) : [];
  return dates.map((d) => {
    const left = spotsLeft(event, registrations, d);
    const registered = mine.includes(d);
    const full = !registered && left <= 0;
    return {
      dateISO: d,
      label: isoLabel(d),
      registered,
      full,
      note: registered ? "Registered" : full ? "Full" : Number.isFinite(left) ? `${left} left` : "",
    };
  });
}

// ── Events catalog ──

export type RegState = "register" | "registered" | "soldout" | "teams";

export interface EventCardVM {
  id: string;
  day: string;
  month: string;
  title: string;
  desc: string;
  time: string;
  price: string;
  /** Accent colour for the banner gradient + invite tag. */
  color: string;
  /** "OPEN TO ALL" | "INVITE ONLY". */
  tag: string;
  /** true → tag rendered in acid green (public); false → orange (invite). */
  tagPublic: boolean;
  /** Capacity / status caption under the button. */
  regNote: string;
  btnLabel: string;
  state: RegState;
  /** Whether the register button is actionable (drives cursor + handler). */
  canRegister: boolean;
}

/**
 * Build the catalog cards. Capacity is counted from confirmed registrations
 * keyed by event id; a logged-in user who already holds a confirmed
 * registration shows "Registered ✓".
 */
export function buildEventsView(args: {
  events: ArenaEvent[];
  registrations: Registration[];
  session: Session | null;
  /** Arena today; when known, capacity + "registered" are judged per event day. */
  today?: string | null;
}): EventCardVM[] {
  const { events, registrations, session, today } = args;
  const phone = session?.phone ?? null;

  const counts = new Map<string, number>();
  for (const r of registrations) {
    if (r.status === "cancelled") continue;
    counts.set(r.eventName, (counts.get(r.eventName) ?? 0) + 1);
  }

  return events.map((e) => {
    const pub = e.public !== false;
    const cap = e.capacity || 0;
    let registered: boolean;
    let full: boolean;
    let joined = counts.get(e.id) ?? 0;
    const days = today ? eventOccurrences(e, today) : [];
    if (today && days.length) {
      // Per day: "registered" once every offered day is booked; "full" when no day has room.
      const opts = regDayOptions({ event: e, registrations, phone, today });
      registered = opts.every((o) => o.registered);
      full = !registered && opts.every((o) => o.registered || o.full);
      joined = cap > 0 ? cap - Math.max(...days.map((d) => spotsLeft(e, registrations, d))) : joined;
    } else {
      registered =
        !!phone &&
        registrations.some(
          (r) => r.phone === phone && r.eventName === e.id && r.status !== "cancelled",
        );
      full = cap > 0 && joined >= cap && !registered;
    }

    const state: RegState = !pub
      ? "teams"
      : registered
        ? "registered"
        : full
          ? "soldout"
          : "register";

    const badge = eventBadge(e);
    return {
      id: e.id,
      day: badge.day,
      month: badge.month,
      title: e.title,
      desc: e.desc,
      time: e.time,
      price: eventPriceLabel(e),
      color: e.color,
      tag: pub ? "OPEN TO ALL" : "INVITE ONLY",
      tagPublic: pub,
      regNote: !pub
        ? "Invite / teams only"
        : cap > 0
          ? full
            ? "Sold out"
            : `${cap - joined} of ${cap} spots left`
          : "Open registration",
      btnLabel: !pub ? "Teams only" : registered ? "Registered ✓" : full ? "Sold out" : "Register",
      state,
      canRegister: state === "register",
    };
  });
}

// ── Account modal ──

export interface AccountBookingRow {
  id: string;
  title: string;
  date: string;
  time: string;
  meta: string;
  total: string;
  statusLabel: string;
  /** true = confirmed (acid), false = cancelled (red). */
  ok: boolean;
  cancelled: boolean;
  /** Confirmed and not in the past → user may cancel. */
  canCancel: boolean;
}

export interface AccountRegRow {
  id: string;
  name: string;
  /** "Sat 6 Dec · Sun 7 Dec" (blank for older undated registrations). */
  dates: string;
  /** "Rs 5,000" (blank when unknown). */
  total: string;
}

export interface AccountView {
  upcoming: AccountBookingRow[];
  past: AccountBookingRow[];
  regs: AccountRegRow[];
}

function bookingRow(
  b: Booking,
  today: string,
  tableList: TableInfo[],
  sessions: SessionType[],
): AccountBookingRow {
  const cancelled = b.status === "cancelled";
  const session = sessions.find((s) => s.id === b.session)?.label;
  const extra = session
    ? session
    : b.players
      ? `${b.players} ${b.players === 1 ? "player" : "players"}`
      : "";
  return {
    id: b.id,
    title: bookingTitle(b.tables, tableList),
    date: isoLabel(b.dateISO),
    time: `${clockLabel(b.startMin)} – ${clockLabel(b.endMin)}`,
    meta: extra ? `${b.durLabel} · ${extra}` : b.durLabel,
    total: money(b.total),
    statusLabel: cancelled ? `Cancelled${b.cancelledBy === "admin" ? " by staff" : ""}` : "Confirmed",
    ok: !cancelled,
    cancelled,
    canCancel: !cancelled && b.dateISO >= today,
  };
}

/**
 * Split the logged-in user's bookings into upcoming (>= today, ascending) and
 * past (< today, descending), plus their confirmed event registrations with the
 * event title resolved from config by id.
 */
export function buildAccountView(args: {
  bookings: Booking[];
  registrations: Registration[];
  events: ArenaEvent[];
  session: Session | null;
  today: string;
  tableList?: TableInfo[];
  sessions?: SessionType[];
}): AccountView {
  const { bookings, registrations, events, session, today } = args;
  const tableList = args.tableList ?? [];
  const sessions = args.sessions ?? [];
  if (!session) return { upcoming: [], past: [], regs: [] };

  const mine = bookings.filter((b) => b.phone === session.phone);
  const upcoming = mine
    .filter((b) => b.dateISO >= today)
    .sort((a, b) => a.dateISO.localeCompare(b.dateISO))
    .map((b) => bookingRow(b, today, tableList, sessions));
  const past = mine
    .filter((b) => b.dateISO < today)
    .sort((a, b) => b.dateISO.localeCompare(a.dateISO))
    .map((b) => bookingRow(b, today, tableList, sessions));

  const titleOf = (id: string) => events.find((e) => e.id === id)?.title ?? id;
  const regs = registrations
    .filter((r) => r.phone === session.phone && r.status !== "cancelled")
    .map((r) => ({
      id: r.id,
      name: titleOf(r.eventName),
      dates: (r.dates ?? []).map(isoLabel).join(" · "),
      total: r.total != null && r.dates?.length ? money(r.total) : "",
    }));

  return { upcoming, past, regs };
}

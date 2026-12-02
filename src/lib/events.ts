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
import { fromISODate } from "./date";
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
}): EventCardVM[] {
  const { events, registrations, session } = args;
  const phone = session?.phone ?? null;

  const counts = new Map<string, number>();
  for (const r of registrations) {
    if (r.status === "cancelled") continue;
    counts.set(r.eventName, (counts.get(r.eventName) ?? 0) + 1);
  }

  return events.map((e) => {
    const pub = e.public !== false;
    const registered =
      !!phone &&
      registrations.some(
        (r) => r.phone === phone && r.eventName === e.id && r.status !== "cancelled",
      );
    const cap = e.capacity || 0;
    const joined = counts.get(e.id) ?? 0;
    const full = cap > 0 && joined >= cap && !registered;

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
      price: e.price,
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
    .map((r) => ({ id: r.id, name: titleOf(r.eventName) }));

  return { upcoming, past, regs };
}

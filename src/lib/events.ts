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

/**
 * The card's day line, from the real schedule (not the free-text badge cells):
 * "SUN · 27 DEC" for a dated event, "EVERY SAT & SUN" for a weekly one.
 */
export function eventWhen(e: ArenaEvent): string {
  if (e.dateISO) {
    const d = fromISODate(e.dateISO);
    return `${DOW_UP[d.getDay()]} · ${d.getDate()} ${MON_UP[d.getMonth()]}`;
  }
  const days = [...(e.days ?? [])].sort((a, b) => ((a + 6) % 7) - ((b + 6) % 7));
  if (!days.length) return "";
  if (days.length === 7) return "EVERY DAY";
  return `EVERY ${days.map((d) => DOW_UP[d]).join(" & ")}`;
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
 * {@link REG_ONE_OFF_DAYS}). Registration stays open on the day itself until
 * the event starts (client, 2026-12-25): pass `nowMin` (arena minutes past
 * midnight) and today drops out once its start time has passed.
 */
export function eventOccurrences(
  e: ArenaEvent,
  today: string,
  lookahead = REG_LOOKAHEAD_DAYS,
  max = REG_MAX_DATES,
  nowMin?: number,
): string[] {
  const started = (d: string) => d === today && nowMin != null && nowMin >= e.startMin;
  if (e.dateISO) {
    return e.dateISO >= today && e.dateISO <= addDaysISO(today, REG_ONE_OFF_DAYS) && !started(e.dateISO)
      ? [e.dateISO]
      : [];
  }
  const out: string[] = [];
  for (let i = 0; i < lookahead && out.length < max; i++) {
    const d = addDaysISO(today, i);
    if (eventOccursOn(e, d, weekdayOf(d)) && !started(d)) out.push(d);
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
/** Registrations that take a place: pending approval or confirmed (not cancelled / denied). */
export const regTakesPlace = (r: Registration) => r.status === "confirmed" || r.status === "awaiting";

function liveRegs(registrations: Registration[], eventId: string): Registration[] {
  return registrations.filter((r) => r.eventName === eventId && regTakesPlace(r));
}

/**
 * Does a registration cover `date`? Its own `dates`; an older undated row (from
 * before per-day registration) only covers the week it was made in — it used to
 * count for every future day, so a player who registered once showed
 * "Registered" for every later league (client, 2026-12-25).
 */
export function regCovers(r: Registration, date: string): boolean {
  if (r.dates && r.dates.length) return r.dates.includes(date);
  if (!r.createdAt) return true;
  return date >= r.createdAt && date < addDaysISO(r.createdAt, 7);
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
  /** Arena minutes past midnight: today's day closes once the event has started. */
  nowMin?: number;
}): RegDayOption[] {
  const { event, registrations, phone, today } = args;
  const dates = eventOccurrences(event, today, undefined, undefined, args.nowMin);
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

export type RegState = "register" | "registered" | "soldout" | "teams" | "closed";

export interface EventCardVM {
  id: string;
  day: string;
  month: string;
  title: string;
  desc: string;
  time: string;
  /** "SUN · 27 DEC" / "EVERY SAT & SUN" (from the date / days columns). */
  when: string;
  price: string;
  /** Accent colour for the banner gradient + invite tag. */
  color: string;
  /** Banner photo URL (`/api/images/…`); absent = the colour banner. */
  image?: string;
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
  /** Arena minutes past midnight (today's day closes at the event's start). */
  nowMin?: number;
}): EventCardVM[] {
  const { events, registrations, session, today, nowMin } = args;
  const phone = session?.phone ?? null;

  const counts = new Map<string, number>();
  for (const r of registrations) {
    if (!regTakesPlace(r)) continue;
    counts.set(r.eventName, (counts.get(r.eventName) ?? 0) + 1);
  }

  // A one-off event whose day is over drops off the list.
  const shown = today ? events.filter((e) => !e.dateISO || e.dateISO >= today) : events;

  return shown.map((e) => {
    const pub = e.public !== false;
    const cap = e.capacity || 0;
    let registered: boolean;
    let full: boolean;
    let joined = counts.get(e.id) ?? 0;
    const days = today ? eventOccurrences(e, today, undefined, undefined, nowMin) : [];
    if (today && days.length) {
      // Per day: "registered" once every offered day is booked; "full" when no day has room.
      const opts = regDayOptions({ event: e, registrations, phone, today, nowMin });
      registered = opts.every((o) => o.registered);
      full = !registered && opts.every((o) => o.registered || o.full);
      joined = cap > 0 ? cap - Math.max(...days.map((d) => spotsLeft(e, registrations, d))) : joined;
    } else {
      registered =
        !!phone &&
        registrations.some(
          (r) => r.phone === phone && r.eventName === e.id && regTakesPlace(r),
        );
      full = cap > 0 && joined >= cap && !registered;
    }

    // Dated event on its day after the start: registration is over.
    const closed = !!today && !!e.dateISO && !days.length && !registered;
    const state: RegState = !pub
      ? "teams"
      : closed
        ? "closed"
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
      // The real start–end (the sheet's free-text `time` label can be out of date).
      time: `${clockLabel(e.startMin)} – ${clockLabel(e.endMin)}`,
      when: eventWhen(e),
      price: eventPriceLabel(e),
      color: e.color,
      ...(e.image ? { image: e.image } : {}),
      tag: pub ? "OPEN TO ALL" : "INVITE ONLY",
      tagPublic: pub,
      regNote: !pub
        ? "Invite / teams only"
        : closed
          ? "Started — see you at the table"
          : cap > 0
          ? full
            ? "Sold out"
            : `${cap - joined} of ${cap} spots left`
          : "Open registration",
      btnLabel: !pub ? "Teams only" : closed ? "Registration closed" : registered ? "Registered ✓" : full ? "Sold out" : "Register",
      state,
      canRegister: state === "register",
    };
  });
}

/**
 * When a registration's event begins: its first registered day at the event's
 * start time (null for older, undated registrations or an unknown event).
 */
export function registrationStart(
  r: Registration,
  cfg: { events: ArenaEvent[] },
): { dateISO: string; startMin: number } | null {
  const event = cfg.events.find((e) => e.id === r.eventName);
  const first = [...(r.dates ?? [])].sort()[0];
  return event && first ? { dateISO: first, startMin: event.startMin } : null;
}

/** 60 → "1 hour", 90 → "1 hr 30 min", 30 → "30 minutes", 120 → "2 hours". */
export function cutoffLabel(min: number): string {
  const h = Math.floor(min / 60);
  const m = min % 60;
  if (!h) return `${m} minutes`;
  if (!m) return h === 1 ? "1 hour" : `${h} hours`;
  return `${h} hr ${m} min`;
}

// ── Account modal ──

export interface AccountBookingRow {
  id: string;
  /** The raw booking slot — "Add to calendar" and "Book again" (client, 2026-12-28). */
  dateISO: string;
  startMin: number;
  endMin: number;
  tables: number[];
  /** Session type id ("" on old rows). */
  sessionId: string;
  /** Table name(s), e.g. "DC203" / "Both tables". */
  title: string;
  /** "Mon 7 Dec". */
  date: string;
  /** "6:06 PM – 7:36 PM". */
  time: string;
  /** "1 hr 30 min · Doubles" (kept for compact layouts). */
  meta: string;
  /** "1 hr 30 min". */
  duration: string;
  /** Session type label ("Singles" / "Doubles" / "Singles & Doubles Mix"), "" on old rows. */
  session: string;
  /** "Rs 2,100". */
  total: string;
  /** e.g. "WELCOME10 · 10% off" when a discount applied, else "". */
  deal: string;
  /** "Confirmed" · "Completed" · "Cancelled" · "Cancelled by staff" · "No-show". */
  statusLabel: string;
  /** Raw status (held / awaiting drive the "pay" action + amber label). */
  status: Booking["status"];
  /** true = confirmed / completed (acid), false = cancelled / no-show (red). */
  ok: boolean;
  cancelled: boolean;
  /** An unpaid hold, or confirmed and more than the cut-off (1 h 30 min) before the start → the customer may cancel. */
  canCancel: boolean;
  /** Confirmed but inside the cut-off: the Cancel button explains why it's too late. */
  cancelBlocked: boolean;
  /** Why an upcoming booking can't be cancelled online any more ("" otherwise). */
  cancelNote: string;
}

export interface AccountRegRow {
  id: string;
  name: string;
  /** "Sat 6 Dec · Sun 7 Dec" (blank for older undated registrations). */
  dates: string;
  /** "Rs 5,000" (blank when unknown). */
  total: string;
  status: Registration["status"];
  /** "Registered" · "Pending approval" · "Payment not verified". */
  statusLabel: string;
  /** Before the (first) event day → the customer may cancel. */
  canCancel: boolean;
  /** The event day has come: the Cancel button explains why it's too late. */
  cancelBlocked: boolean;
  /** "6:00 PM – 9:00 PM" (the event's time, blank when unknown). */
  time: string;
}

export interface AccountView {
  /** Confirmed bookings that haven't ended yet, soonest first. */
  upcoming: AccountBookingRow[];
  /** Everything else — completed, cancelled, no-show — newest first. */
  past: AccountBookingRow[];
  regs: AccountRegRow[];
  /** Completed sessions: count, hours played, Rs spent. */
  stats: { sessions: number; hours: number; spent: number };
}

/** Day number for a `YYYY-MM-DD` date (for comparing absolute times across days). */
function dayNumber(iso: string): number {
  const [y, m, d] = iso.split("-").map(Number);
  return Math.round(Date.UTC(y, m - 1, d) / 86_400_000);
}

/** Minutes since epoch-day 0 at arena time (a 1 AM end belongs to the next morning). */
const absMin = (dateISO: string, min: number) => dayNumber(dateISO) * 1440 + min;

/**
 * Customers may cancel a registration until the day before the event; once the
 * (first) event day arrives, cancelling is closed (client, 2026-12-25 — replaces
 * the 24-hour rule). Calendar dates in Pakistan time.
 */
export function regCancelOpen(firstDateISO: string, todayISO: string): boolean {
  return todayISO < firstDateISO;
}

/** Labels for the WhatsApp payment flow's statuses (docs/14-whatsapp-booking.md). */
const PENDING_LABEL: Partial<Record<Booking["status"], string>> = {
  held: "Held — upload payment",
  awaiting: "Awaiting approval",
  denied: "Payment not verified",
  expired: "Hold expired",
};

function bookingRow(
  b: Booking,
  over: boolean,
  tableList: TableInfo[],
  sessions: SessionType[],
  /** Minutes until the start (arena clock) and the cancellation cut-off. */
  until = Infinity,
  cutoff = 60,
): AccountBookingRow {
  const lateToCancel = b.status === "confirmed" && !over && until < cutoff;
  const cancelled = b.status === "cancelled";
  const pending = PENDING_LABEL[b.status];
  const session = sessions.find((s) => s.id === b.session)?.label ?? "";
  const extra = session || (b.players ? `${b.players} ${b.players === 1 ? "player" : "players"}` : "");
  const statusLabel = cancelled
    ? `Cancelled${b.cancelledBy === "admin" ? " by staff" : ""}`
    : pending
      ? pending
    : b.status === "no-show"
      ? "No-show"
      : over
        ? "Completed"
        : "Confirmed";
  return {
    id: b.id,
    dateISO: b.dateISO,
    startMin: b.startMin,
    endMin: b.endMin,
    tables: [...b.tables],
    sessionId: b.session ?? "",
    title: bookingTitle(b.tables, tableList),
    date: isoLabel(b.dateISO),
    time: `${clockLabel(b.startMin)} – ${clockLabel(b.endMin)}`,
    meta: extra ? `${b.durLabel} · ${extra}` : b.durLabel,
    duration: b.durLabel,
    session: extra,
    total: money(b.total),
    deal: b.deal ?? "",
    statusLabel,
    status: b.status,
    ok: b.status === "confirmed",
    cancelled,
    // An unpaid hold can be dropped any time; a paid one awaiting approval goes
    // through staff (refunds are manual); confirmed ones respect the cut-off.
    canCancel: !over && (b.status === "held" || (b.status === "confirmed" && !lateToCancel)),
    cancelBlocked: lateToCancel,
    cancelNote: lateToCancel
      ? `Online cancellation closes ${cutoffLabel(cutoff)} before the start — call or WhatsApp us.`
      : "",
  };
}

/**
 * The logged-in customer's bookings: **upcoming** (confirmed, not yet ended,
 * soonest first) and **history** (completed, cancelled, no-show; newest first),
 * plus their event registrations (titles resolved from config by id). `now` is
 * the arena clock; without it, "today" counts as upcoming all day.
 */
/**
 * When a booking / registration was made, for "newest first" lists: the ids
 * carry the creation time (`b1796…-x7k2`, `r1796…`); older / seeded rows fall
 * back to their `createdAt` day.
 */
export function madeAt(x: { id: string; createdAt?: string }): number {
  const ms = /^[a-z](\d{12,})/.exec(x.id)?.[1];
  if (ms) return Number(ms);
  const day = x.createdAt ? Date.parse(x.createdAt + "T00:00:00Z") : NaN;
  return Number.isNaN(day) ? 0 : day;
}

export function buildAccountView(args: {
  bookings: Booking[];
  registrations: Registration[];
  events: ArenaEvent[];
  session: Session | null;
  today: string;
  /** Minutes past midnight now (arena time); default = start of `today`. */
  nowMin?: number;
  /** Customers may cancel until this many minutes before the start (default 90). */
  cancelCutoff?: number;
  tableList?: TableInfo[];
  sessions?: SessionType[];
}): AccountView {
  const { bookings, registrations, events, session, today } = args;
  const tableList = args.tableList ?? [];
  const sessions = args.sessions ?? [];
  const empty = { upcoming: [], past: [], regs: [], stats: { sessions: 0, hours: 0, spent: 0 } };
  if (!session) return empty;

  const now = absMin(today, args.nowMin ?? 0);
  const ended = (b: Booking) => absMin(b.dateISO, b.endMin) <= now;
  const start = (b: Booking) => absMin(b.dateISO, b.startMin);
  const mine = bookings.filter((b) => b.phone === session.phone);
  // Held (unpaid), awaiting approval and confirmed bookings are all still "upcoming".
  const isUpcoming = (b: Booking) =>
    (b.status === "confirmed" || b.status === "held" || b.status === "awaiting") && !ended(b);

  // Newest booking first (client, 2026-12-07); ties (same moment) by start time.
  const upcoming = mine
    .filter(isUpcoming)
    .sort((a, b) => madeAt(b) - madeAt(a) || start(a) - start(b))
    .map((b) => bookingRow(b, false, tableList, sessions, start(b) - now, args.cancelCutoff ?? 90));
  const history = mine.filter((b) => !isUpcoming(b)).sort((a, b) => start(b) - start(a));
  const past = history.map((b) => bookingRow(b, ended(b), tableList, sessions));

  const completed = history.filter((b) => b.status === "confirmed" && ended(b));
  const stats = {
    sessions: completed.length,
    hours: Math.round((completed.reduce((s, b) => s + (b.endMin - b.startMin), 0) / 60) * 10) / 10,
    spent: completed.reduce((s, b) => s + b.total, 0),
  };

  const titleOf = (id: string) => events.find((e) => e.id === id)?.title ?? id;
  // Pending, confirmed and denied registrations (cancelled ones drop off).
  const regs = registrations
    .filter((r) => r.phone === session.phone && r.status !== "cancelled")
    .sort((a, b) => madeAt(b) - madeAt(a)) // newest first
    .map((r) => {
      const begins = registrationStart(r, { events });
      const at = begins ? absMin(begins.dateISO, begins.startMin) : null;
      const ended = at != null && at <= now;
      const late = begins != null && !regCancelOpen(begins.dateISO, today);
      const live = r.status === "confirmed" || r.status === "awaiting";
      const ev = events.find((e) => e.id === r.eventName);
      return {
        id: r.id,
        name: titleOf(r.eventName),
        time: ev ? `${clockLabel(ev.startMin)} – ${clockLabel(ev.endMin)}` : "",
        dates: (r.dates ?? []).map(isoLabel).join(" · "),
        total: r.total != null && r.dates?.length ? money(r.total) : "",
        status: r.status,
        statusLabel: r.status === "awaiting" ? "Pending approval" : r.status === "denied" ? "Payment not verified" : "Registered",
        canCancel: live && !ended && !late,
        cancelBlocked: live && !ended && late,
      };
    });

  return { upcoming, past, regs, stats };
}

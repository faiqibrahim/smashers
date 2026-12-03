/**
 * Backend business logic + authorization, independent of HTTP and of Google
 * Sheets (it runs on any `TableStore`). The capability matrix in
 * docs/06-user-roles.md is the spec; every guard lives here so route handlers
 * stay thin and the rules are unit-testable.
 */

import type { Booking, Config, Registration, Session, User } from "@/types";
import type {
  AuthResult,
  NewBooking,
  NewRegistration,
  NewUser,
  ResetRequestResult,
} from "@/lib/data/types";
import { eventOccurrences, registeredDates, registrationTotal, spotsLeft } from "@/lib/events";
import { computeTotal, sessionFor } from "@/lib/pricing";
import { dayWindow } from "@/lib/hours";
import { unavailabilityReason } from "@/lib/occupancy";
import { SLOT_MINUTES } from "@/lib/time";
import { addDaysISO, todayISO, weekdayOf } from "@/lib/date";
import {
  bookingFromRow,
  bookingToRow,
  configFromTabs,
  configToTabs,
  customerFromRow,
  customerToRow,
  matchName,
  normalizePhone,
  registrationFromRow,
  registrationToRow,
  type CustomerRecord,
} from "./codec";
import { TABS, type TableStore } from "./store";
import { hashPassword, safeEqual, verifyPassword } from "./crypto";
import type { WhatsAppSender } from "./whatsapp";

/** Password-reset rules (forgot password by WhatsApp code). */
export const RESET = {
  codeTtlMs: 10 * 60_000,
  maxAttempts: 5,
  /** At most one code per phone per minute, and 5 per hour. */
  minGapMs: 60_000,
  perHour: 5,
} as const;

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

/** A plausible email address (light check — it's contact info, not a login). */
export function isValidEmail(v: string): boolean {
  return v.length <= 200 && EMAIL_RE.test(v);
}

/** A fresh customer record with every field present. */
export function newCustomer(over: Partial<CustomerRecord> & { phone: string }): CustomerRecord {
  return {
    firstName: "",
    lastName: "",
    passwordHash: "",
    walkIn: false,
    createdAt: "",
    source: "",
    email: "",
    resetHash: "",
    resetExpires: "",
    resetAttempts: 0,
    resetSent: [],
    ...over,
  };
}

const clearReset = (c: CustomerRecord): CustomerRecord => ({
  ...c,
  resetHash: "",
  resetExpires: "",
  resetAttempts: 0,
});

/** Who is calling: an optional customer session and/or an unlocked staff gate. */
export interface Caller {
  customer: Session | null;
  staff: boolean;
}

export class HttpError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
  ) {
    super(message);
  }
}

const forbidden = (msg = "Not allowed") => new HttpError(403, "forbidden", msg);
const bad = (msg: string) => new HttpError(400, "bad-request", msg);

/** "Today" for business rules is the arena's date (same helper as the UI). */
export function arenaToday(now: Date): string {
  return todayISO(now);
}

const isInt = (n: unknown): n is number => typeof n === "number" && Number.isInteger(n);
const str = (v: unknown, max = 200) => (typeof v === "string" ? v.trim().slice(0, max) : "");

function durationText(min: number): string {
  const h = Math.floor(min / 60);
  const m = min % 60;
  return [h ? `${h} hr` : "", m ? `${m} min` : ""].filter(Boolean).join(" ");
}

function newId(prefix: string, now: Date): string {
  return `${prefix}${now.getTime()}-${Math.random().toString(36).slice(2, 8)}`;
}

function toSession(c: CustomerRecord): Session {
  return { role: "user", phone: c.phone, firstName: c.firstName, lastName: c.lastName };
}

/** Hide other people's personal data; availability fields stay intact. */
export function redactBooking(b: Booking): Booking {
  return {
    id: b.id,
    phone: "",
    firstName: "",
    lastName: "",
    tables: b.tables,
    dateISO: b.dateISO,
    startMin: b.startMin,
    endMin: b.endMin,
    durLabel: b.durLabel,
    session: b.session,
    total: 0,
    status: b.status,
  };
}

export function redactRegistration(r: Registration): Registration {
  return { ...r, phone: "", name: "" };
}

export interface ServiceOptions {
  store: TableStore;
  /** Staff passcode from env; when unset the staff gate can never unlock. */
  staffPasscode?: string;
  now?: () => Date;
  /** Sends password-reset codes; absent = reset unavailable. */
  whatsapp?: WhatsAppSender;
  /** Meta template name for reset codes. */
  resetTemplate?: string;
  /** 6-digit code generator (tests inject a fixed one). */
  makeCode?: () => string;
}

function randomCode(): string {
  const n = crypto.getRandomValues(new Uint32Array(1))[0] % 1_000_000;
  return String(n).padStart(6, "0");
}

export function createService({
  store,
  staffPasscode,
  now = () => new Date(),
  whatsapp,
  resetTemplate = "password_reset",
  makeCode = randomCode,
}: ServiceOptions) {
  /** Rate-limit log for phones without an account (so answers look identical). */
  const unknownResets = new Map<string, number[]>();
  // ── Readers ──
  async function getConfig(): Promise<Config> {
    // Hours / Tables are newer tabs: if a sheet doesn't have them yet, use the defaults.
    const optional = (tab: (typeof TABS)[keyof typeof TABS]) => store.read(tab).catch(() => []);
    const [settings, rates, hours, tables, events, maintenance] = await Promise.all([
      store.read(TABS.settings),
      store.read(TABS.rates),
      optional(TABS.hours),
      optional(TABS.tables),
      store.read(TABS.events),
      store.read(TABS.maintenance),
    ]);
    const rows = (xs: { row: Record<string, string> }[]) => xs.map((x) => x.row);
    return configFromTabs({
      settings: rows(settings),
      rates: rows(rates),
      hours: rows(hours),
      tables: rows(tables),
      events: rows(events),
      maintenance: rows(maintenance),
    });
  }

  async function readBookings() {
    return (await store.read(TABS.bookings, { fresh: true }))
      .map((s) => ({ rowNumber: s.rowNumber, value: bookingFromRow(s.row) }))
      .filter((x): x is { rowNumber: number; value: Booking } => x.value !== null);
  }

  async function readCustomers() {
    return (await store.read(TABS.customers, { fresh: true }))
      .map((s) => ({ rowNumber: s.rowNumber, value: customerFromRow(s.row) }))
      .filter((x): x is { rowNumber: number; value: CustomerRecord } => x.value !== null);
  }

  async function readRegistrations() {
    return (await store.read(TABS.registrations, { fresh: true }))
      .map((s) => ({ rowNumber: s.rowNumber, value: registrationFromRow(s.row) }))
      .filter((x): x is { rowNumber: number; value: Registration } => x.value !== null);
  }

  type CustomerHit = { rowNumber: number; value: CustomerRecord };

  async function findCustomer(phone: string, list?: CustomerHit[]): Promise<CustomerHit | null> {
    const p = normalizePhone(phone);
    if (!p) return null;
    return (list ?? (await readCustomers())).find((c) => c.value.phone === p) ?? null;
  }

  /**
   * A phone-less (imported) customer whose name matches **exactly** (spelling and
   * case; extra spaces ignored). Ambiguous names (2+ candidates) never match.
   */
  function findByExactName(list: CustomerHit[], first: string, last: string): CustomerHit | null {
    const want = matchName(first, last);
    const hits = list.filter(
      (c) => !c.value.phone && matchName(c.value.firstName, c.value.lastName) === want,
    );
    return hits.length === 1 ? hits[0] : null;
  }

  return {
    arenaToday: () => arenaToday(now()),

    // ── Config ──
    getConfig,

    async saveConfig(caller: Caller, config: Config): Promise<Config> {
      if (!caller.staff) throw forbidden();
      const tabs = configToTabs(config);
      await store.replaceAll(TABS.settings, tabs.settings);
      await store.replaceAll(TABS.rates, tabs.rates);
      await store.replaceAll(TABS.hours, tabs.hours);
      await store.replaceAll(TABS.tables, tabs.tables);
      await store.replaceAll(TABS.events, tabs.events);
      await store.replaceAll(TABS.maintenance, tabs.maintenance);
      return getConfig();
    },

    // ── Bookings ──
    async listBookings(caller: Caller): Promise<Booking[]> {
      const all = (await readBookings()).map((x) => x.value);
      if (caller.staff) return all;
      const mine = caller.customer?.phone;
      return all.map((b) => (mine && b.phone === mine ? b : redactBooking(b)));
    },

    async createBooking(caller: Caller, input: NewBooking): Promise<Booking> {
      // Every online booking belongs to an account (staff may book for anyone).
      if (!caller.staff && !caller.customer) {
        throw new HttpError(401, "login-required", "Please log in or create an account to book.");
      }
      const [cfg, bookingRows] = await Promise.all([getConfig(), readBookings()]);
      const tables = Array.isArray(input.tables) ? [...new Set(input.tables)] : [];
      const { startMin, endMin } = input;
      const dateISO = str(input.dateISO, 10);
      if (!tables.length || !tables.every((t) => isInt(t) && t >= 1 && t <= cfg.tables)) {
        throw bad("Choose at least one valid table.");
      }
      if (!/^\d{4}-\d{2}-\d{2}$/.test(dateISO)) throw bad("Invalid date.");
      // Any start minute (e.g. 6:06 PM); the length is whole 30-minute steps, at least 30 min.
      if (
        !isInt(startMin) || !isInt(endMin) || endMin - startMin < SLOT_MINUTES ||
        (endMin - startMin) % SLOT_MINUTES !== 0
      ) {
        throw bad("Invalid time range.");
      }
      // Within that day's opening hours, ending by the last-booking time.
      const window = dayWindow(cfg, dateISO, weekdayOf(dateISO));
      if (!caller.staff) {
        if (!window) throw bad("The club is closed on that day.");
        if (startMin < window.openMin || endMin > window.lastEndMin) {
          throw bad("That time is outside booking hours. Please pick another slot.");
        }
      }
      const session = sessionFor(cfg, str(input.session, 40));
      if (!session) throw bad("Please choose a session type.");

      const today = arenaToday(now());
      if (!caller.staff && (dateISO < today || dateISO > addDaysISO(today, 13))) {
        throw bad("That date can't be booked online.");
      }

      // Identity: customers book as themselves; staff book for anyone.
      let phone: string, firstName: string, lastName: string;
      if (caller.staff) {
        phone = normalizePhone(str(input.phone));
        firstName = str(input.firstName);
        lastName = str(input.lastName);
      } else {
        ({ phone, firstName, lastName } = caller.customer!);
      }

      // Re-check availability against fresh data right before writing.
      const bookings = bookingRows.map((x) => x.value);
      const dow = weekdayOf(dateISO);
      const reasons = tables.map((table) => ({
        table,
        reason: unavailabilityReason({ config: cfg, bookings, table, dateISO, dow, startMin, endMin }),
      }));
      const clash = reasons.filter((r) => r.reason !== null);
      if (clash.length) {
        const names = clash.map((r) => r.table).join(", ");
        const closed = clash.every((r) => r.reason === "maintenance");
        throw new HttpError(
          409,
          "slot-taken",
          closed
            ? `Sorry — table ${names} is closed at that time. Please pick another slot.`
            : `Sorry — table ${names} was just taken. Please pick another slot.`,
        );
      }

      const computed = computeTotal(cfg, session.id, tables, (endMin - startMin) / SLOT_MINUTES);
      const booking: Booking = {
        id: newId("b", now()),
        phone,
        firstName,
        lastName,
        tables,
        dateISO,
        startMin,
        endMin,
        durLabel: str(input.durLabel, 40) || durationText(endMin - startMin),
        session: session.id,
        total: caller.staff && isInt(input.total) ? input.total : computed,
        status: "confirmed",
        createdAt: today,
      };
      if (caller.staff) {
        booking.baseTotal = computed;
        const source = str(input.source, 40);
        if (source) booking.source = source;
      }
      await store.append(TABS.bookings, bookingToRow(booking));
      return booking;
    },

    async updateBooking(caller: Caller, id: string, patch: Partial<Booking>): Promise<Booking> {
      const hit = (await readBookings()).find((x) => x.value.id === id);
      if (!hit) throw new HttpError(404, "not-found", "Booking not found");
      let updated: Booking;
      if (caller.staff) {
        updated = { ...hit.value, ...patch, id: hit.value.id };
      } else {
        const own = caller.customer && caller.customer.phone === hit.value.phone;
        const isCancel = patch.status === "cancelled";
        if (!own || !isCancel) throw forbidden();
        if (hit.value.status === "cancelled" || hit.value.dateISO < arenaToday(now())) {
          throw forbidden("This booking can no longer be cancelled.");
        }
        updated = { ...hit.value, status: "cancelled", cancelledBy: "user" };
      }
      await store.update(TABS.bookings, hit.rowNumber, bookingToRow(updated));
      return updated;
    },

    // ── Users ──
    /** Whether a phone belongs to a real account (has a password) — guests must log in. */
    async phoneRegistered(phone: string): Promise<boolean> {
      return !!(await findCustomer(phone))?.value.passwordHash;
    },

    async listUsers(caller: Caller): Promise<User[]> {
      if (!caller.staff) throw forbidden();
      return (await readCustomers()).map(({ value: c }) => ({
        firstName: c.firstName,
        lastName: c.lastName,
        phone: c.phone,
        password: null, // credentials never leave the server
        walkIn: c.walkIn || !c.passwordHash,
      }));
    },

    async saveUser(caller: Caller, user: User): Promise<User> {
      if (!caller.staff) throw forbidden();
      const phone = normalizePhone(str(user.phone));
      if (!phone) throw bad("Phone is required.");
      const hit = await findCustomer(phone);
      const record: CustomerRecord = newCustomer({
        ...hit?.value, // keeps the password hash: staff never set passwords
        phone,
        firstName: str(user.firstName),
        lastName: str(user.lastName),
        walkIn: hit ? hit.value.walkIn : true,
        createdAt: hit?.value.createdAt || arenaToday(now()),
      });
      if (hit) await store.update(TABS.customers, hit.rowNumber, customerToRow(record));
      else await store.append(TABS.customers, customerToRow(record));
      return { ...user, phone, password: null, walkIn: record.walkIn || !record.passwordHash };
    },

    // ── Registrations ──
    async listRegistrations(caller: Caller): Promise<Registration[]> {
      const all = (await readRegistrations()).map((x) => x.value);
      if (caller.staff) return all;
      const mine = caller.customer?.phone;
      return all.map((r) => (mine && r.phone === mine ? r : redactRegistration(r)));
    },

    async createRegistration(caller: Caller, input: NewRegistration): Promise<Registration> {
      if (!caller.customer && !caller.staff) {
        throw new HttpError(401, "login-required", "Log in to register for events");
      }
      const cfg = await getConfig();
      const event = cfg.events.find((e) => e.id === str(input.eventName));
      if (!event) throw new HttpError(404, "not-found", "Event not found");
      if (!caller.staff && !event.public) throw forbidden("This event is invite only.");

      const phone = caller.customer && !caller.staff ? caller.customer.phone : normalizePhone(str(input.phone));
      const name = caller.customer && !caller.staff
        ? `${caller.customer.firstName} ${caller.customer.lastName}`
        : str(input.name);
      const regs = (await readRegistrations()).map((x) => x.value);

      // Registration is per event day: only real upcoming days (today included).
      const today = arenaToday(now());
      const offered = eventOccurrences(event, today);
      const asked = Array.isArray(input.dates)
        ? [...new Set(input.dates.map((d) => str(d, 10)))].sort()
        : [];
      if (!asked.length) throw bad("Choose at least one day.");
      if (asked.some((d) => !offered.includes(d))) {
        throw bad("One of those days isn't available any more. Please choose again.");
      }
      const already = registeredDates(regs, event.id, phone, asked);
      const dates = asked.filter((d) => !already.includes(d));
      if (!dates.length) {
        // Idempotent: a double-click doesn't double-register.
        const mine = regs.find(
          (r) => r.eventName === event.id && r.phone === phone && r.status !== "cancelled",
        );
        if (mine) return mine;
      }
      const full = dates.filter((d) => spotsLeft(event, regs, d) <= 0);
      if (full.length) {
        throw new HttpError(409, "full", `Sorry, ${full.length === dates.length ? "this event is" : "one of those days is"} full.`);
      }
      const reg: Registration = {
        id: newId("r", now()),
        phone,
        name,
        eventName: event.id,
        createdAt: today,
        status: "confirmed",
        dates,
        total: registrationTotal(event, dates.length), // never the client's number
      };
      await store.append(TABS.registrations, registrationToRow(reg));
      return reg;
    },

    async updateRegistration(caller: Caller, id: string, patch: Partial<Registration>): Promise<Registration> {
      const hit = (await readRegistrations()).find((x) => x.value.id === id);
      if (!hit) throw new HttpError(404, "not-found", "Registration not found");
      let updated: Registration;
      if (caller.staff) {
        updated = { ...hit.value, ...patch, id: hit.value.id };
      } else {
        const own = caller.customer && caller.customer.phone === hit.value.phone;
        if (!own || patch.status !== "cancelled") throw forbidden();
        updated = { ...hit.value, status: "cancelled" };
      }
      await store.update(TABS.registrations, hit.rowNumber, registrationToRow(updated));
      return updated;
    },

    // ── Customer auth ──
    async login(phone: string, password: string): Promise<AuthResult> {
      const hit = await findCustomer(str(phone));
      if (!hit) return { ok: false, session: null, error: "not-found" };
      if (!hit.value.passwordHash || !(await verifyPassword(String(password ?? ""), hit.value.passwordHash))) {
        return { ok: false, session: null, error: "bad-password" };
      }
      return { ok: true, session: toSession(hit.value) };
    },

    async register(input: NewUser): Promise<AuthResult> {
      const phone = normalizePhone(str(input.phone));
      const firstName = str(input.firstName);
      const lastName = str(input.lastName);
      const password = typeof input.password === "string" ? input.password : "";
      const email = str(input.email).toLowerCase();
      if (!phone || !firstName || !lastName || !password || !email) throw bad("All fields are required.");
      if (!isValidEmail(email)) throw bad("Please enter a valid email address.");
      if (password.length > 200) throw bad("Password too long.");
      const customers = await readCustomers();
      const byPhone = await findCustomer(phone, customers);
      // A real member already owns this phone → conflict; a walk-in is upgraded.
      if (byPhone?.value.passwordHash) return { ok: false, session: null, error: "exists" };
      // No record for this phone → claim an imported customer with the exact same name.
      const hit = byPhone ?? findByExactName(customers, firstName, lastName);
      const record: CustomerRecord = newCustomer({
        ...hit?.value,
        phone,
        firstName,
        lastName,
        email,
        passwordHash: await hashPassword(password),
        walkIn: false,
        createdAt: hit?.value.createdAt || arenaToday(now()),
      });
      if (hit) await store.update(TABS.customers, hit.rowNumber, customerToRow(record));
      else await store.append(TABS.customers, customerToRow(record));
      return { ok: true, session: toSession(record) };
    },

    // ── Forgot password (6-digit code by WhatsApp) ──
    /**
     * Send a reset code to an account's WhatsApp. The answer is the same whether
     * or not the phone has an account (no enumeration); only the rate limit and
     * "WhatsApp not set up" can fail it.
     */
    async requestPasswordReset(phoneRaw: string): Promise<ResetRequestResult> {
      const generic: ResetRequestResult = {
        ok: true,
        message: "If this number has an account, we've sent a 6-digit code to it on WhatsApp.",
      };
      const phone = normalizePhone(str(phoneRaw));
      if (!/^03\d{9}$/.test(phone)) throw bad("Please enter your mobile number, e.g. 0300 1234567.");
      if (!whatsapp?.available) {
        const cfg = await getConfig().catch(() => null);
        const contact = cfg?.contactPhone || "+92 370 7350426";
        throw new HttpError(
          503,
          "reset-unavailable",
          `Password reset by WhatsApp isn't available yet — please contact us on WhatsApp at ${contact}.`,
        );
      }
      const t = now().getTime();
      const limited = (sent: number[]) => {
        const recent = sent.filter((x) => t - x < 3_600_000);
        if (recent.some((x) => t - x < RESET.minGapMs)) {
          throw new HttpError(429, "rate-limited", "Please wait a minute before asking for another code.");
        }
        if (recent.length >= RESET.perHour) {
          throw new HttpError(429, "rate-limited", "Too many codes requested. Please try again in an hour.");
        }
        return [...recent, t];
      };

      const hit = await findCustomer(phone);
      if (!hit?.value.passwordHash) {
        unknownResets.set(phone, limited(unknownResets.get(phone) ?? []));
        return generic;
      }
      const sent = limited(hit.value.resetSent);
      const code = makeCode();
      const record: CustomerRecord = {
        ...hit.value,
        resetHash: await hashPassword(code),
        resetExpires: new Date(t + RESET.codeTtlMs).toISOString(),
        resetAttempts: 0,
        resetSent: sent,
      };
      await store.update(TABS.customers, hit.rowNumber, customerToRow(record));
      await whatsapp.send({
        to: phone,
        text: `${code} is your Smashers password reset code. It expires in 10 minutes. Don't share it with anyone.`,
        template: { name: resetTemplate, params: [code], copyCode: code },
      });
      return generic;
    },

    /** Check a reset code and set a new password; logs the customer in. */
    async resetPassword(phoneRaw: string, codeRaw: string, password: unknown): Promise<AuthResult> {
      const phone = normalizePhone(str(phoneRaw));
      const code = str(codeRaw, 12).replace(/\s/g, "");
      const pw = typeof password === "string" ? password : "";
      if (!pw) throw bad("Please choose a new password.");
      if (pw.length > 200) throw bad("Password too long.");
      const fail: AuthResult = { ok: false, session: null, error: "bad-code" };
      const hit = await findCustomer(phone);
      if (!hit?.value.passwordHash || !hit.value.resetHash) return fail;
      const c = hit.value;
      const expired = !c.resetExpires || Date.parse(c.resetExpires) <= now().getTime();
      if (expired || c.resetAttempts >= RESET.maxAttempts) {
        await store.update(TABS.customers, hit.rowNumber, customerToRow(clearReset(c)));
        return fail;
      }
      if (!/^\d{6}$/.test(code) || !(await verifyPassword(code, c.resetHash))) {
        const attempts = c.resetAttempts + 1;
        const next = attempts >= RESET.maxAttempts ? clearReset(c) : { ...c, resetAttempts: attempts };
        await store.update(TABS.customers, hit.rowNumber, customerToRow(next));
        return fail;
      }
      const record = clearReset({ ...c, passwordHash: await hashPassword(pw) });
      await store.update(TABS.customers, hit.rowNumber, customerToRow(record));
      return { ok: true, session: toSession(record) };
    },

    // ── Staff gate ──
    verifyStaffPass(pass: string): boolean {
      return !!staffPasscode && typeof pass === "string" && safeEqual(pass, staffPasscode);
    },
  };
}

export type Service = ReturnType<typeof createService>;

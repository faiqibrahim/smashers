/**
 * Backend business logic + authorization, independent of HTTP and of Google
 * Sheets (it runs on any `TableStore`). The capability matrix in
 * docs/06-user-roles.md is the spec; every guard lives here so route handlers
 * stay thin and the rules are unit-testable.
 */

import type { Booking, Config, Registration, Session, User } from "@/types";
import type { AuthResult, NewBooking, NewRegistration, NewUser } from "@/lib/data/types";
import { computeTotal, sessionFor } from "@/lib/pricing";
import { dayWindow } from "@/lib/hours";
import { isTableAvailable } from "@/lib/occupancy";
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
}

export function createService({ store, staffPasscode, now = () => new Date() }: ServiceOptions) {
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
      const isGuest = !caller.staff && !caller.customer;
      const [cfg, bookingRows, customers] = await Promise.all([
        getConfig(),
        readBookings(),
        isGuest ? readCustomers() : Promise.resolve([] as CustomerHit[]),
      ]);
      const tables = Array.isArray(input.tables) ? [...new Set(input.tables)] : [];
      const { startMin, endMin } = input;
      const dateISO = str(input.dateISO, 10);
      if (!tables.length || !tables.every((t) => isInt(t) && t >= 1 && t <= cfg.tables)) {
        throw bad("Choose at least one valid table.");
      }
      if (!/^\d{4}-\d{2}-\d{2}$/.test(dateISO)) throw bad("Invalid date.");
      if (
        !isInt(startMin) || !isInt(endMin) || endMin <= startMin ||
        startMin % SLOT_MINUTES !== 0 || endMin % SLOT_MINUTES !== 0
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

      // Identity: customers book as themselves; guests can't use a member's phone.
      let phone: string, firstName: string, lastName: string;
      let link: CustomerHit | null = null;
      if (caller.staff) {
        phone = normalizePhone(str(input.phone));
        firstName = str(input.firstName);
        lastName = str(input.lastName);
      } else if (caller.customer) {
        ({ phone, firstName, lastName } = caller.customer);
      } else {
        phone = normalizePhone(str(input.phone));
        firstName = str(input.firstName);
        lastName = str(input.lastName);
        if (!phone || !firstName || !lastName) throw bad("Please enter your name and phone number.");
        const owner = await findCustomer(phone, customers);
        if (owner?.value.passwordHash) {
          throw new HttpError(409, "account-exists", "This number already has an account — please log in to book.");
        }
        // First booking from a known (imported) customer: attach the phone by exact name.
        if (!owner) link = findByExactName(customers, firstName, lastName);
      }

      // Re-check availability against fresh data right before writing.
      const bookings = bookingRows.map((x) => x.value);
      const dow = weekdayOf(dateISO);
      const clash = tables.filter(
        (table) => !isTableAvailable({ config: cfg, bookings, table, dateISO, dow, startMin, endMin }),
      );
      if (clash.length) {
        throw new HttpError(409, "slot-taken", `Sorry — table ${clash.join(", ")} was just taken. Please pick another slot.`);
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
        durLabel: str(input.durLabel, 40),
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
      if (link) {
        await store.update(TABS.customers, link.rowNumber, customerToRow({ ...link.value, phone }));
      }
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
      const record: CustomerRecord = {
        phone,
        firstName: str(user.firstName),
        lastName: str(user.lastName),
        passwordHash: hit?.value.passwordHash ?? "", // staff never set passwords
        walkIn: hit ? hit.value.walkIn : true,
        createdAt: hit?.value.createdAt || arenaToday(now()),
        source: hit?.value.source ?? "",
      };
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
      const live = regs.filter((r) => r.eventName === event.id && r.status !== "cancelled");
      const existing = live.find((r) => r.phone === phone);
      if (existing) return existing; // idempotent: double-clicks don't double-register
      if (event.capacity > 0 && live.length >= event.capacity) {
        throw new HttpError(409, "full", "Sorry, this event is full.");
      }
      const reg: Registration = {
        id: newId("r", now()),
        phone,
        name,
        eventName: event.id,
        createdAt: arenaToday(now()),
        status: "confirmed",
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
      if (!phone || !firstName || !lastName || !password) throw bad("All fields are required.");
      if (password.length > 200) throw bad("Password too long.");
      const customers = await readCustomers();
      const byPhone = await findCustomer(phone, customers);
      // A real member already owns this phone → conflict; a walk-in is upgraded.
      if (byPhone?.value.passwordHash) return { ok: false, session: null, error: "exists" };
      // No record for this phone → claim an imported customer with the exact same name.
      const hit = byPhone ?? findByExactName(customers, firstName, lastName);
      const record: CustomerRecord = {
        phone,
        firstName,
        lastName,
        passwordHash: await hashPassword(password),
        walkIn: false,
        createdAt: hit?.value.createdAt || arenaToday(now()),
        source: hit?.value.source ?? "",
      };
      if (hit) await store.update(TABS.customers, hit.rowNumber, customerToRow(record));
      else await store.append(TABS.customers, customerToRow(record));
      return { ok: true, session: toSession(record) };
    },

    // ── Staff gate ──
    verifyStaffPass(pass: string): boolean {
      return !!staffPasscode && typeof pass === "string" && safeEqual(pass, staffPasscode);
    },
  };
}

export type Service = ReturnType<typeof createService>;

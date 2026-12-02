/**
 * Backend business logic + authorization, independent of HTTP and of Google
 * Sheets (it runs on any `TableStore`). The capability matrix in
 * docs/06-user-roles.md and the WhatsApp booking flow in
 * docs/14-whatsapp-booking.md are the spec; every guard lives here so route
 * handlers stay thin and the rules are unit-testable.
 */

import { createHash, randomInt } from "node:crypto";
import type { Booking, Config, Decider, Registration, Session, User } from "@/types";
import type { LoginResult, NewBooking, NewRegistration } from "@/lib/data/types";
import { computeTotal } from "@/lib/pricing";
import { isTableAvailable } from "@/lib/occupancy";
import { SLOT_MINUTES } from "@/lib/time";
import { addDaysISO, todayISO, weekdayOf } from "@/lib/date";
import { effectiveBooking, holdExpiry } from "@/lib/bookingStatus";
import {
  bookingFromRow,
  bookingToRow,
  configFromTabs,
  configToTabs,
  customerFromRow,
  customerToRow,
  isWhatsAppMobile,
  matchName,
  normalizePhone,
  registrationFromRow,
  registrationToRow,
  type CustomerRecord,
} from "./codec";
import { TABS, type TableStore } from "./store";
import { safeEqual } from "./crypto";
import type { KV } from "./storage";
import type { Decision, WhatsApp } from "./whatsapp";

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
const loginRequired = () => new HttpError(401, "login-required", "Please log in with your WhatsApp number first.");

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
    players: b.players,
    total: 0,
    status: b.status,
  };
}

/** Customers never see storage keys; staff get them via the screenshot route. */
function forOwner(b: Booking): Booking {
  return { ...b, screenshot: b.screenshot ? "uploaded" : undefined };
}

export function redactRegistration(r: Registration): Registration {
  return { ...r, phone: "", name: "" };
}

const screenshotKey = (bookingId: string) => `screenshots/${bookingId}`;

// ── Login codes (WhatsApp OTP) ──

export const CODE_TTL_MS = 10 * 60_000;
export const CODE_MAX_ATTEMPTS = 5;
export const SENDS_PER_PHONE = 3; // per 15 minutes
export const SENDS_PER_IP = 10; // per hour

interface CodeState {
  hash: string;
  exp: number;
  attempts: number;
}

export interface ServiceOptions {
  store: TableStore;
  /** Staff passcode from env; when unset the staff gate can never unlock. */
  staffPasscode?: string;
  /** Private storage for screenshots, codes and rate limits. */
  kv?: KV;
  whatsapp?: WhatsApp;
  /** Mixed into login-code hashes (use SESSION_SECRET). */
  secret?: string;
  /** Staff-facing link to a booking's screenshot, written to the sheet's `screenshot` column. */
  screenshotLink?: (bookingId: string) => string;
  now?: () => Date;
}

export function createService({
  store,
  staffPasscode,
  kv,
  whatsapp,
  secret = "dev",
  screenshotLink,
  now = () => new Date(),
}: ServiceOptions) {
  const needKV = () => {
    if (!kv) throw new HttpError(503, "backend-not-configured", "Storage is not configured");
    return kv;
  };
  const needWA = () => {
    if (!whatsapp) throw new HttpError(503, "backend-not-configured", "WhatsApp is not configured");
    return whatsapp;
  };
  const codeHash = (phone: string, code: string) =>
    createHash("sha256").update(`${secret}:${phone}:${code}`).digest("hex");

  // ── Readers ──
  async function getConfig(): Promise<Config> {
    const [settings, rates, events, maintenance] = await Promise.all([
      store.read(TABS.settings),
      store.read(TABS.rates),
      store.read(TABS.events),
      store.read(TABS.maintenance),
    ]);
    const rows = (xs: { row: Record<string, string> }[]) => xs.map((x) => x.row);
    return configFromTabs({
      settings: rows(settings),
      rates: rows(rates),
      events: rows(events),
      maintenance: rows(maintenance),
    });
  }

  /** Bookings with the hold / approval timers applied as of now. */
  async function readBookings() {
    const t = now();
    return (await store.read(TABS.bookings, { fresh: true }))
      .map((s) => ({ rowNumber: s.rowNumber, stored: bookingFromRow(s.row) }))
      .filter((x): x is { rowNumber: number; stored: Booking } => x.stored !== null)
      .map((x) => ({ ...x, value: effectiveBooking(x.stored, t) }));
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

  async function writeBooking(rowNumber: number, b: Booking) {
    await store.update(TABS.bookings, rowNumber, bookingToRow(b));
  }

  /** Notify without failing the request: a WhatsApp outage must not undo a decision. */
  async function notify(fn: () => Promise<void>, what: string) {
    try {
      await fn();
    } catch (e) {
      console.error(`[whatsapp] ${what} failed`, e);
    }
  }

  /** Apply a payment decision once (idempotent: only `awaiting` bookings change). */
  async function decide(id: string, decision: Decision, by: Decider): Promise<Booking> {
    const hit = (await readBookings()).find((x) => x.value.id === id);
    if (!hit) throw new HttpError(404, "not-found", "Booking not found");
    // Already decided — including an auto-confirm that happened first — is a no-op.
    if (hit.stored.status !== "awaiting") return hit.value;
    const updated: Booking = {
      ...hit.stored,
      status: decision === "confirm" ? "confirmed" : "denied",
      decidedBy: by,
      decidedAt: now().toISOString(),
    };
    await writeBooking(hit.rowNumber, updated);
    const wa = whatsapp;
    if (wa) {
      await notify(
        () => (decision === "confirm" ? wa.sendConfirmed(updated) : wa.sendDenied(updated)),
        `notify ${decision} ${id}`,
      );
    }
    return updated;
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
      await store.replaceAll(TABS.events, tabs.events);
      await store.replaceAll(TABS.maintenance, tabs.maintenance);
      return getConfig();
    },

    // ── Bookings ──
    async listBookings(caller: Caller): Promise<Booking[]> {
      const all = (await readBookings()).map((x) => x.value);
      if (caller.staff) return all;
      const mine = caller.customer?.phone;
      return all.map((b) => (mine && b.phone === mine ? forOwner(b) : redactBooking(b)));
    },

    /**
     * Customers **hold** a slot (status `held`, 10 minutes to upload the payment
     * screenshot). Staff create walk-ins that are confirmed straight away.
     */
    async createBooking(caller: Caller, input: NewBooking): Promise<Booking> {
      if (!caller.staff && !caller.customer) throw loginRequired();
      const [cfg, bookingRows] = await Promise.all([getConfig(), readBookings()]);
      const tables = Array.isArray(input.tables) ? [...new Set(input.tables)] : [];
      const { startMin, endMin } = input;
      const dateISO = str(input.dateISO, 10);
      if (!tables.length || !tables.every((t) => isInt(t) && t >= 1 && t <= cfg.tables)) {
        throw bad("Choose at least one valid table.");
      }
      if (!/^\d{4}-\d{2}-\d{2}$/.test(dateISO)) throw bad("Invalid date.");
      if (
        !isInt(startMin) || !isInt(endMin) || endMin <= startMin ||
        startMin % SLOT_MINUTES !== 0 || endMin % SLOT_MINUTES !== 0 ||
        startMin < cfg.openFrom * 60 || endMin > cfg.openTo * 60
      ) {
        throw bad("Invalid time range.");
      }
      const players = isInt(input.players) ? Math.min(Math.max(input.players, 1), 4) : 2;

      const t = now();
      const today = arenaToday(t);
      if (!caller.staff && (dateISO < today || dateISO > addDaysISO(today, 13))) {
        throw bad("That date can't be booked online.");
      }

      let phone: string, firstName: string, lastName: string;
      if (caller.staff) {
        phone = normalizePhone(str(input.phone));
        firstName = str(input.firstName);
        lastName = str(input.lastName);
      } else {
        ({ phone, firstName, lastName } = caller.customer!);
      }

      // Re-check availability (held/awaiting/confirmed all block) right before writing.
      const bookings = bookingRows.map((x) => x.value);
      const dow = weekdayOf(dateISO);
      const clash = tables.filter(
        (table) => !isTableAvailable({ config: cfg, bookings, table, dateISO, dow, startMin, endMin, now: t }),
      );
      if (clash.length) {
        throw new HttpError(409, "slot-taken", `Sorry — table ${clash.join(", ")} was just taken. Please pick another slot.`);
      }

      const computed = computeTotal(cfg, tables, startMin, (endMin - startMin) / SLOT_MINUTES, dow);
      const booking: Booking = {
        id: newId("b", t),
        phone,
        firstName,
        lastName,
        tables,
        dateISO,
        startMin,
        endMin,
        durLabel: str(input.durLabel, 40),
        players,
        total: caller.staff && isInt(input.total) ? input.total : computed,
        status: caller.staff ? "confirmed" : "held",
        createdAt: today,
      };
      if (caller.staff) {
        booking.baseTotal = computed;
        booking.decidedBy = "staff";
        const source = str(input.source, 40);
        if (source) booking.source = source;
      } else {
        booking.holdExpiresAt = holdExpiry(t);
      }
      await store.append(TABS.bookings, bookingToRow(booking));
      return booking;
    },

    /** Owner uploads the bank-transfer screenshot for a live hold → `awaiting` + staff notified. */
    async submitPayment(
      caller: Caller,
      id: string,
      file: { data: Uint8Array; contentType: string },
    ): Promise<Booking> {
      if (!caller.customer) throw loginRequired();
      const hit = (await readBookings()).find((x) => x.value.id === id);
      if (!hit) throw new HttpError(404, "not-found", "Booking not found");
      if (hit.value.phone !== caller.customer.phone) throw forbidden();
      if (hit.value.status === "expired") {
        throw new HttpError(409, "hold-expired", "Your 10-minute hold expired — please pick the slot again.");
      }
      if (hit.value.status !== "held") throw new HttpError(409, "not-held", "This booking isn't waiting for payment.");
      if (!/^image\/(jpeg|png|webp|heic|heif)$/.test(file.contentType)) {
        throw bad("Please upload a screenshot image (JPG, PNG, WebP or HEIC).");
      }
      if (file.data.byteLength > 5 * 1024 * 1024) throw bad("That image is too large (max 5 MB).");

      const key = screenshotKey(id);
      await needKV().putFile(key, file.data, file.contentType);
      const updated: Booking = {
        ...hit.stored,
        status: "awaiting",
        holdExpiresAt: undefined,
        submittedAt: now().toISOString(),
        screenshot: screenshotLink ? screenshotLink(id) : key,
      };
      await writeBooking(hit.rowNumber, updated);
      const wa = whatsapp;
      if (wa) await notify(() => wa.sendPaymentReview(updated, file), `payment review ${id}`);
      return forOwner(updated);
    },

    /** A staff tap on WhatsApp Confirm/Deny (webhook), or the staff portal. */
    decide,

    /** Staff-only access to a payment screenshot. */
    async getScreenshot(id: string) {
      const hit = (await readBookings()).find((x) => x.value.id === id);
      if (!hit?.stored.screenshot) return null;
      return needKV().getFile(screenshotKey(id));
    },

    /**
     * Persist the lazy timers (expired holds, auto-confirms) and send the
     * auto-confirm WhatsApps. Run every minute by the scheduled function.
     */
    async sweep(): Promise<{ expired: number; autoConfirmed: number }> {
      let expired = 0;
      let autoConfirmed = 0;
      for (const x of await readBookings()) {
        if (x.stored.status === x.value.status) continue;
        if (x.value.status === "expired") {
          await writeBooking(x.rowNumber, x.value);
          expired++;
        } else if (x.value.status === "confirmed" && x.stored.status === "awaiting") {
          await writeBooking(x.rowNumber, x.value);
          autoConfirmed++;
          const wa = whatsapp;
          if (wa) await notify(() => wa.sendConfirmed(x.value), `auto-confirm ${x.value.id}`);
        }
      }
      return { expired, autoConfirmed };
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
        // Held (unpaid) or confirmed upcoming bookings only; paid-but-pending
        // bookings go through staff (refunds are manual).
        const cancellable = hit.value.status === "held" || hit.value.status === "confirmed";
        if (!cancellable || hit.value.dateISO < arenaToday(now())) {
          throw forbidden("This booking can no longer be cancelled online.");
        }
        updated = { ...hit.value, status: "cancelled", cancelledBy: "user" };
      }
      await writeBooking(hit.rowNumber, updated);
      return caller.staff ? updated : forOwner(updated);
    },

    // ── Users ──
    async listUsers(caller: Caller): Promise<User[]> {
      if (!caller.staff) throw forbidden();
      return (await readCustomers()).map(({ value: c }) => ({
        firstName: c.firstName,
        lastName: c.lastName,
        phone: c.phone,
        password: null, // credentials never leave the server
        walkIn: c.walkIn,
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
        passwordHash: hit?.value.passwordHash ?? "",
        walkIn: hit ? hit.value.walkIn : true,
        createdAt: hit?.value.createdAt || arenaToday(now()),
        source: hit?.value.source ?? "",
      };
      if (hit) await store.update(TABS.customers, hit.rowNumber, customerToRow(record));
      else await store.append(TABS.customers, customerToRow(record));
      return { ...user, phone, password: null, walkIn: record.walkIn };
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

    // ── Customer login: WhatsApp one-time code ──
    async requestLoginCode(rawPhone: string, ip: string): Promise<LoginResult> {
      const phone = normalizePhone(str(rawPhone));
      if (!isWhatsAppMobile(phone)) return { ok: false, error: "invalid-phone" };
      const store_ = needKV();
      const wa = needWA();
      const t = now().getTime();

      // Rate limits: every message costs money.
      const limited = async (key: string, max: number, windowMs: number) => {
        const sends = ((await store_.getJSON<number[]>(key)) ?? []).filter((x) => x > t - windowMs);
        if (sends.length >= max) return true;
        await store_.setJSON(key, [...sends, t]);
        return false;
      };
      if ((await limited(`rate/phone/${phone}`, SENDS_PER_PHONE, 15 * 60_000)) ||
          (await limited(`rate/ip/${ip || "unknown"}`, SENDS_PER_IP, 60 * 60_000))) {
        return { ok: false, error: "rate-limited" };
      }

      const code = String(randomInt(0, 1_000_000)).padStart(6, "0");
      await store_.setJSON(`otp/${phone}`, { hash: codeHash(phone, code), exp: t + CODE_TTL_MS, attempts: 0 } satisfies CodeState);
      await wa.sendLoginCode(phone, code);
      return { ok: true, phone, ...(wa.mode === "outbox" ? { devCode: code } : {}) };
    },

    /** Check the code. Known customers get a session; new numbers must give a name. */
    async verifyLoginCode(rawPhone: string, rawCode: string): Promise<LoginResult> {
      const phone = normalizePhone(str(rawPhone));
      const code = str(rawCode, 10).replace(/\D/g, "");
      const store_ = needKV();
      const state = await store_.getJSON<CodeState>(`otp/${phone}`);
      if (!state || state.exp < now().getTime()) return { ok: false, error: "expired" };
      if (state.attempts >= CODE_MAX_ATTEMPTS) return { ok: false, error: "too-many-attempts" };
      if (!safeEqual(codeHash(phone, code), state.hash)) {
        await store_.setJSON(`otp/${phone}`, { ...state, attempts: state.attempts + 1 });
        return { ok: false, error: "bad-code" };
      }
      await store_.delete(`otp/${phone}`); // single use
      const hit = await findCustomer(phone);
      if (hit && (hit.value.firstName || hit.value.lastName)) {
        return { ok: true, phone, session: toSession(hit.value) };
      }
      return { ok: true, phone, needsName: true };
    },

    /**
     * Create the customer for a number that was just verified (the route checks
     * the signed "verified" cookie). An imported customer with exactly this name
     * and no phone yet is claimed instead of creating a duplicate.
     */
    async completeSignup(verifiedPhone: string, firstName: string, lastName: string): Promise<Session> {
      const phone = normalizePhone(verifiedPhone);
      const first = str(firstName, 60);
      const last = str(lastName, 60);
      if (!first || !last) throw bad("Please enter your first and last name.");
      const customers = await readCustomers();
      const byPhone = await findCustomer(phone, customers);
      const hit = byPhone ?? findByExactName(customers, first, last);
      const record: CustomerRecord = {
        phone,
        firstName: first,
        lastName: last,
        passwordHash: "",
        walkIn: false,
        createdAt: hit?.value.createdAt || arenaToday(now()),
        source: hit?.value.source ?? "",
      };
      if (hit) await store.update(TABS.customers, hit.rowNumber, customerToRow(record));
      else await store.append(TABS.customers, customerToRow(record));
      return toSession(record);
    },

    // ── Staff gate ──
    verifyStaffPass(pass: string): boolean {
      return !!staffPasscode && typeof pass === "string" && safeEqual(pass, staffPasscode);
    },
  };
}

export type Service = ReturnType<typeof createService>;

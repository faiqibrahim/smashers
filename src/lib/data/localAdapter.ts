/**
 * `localStorage`-backed implementation of {@link SmashersRepository}. Reproduces
 * the design's behavior (first-run seeding, plaintext login/register, session
 * role-wipe). Plaintext credentials are acceptable for this standalone/dev build
 * only — they move server-side in the REST adapter (docs/11-observations.md #3).
 *
 * Storage and clock are injectable so the adapter is SSR-safe and unit-testable.
 */

import type {
  Booking,
  Config,
  Registration,
  Session,
  User,
} from "@/types";
import { mergeConfig } from "@/lib/config";
import { todayISO } from "@/lib/date";
import { buildSeed } from "./seed";
import { eventOccurrences, registrationTotal } from "@/lib/events";
import { computeTotal } from "@/lib/pricing";
import { SLOT_MINUTES } from "@/lib/time";
import { defaultStorage } from "./memoryStorage";
import {
  STORAGE_KEYS as K,
  type AuthResult,
  type NewBooking,
  type NewRegistration,
  type NewUser,
  type Quote,
  type QuoteRequest,
  type ResetRequestResult,
  type SmashersRepository,
  type StorageLike,
} from "./types";

/** Disambiguates ids minted in the same millisecond (e.g. a double-click). */
function randomSuffix(): string {
  return Math.random().toString(36).slice(2, 8);
}

export interface LocalAdapterOptions {
  storage?: StorageLike;
  /** Clock, for deterministic ids / dates in tests. */
  now?: () => Date;
}

export function createLocalAdapter(
  opts: LocalAdapterOptions = {},
): SmashersRepository {
  const storage = opts.storage ?? defaultStorage();
  const now = opts.now ?? (() => new Date());

  function read<T>(key: string, fallback: T): T {
    try {
      const v = storage.getItem(key);
      return v == null ? fallback : (JSON.parse(v) as T);
    } catch {
      return fallback;
    }
  }
  function write(key: string, value: unknown): void {
    try {
      storage.setItem(key, JSON.stringify(value));
    } catch {
      /* ignore quota / serialization errors, as the design does */
    }
  }

  /** Seed users/bookings/config on first run (mirrors the design bootstrap). */
  function ensureSeed(): void {
    if (storage.getItem(K.users) == null) {
      const seed = buildSeed(todayISO(now()));
      write(K.users, seed.users);
      write(K.bookings, seed.bookings);
      if (storage.getItem(K.config) == null) write(K.config, seed.config);
      if (storage.getItem(K.regs) == null) write(K.regs, seed.regs);
    }
  }

  function readBookings(): Booking[] {
    ensureSeed();
    return read<Booking[]>(K.bookings, []);
  }
  function readUsers(): User[] {
    ensureSeed();
    return read<User[]>(K.users, []);
  }
  function readRegs(): Registration[] {
    ensureSeed();
    return read<Registration[]>(K.regs, []);
  }

  return {
    // ── Config ──
    async getConfig(): Promise<Config> {
      return mergeConfig(read<unknown>(K.config, null));
    },
    async saveConfig(config: Config): Promise<Config> {
      write(K.config, config);
      return config;
    },

    // ── Bookings ──
    async listBookings(): Promise<Booking[]> {
      return readBookings();
    },
    async createBooking(input: NewBooking): Promise<Booking> {
      // Same rule as the API: every booking needs a logged-in account (or staff).
      const session = read<Session | null>(K.session, null);
      const staff = read<boolean>(K.staffAuth, false);
      if (!staff && !session) throw new Error("Please log in or create an account to book.");
      const owner = session && !staff ? session : null;
      const { promoCode: _code, ...fields } = input;
      void _code; // demo mode has no deals
      const booking: Booking = {
        ...fields,
        ...(owner ? { phone: owner.phone, firstName: owner.firstName, lastName: owner.lastName } : {}),
        id: input.id ?? `b${now().getTime()}-${randomSuffix()}`,
        createdAt: input.createdAt ?? todayISO(now()),
      };
      const all = readBookings();
      all.push(booking);
      write(K.bookings, all);
      return booking;
    },
    async updateBooking(id: string, patch: Partial<Booking>): Promise<Booking> {
      const all = readBookings();
      const i = all.findIndex((b) => b.id === id);
      if (i < 0) throw new Error(`Booking not found: ${id}`);
      const updated = { ...all[i], ...patch, id };
      all[i] = updated;
      write(K.bookings, all);
      return updated;
    },

    // Demo mode has no deals / promo codes: the price is the plain rate.
    async quote(input: QuoteRequest): Promise<Quote> {
      const cfg = mergeConfig(read<unknown>(K.config, null));
      let base = 0;
      if (input.kind === "booking") {
        base = computeTotal(cfg, input.session, input.tables, (input.endMin - input.startMin) / SLOT_MINUTES);
      } else {
        const event = cfg.events.find((e) => e.id === input.eventId);
        base = event ? registrationTotal(event, input.dates.length) : 0;
      }
      const code = (input.promoCode ?? "").trim();
      return { base, discount: 0, total: base, label: "", codeStatus: code ? "invalid" : "none" };
    },

    // ── Users ──
    async listUsers(): Promise<User[]> {
      return readUsers();
    },
    async getUser(phone: string): Promise<User | null> {
      return readUsers().find((u) => u.phone === phone) ?? null;
    },
    async saveUser(user: User): Promise<User> {
      const all = readUsers();
      const i = all.findIndex((u) => u.phone === user.phone);
      if (i < 0) all.push(user);
      else all[i] = { ...all[i], ...user };
      write(K.users, all);
      return user;
    },

    async phoneRegistered(phone: string): Promise<boolean> {
      return readUsers().some((u) => u.phone === phone && u.password != null);
    },

    // ── Event registrations ──
    async listRegistrations(): Promise<Registration[]> {
      return readRegs();
    },
    async createRegistration(input: NewRegistration): Promise<Registration> {
      if (!read<Session | null>(K.session, null) && !read<boolean>(K.staffAuth, false)) {
        throw new Error("Log in to register for events");
      }
      // Bill like the API: fee × chosen days (only real upcoming event days).
      const event = mergeConfig(read<unknown>(K.config, null)).events.find((e) => e.id === input.eventName);
      const offered = event ? eventOccurrences(event, todayISO(now())) : [];
      const dates = [...new Set(input.dates ?? [])].filter((d) => offered.includes(d)).sort();
      if (!dates.length) throw new Error("Choose at least one day.");
      const { promoCode: _promo, ...regFields } = input;
      void _promo;
      const reg: Registration = {
        ...regFields,
        dates,
        total: event ? registrationTotal(event, dates.length) : 0,
        id: `r${now().getTime()}-${randomSuffix()}`,
        createdAt: todayISO(now()),
        status: input.status ?? "confirmed",
      };
      const all = readRegs();
      all.push(reg);
      write(K.regs, all);
      return reg;
    },
    async updateRegistration(
      id: string,
      patch: Partial<Registration>,
    ): Promise<Registration> {
      const all = readRegs();
      const i = all.findIndex((r) => r.id === id);
      if (i < 0) throw new Error(`Registration not found: ${id}`);
      const updated = { ...all[i], ...patch, id };
      all[i] = updated;
      write(K.regs, all);
      return updated;
    },

    // ── Customer auth + session ──
    async login(phone: string, password: string): Promise<AuthResult> {
      const user = readUsers().find((u) => u.phone === phone);
      if (!user) return { ok: false, session: null, error: "not-found" };
      if (user.password == null || user.password !== password) {
        return { ok: false, session: null, error: "bad-password" };
      }
      const session: Session = {
        role: "user",
        phone: user.phone,
        firstName: user.firstName,
        lastName: user.lastName,
      };
      write(K.session, session);
      return { ok: true, session };
    },
    async register(input: NewUser): Promise<AuthResult> {
      const all = readUsers();
      const existing = all.find((u) => u.phone === input.phone);
      // A real member already owns this phone → conflict. A walk-in (no
      // password) gets upgraded to a member in place.
      if (existing && existing.password != null) {
        return { ok: false, session: null, error: "exists" };
      }
      const user: User = {
        firstName: input.firstName,
        lastName: input.lastName,
        phone: input.phone,
        email: input.email,
        password: input.password,
      };
      if (existing) {
        const i = all.indexOf(existing);
        all[i] = user;
      } else {
        all.push(user);
      }
      write(K.users, all);
      const session: Session = {
        role: "user",
        phone: user.phone,
        firstName: user.firstName,
        lastName: user.lastName,
      };
      write(K.session, session);
      return { ok: true, session };
    },
    // Demo mode has no WhatsApp: the code is returned so the UI can show it.
    async requestPasswordReset(phone: string): Promise<ResetRequestResult> {
      const message = "If this number has an account, we've sent a 6-digit code to it on WhatsApp.";
      const user = readUsers().find((u) => u.phone === phone && u.password != null);
      if (!user) return { ok: true, message };
      const code = String(Math.floor(Math.random() * 1_000_000)).padStart(6, "0");
      const resets = read<Record<string, { code: string; exp: number; attempts: number }>>(K.resets, {});
      resets[phone] = { code, exp: now().getTime() + 10 * 60_000, attempts: 0 };
      write(K.resets, resets);
      return { ok: true, message, devCode: code };
    },
    async resetPassword(phone: string, code: string, password: string): Promise<AuthResult> {
      const resets = read<Record<string, { code: string; exp: number; attempts: number }>>(K.resets, {});
      const r = resets[phone];
      const fail: AuthResult = { ok: false, session: null, error: "bad-code" };
      if (!r || r.exp < now().getTime() || r.attempts >= 5) return fail;
      if (r.code !== code.trim()) {
        r.attempts += 1;
        write(K.resets, resets);
        return fail;
      }
      delete resets[phone];
      write(K.resets, resets);
      const all = readUsers();
      const i = all.findIndex((u) => u.phone === phone);
      if (i < 0) return fail;
      all[i] = { ...all[i], password };
      write(K.users, all);
      const u = all[i];
      const session: Session = { role: "user", phone: u.phone, firstName: u.firstName, lastName: u.lastName };
      write(K.session, session);
      return { ok: true, session };
    },

    async getSession(): Promise<Session | null> {
      const s = read<Session | null>(K.session, null);
      // The design wipes any non-customer session on load.
      if (s && s.role !== "user") {
        write(K.session, null);
        return null;
      }
      return s;
    },
    async setSession(session: Session | null): Promise<void> {
      write(K.session, session);
    },

    // ── Staff gate ──
    async verifyStaffPass(pass: string): Promise<boolean> {
      const cfg = mergeConfig(read<unknown>(K.config, null));
      return !!cfg.staffPass && pass === cfg.staffPass;
    },
    async getStaffAuth(): Promise<boolean> {
      return read<boolean>(K.staffAuth, false);
    },
    async setStaffAuth(unlocked: boolean): Promise<void> {
      write(K.staffAuth, unlocked);
    },
  };
}

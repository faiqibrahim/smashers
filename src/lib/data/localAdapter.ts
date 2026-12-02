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
import { APPROVAL_MINUTES, effectiveBooking, holdExpiry } from "@/lib/bookingStatus";
import { buildSeed } from "./seed";
import { defaultStorage } from "./memoryStorage";
import {
  STORAGE_KEYS as K,
  type LoginResult,
  type NewBooking,
  type NewRegistration,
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
  // Demo login state (in memory: a code is only valid until the page reloads).
  let pendingCode: { phone: string; code: string } | null = null;
  let verifiedPhone: string | null = null;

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
      const t = now();
      return readBookings().map((b) => effectiveBooking(b, t));
    },
    async createBooking(input: NewBooking): Promise<Booking> {
      // Same rule as the API: customers must be logged in; staff create confirmed walk-ins.
      const session = read<Session | null>(K.session, null);
      const staff = read<boolean>(K.staffAuth, false);
      if (!staff && !session) throw new Error("Please log in with your WhatsApp number first.");
      const t = now();
      const booking: Booking = {
        ...input,
        ...(staff ? {} : { phone: session!.phone, firstName: session!.firstName, lastName: session!.lastName }),
        id: input.id ?? `b${t.getTime()}-${randomSuffix()}`,
        createdAt: input.createdAt ?? todayISO(t),
        status: staff ? input.status : "held",
        ...(staff ? {} : { holdExpiresAt: holdExpiry(t) }),
      };
      const all = readBookings();
      all.push(booking);
      write(K.bookings, all);
      return booking;
    },
    async submitPayment(id: string, file: Blob): Promise<Booking> {
      const all = readBookings();
      const i = all.findIndex((b) => b.id === id);
      if (i < 0) throw new Error(`Booking not found: ${id}`);
      const current = effectiveBooking(all[i], now());
      if (current.status === "expired") throw new Error("Your 10-minute hold expired — please pick the slot again.");
      if (current.status !== "held") throw new Error("This booking isn't waiting for payment.");
      if (!file.type.startsWith("image/")) throw new Error("Please upload a screenshot image.");
      // Demo: there are no staff on WhatsApp, so backdate the submission so the
      // 15-minute auto-confirm lands ~20 seconds from now.
      const submittedAt = new Date(now().getTime() - APPROVAL_MINUTES * 60_000 + 20_000).toISOString();
      const updated: Booking = { ...all[i], status: "awaiting", holdExpiresAt: undefined, submittedAt, screenshot: "demo" };
      all[i] = updated;
      write(K.bookings, all);
      return updated;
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

    // ── Event registrations ──
    async listRegistrations(): Promise<Registration[]> {
      return readRegs();
    },
    async createRegistration(input: NewRegistration): Promise<Registration> {
      const reg: Registration = {
        ...input,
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
    // Demo login: the "WhatsApp" code is returned as `devCode` and shown on screen.
    async requestLoginCode(phone: string): Promise<LoginResult> {
      const p = phone.replace(/\D/g, "");
      if (!/^03\d{9}$/.test(p)) return { ok: false, error: "invalid-phone" };
      pendingCode = { phone: p, code: String(Math.floor(100000 + Math.random() * 900000)) };
      return { ok: true, phone: p, devCode: pendingCode.code };
    },
    async verifyLoginCode(phone: string, code: string): Promise<LoginResult> {
      const p = phone.replace(/\D/g, "");
      if (!pendingCode || pendingCode.phone !== p) return { ok: false, error: "expired" };
      if (code.replace(/\D/g, "") !== pendingCode.code) return { ok: false, error: "bad-code" };
      pendingCode = null;
      const user = readUsers().find((u) => u.phone === p);
      if (!user) {
        verifiedPhone = p;
        return { ok: true, phone: p, needsName: true };
      }
      const session: Session = { role: "user", phone: user.phone, firstName: user.firstName, lastName: user.lastName };
      write(K.session, session);
      return { ok: true, phone: p, session };
    },
    async completeSignup(firstName: string, lastName: string): Promise<LoginResult> {
      if (!verifiedPhone) return { ok: false, error: "expired" };
      const user: User = { firstName: firstName.trim(), lastName: lastName.trim(), phone: verifiedPhone, password: null };
      const all = readUsers();
      all.push(user);
      write(K.users, all);
      verifiedPhone = null;
      const session: Session = { role: "user", phone: user.phone, firstName: user.firstName, lastName: user.lastName };
      write(K.session, session);
      return { ok: true, phone: user.phone, session };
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
      return pass === cfg.staffPass;
    },
    async getStaffAuth(): Promise<boolean> {
      return read<boolean>(K.staffAuth, false);
    },
    async setStaffAuth(unlocked: boolean): Promise<void> {
      write(K.staffAuth, unlocked);
    },
  };
}

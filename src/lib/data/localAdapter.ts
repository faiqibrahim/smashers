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
  League,
  LeagueBoard,
  LeagueResult,
  Registration,
  Session,
  User,
} from "@/types";
import { buildLeagueBoard } from "@/lib/leagues";
import { mergeConfig } from "@/lib/config";
import { todayISO } from "@/lib/date";
import { APPROVAL_MINUTES, effectiveBooking, holdExpiry } from "@/lib/bookingStatus";
import { buildSeed } from "./seed";
import { eventOccurrences, registrationTotal } from "@/lib/events";
import { computeTotal } from "@/lib/pricing";
import { SLOT_MINUTES } from "@/lib/time";
import { defaultStorage } from "./memoryStorage";
import {
  STORAGE_KEYS as K,
  type BookingChange,
  type CodePurpose,
  type LoginResult,
  type NewBooking,
  type NewRegistration,
  type NewUser,
  type Profile,
  type ProfileResult,
  type ProfileUpdate,
  type Quote,
  type QuoteRequest,
  type SmashersRepository,
  type StorageLike,
} from "./types";

/** Demo profile pictures (phone → data URL), this browser only. */
const DEMO_PHOTOS = "smashers_demo_photos";

/** Demo leagues for the Leagues page without a backend (the real ones come from the sheet). */
const DEMO_LEAGUES: League[] = [
  { id: "rl-oct", name: "Ranking League — October", dateISO: "2026-10-18", note: "Singles · 16 players" },
  { id: "rl-nov", name: "Ranking League — November", dateISO: "2026-11-15", note: "Singles · 16 players" },
  { id: "rl-dec", name: "Ranking League — December", dateISO: "2026-12-13", note: "Singles · 12 players" },
];
const demoNames = ["Hamza Ali", "Ali Khan", "Usman Tariq", "Bilal Ahmed", "Saad Malik", "Omar Farooq", "Zain Raza", "Hassan Iqbal"];
const DEMO_RESULTS: LeagueResult[] = DEMO_LEAGUES.flatMap((l, li) =>
  demoNames.map((_, i) => {
    const player = demoNames[(i + li * 3) % demoNames.length];
    return { leagueId: l.id, position: i + 1, player, phone: "", points: [100, 80, 65, 50, 40, 30, 20, 10][i] };
  }),
);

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
  let pendingCode: { phone: string; code: string; purpose: CodePurpose } | null = null;
  let resetPhone: string | null = null;

  /** Check (and consume) the demo code; the error, or null when it's right. */
  function takeCode(phone: string, code: string, purpose: CodePurpose): LoginResult["error"] | null {
    if (!pendingCode || pendingCode.phone !== phone || pendingCode.purpose !== purpose) return "expired";
    if (code.replace(/\D/g, "") !== pendingCode.code) return "bad-code";
    pendingCode = null;
    return null;
  }
  const toSession = (u: User): Session => ({ role: "user", phone: u.phone, firstName: u.firstName, lastName: u.lastName });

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
        // Same lifecycle as the API: customers hold (10 min to pay); staff confirm directly.
        status: owner ? "held" : (input.status ?? "confirmed"),
        ...(owner ? { holdExpiresAt: holdExpiry(now()) } : {}),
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
      // Demo: no staff on WhatsApp, so backdate the submission so the 15-minute
      // auto-confirm lands ~20 seconds from now.
      const submittedAt = new Date(now().getTime() - APPROVAL_MINUTES * 60_000 + 20_000).toISOString();
      const updated: Booking = { ...all[i], status: "awaiting", holdExpiresAt: undefined, submittedAt, screenshot: "uploaded" };
      all[i] = updated;
      write(K.bookings, all);
      return updated;
    },
    // Demo: move it without the server's checks (the edit panel only offers free slots).
    async changeBooking(id: string, change: BookingChange): Promise<Booking> {
      const all = readBookings();
      const i = all.findIndex((b) => b.id === id);
      if (i < 0) throw new Error(`Booking not found: ${id}`);
      const b = all[i];
      const updated: Booking = {
        ...b,
        dateISO: change.dateISO,
        startMin: change.startMin,
        endMin: change.startMin + (b.endMin - b.startMin),
        tables: [...change.tables].sort((x, y) => x - y),
        changedAt: now().toISOString(),
      };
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

    // ── Event registrations ──
    async listRegistrations(): Promise<Registration[]> {
      // Demo: no staff on WhatsApp, so a paid registration is "approved" ~20 s after submitting.
      const t = now().getTime();
      return readRegs().map((r) =>
        r.status === "awaiting" && r.submittedAt && Date.parse(r.submittedAt) + 20_000 <= t
          ? { ...r, status: "confirmed" as const, decidedBy: "admin" as const }
          : r,
      );
    },
    async createRegistration(input: NewRegistration, file?: Blob): Promise<Registration> {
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
      const total = event ? registrationTotal(event, dates.length) : 0;
      const paid = total > 0 && !read<boolean>(K.staffAuth, false);
      if (paid && !file) throw new Error("Please attach your payment screenshot.");
      const reg: Registration = {
        ...regFields,
        dates,
        total,
        id: `r${now().getTime()}-${randomSuffix()}`,
        createdAt: todayISO(now()),
        status: paid ? "awaiting" : (input.status ?? "confirmed"),
        ...(paid ? { submittedAt: now().toISOString(), screenshot: "uploaded" } : {}),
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

    // ── Customer auth (demo): plaintext passwords in localStorage (demo only —
    // the API hashes them server-side); WhatsApp codes come back as `devCode`. ──
    async login(phone: string, password: string): Promise<LoginResult> {
      const p = phone.replace(/\D/g, "");
      const user = readUsers().find((u) => u.phone === p);
      if (user && !user.walkIn && !user.password) return { ok: false, error: "no-password" };
      if (!user?.password || user.password !== password) return { ok: false, error: "bad-login" };
      const session = toSession(user);
      write(K.session, session);
      return { ok: true, phone: p, session };
    },
    async phoneRegistered(phone: string): Promise<boolean> {
      const p = phone.replace(/\D/g, "");
      return readUsers().some((u) => u.phone === p && !u.walkIn);
    },
    async requestCode(phone: string, purpose: CodePurpose): Promise<LoginResult> {
      const p = phone.replace(/\D/g, "");
      if (!/^03\d{9}$/.test(p)) return { ok: false, error: "invalid-phone" };
      const registered = readUsers().some((u) => u.phone === p && !u.walkIn);
      if (purpose === "signup" && registered) return { ok: false, phone: p, error: "exists" };
      if (purpose === "reset" && !registered) return { ok: false, phone: p, error: "not-found" };
      pendingCode = { phone: p, code: String(Math.floor(100000 + Math.random() * 900000)), purpose };
      return { ok: true, phone: p, devCode: pendingCode.code };
    },
    async register(input: NewUser): Promise<LoginResult> {
      const p = input.phone.replace(/\D/g, "");
      if (readUsers().some((u) => u.phone === p && !u.walkIn)) return { ok: false, phone: p, error: "exists" };
      const err = takeCode(p, input.code, "signup");
      if (err) return { ok: false, phone: p, error: err };
      const user: User = {
        firstName: input.firstName.trim(),
        lastName: input.lastName.trim(),
        email: input.email.trim(),
        phone: p,
        password: input.password,
      };
      const all = readUsers();
      const i = all.findIndex((u) => u.phone === p);
      if (i < 0) all.push(user);
      else all[i] = { ...all[i], ...user, walkIn: false };
      write(K.users, all);
      const session = toSession(user);
      write(K.session, session);
      return { ok: true, phone: p, session };
    },
    async verifyResetCode(phone: string, code: string): Promise<LoginResult> {
      const p = phone.replace(/\D/g, "");
      const err = takeCode(p, code, "reset");
      if (err) return { ok: false, phone: p, error: err };
      resetPhone = p;
      return { ok: true, phone: p };
    },
    async resetPassword(password: string): Promise<LoginResult> {
      if (!resetPhone) return { ok: false, error: "expired" };
      const all = readUsers();
      const i = all.findIndex((u) => u.phone === resetPhone);
      if (i < 0) return { ok: false, error: "not-found" };
      all[i] = { ...all[i], password };
      write(K.users, all);
      resetPhone = null;
      const session = toSession(all[i]);
      write(K.session, session);
      return { ok: true, phone: all[i].phone, session };
    },

    // ── Profile (demo) ──
    async getProfile(): Promise<Profile | null> {
      const s = read<Session | null>(K.session, null);
      const u = s && readUsers().find((x) => x.phone === s.phone);
      const photo = s ? read<Record<string, string>>(DEMO_PHOTOS, {})[s.phone] : undefined;
      return u
        ? { phone: u.phone, firstName: u.firstName, lastName: u.lastName, email: u.email ?? "", memberSince: "", ...(photo ? { photo } : {}) }
        : null;
    },
    async uploadPhoto(file: Blob): Promise<Profile> {
      const s = read<Session | null>(K.session, null);
      if (!s) throw new Error("Please log in first.");
      // Demo: the picture stays in this browser (a data URL).
      const url = await new Promise<string>((resolve, reject) => {
        const r = new FileReader();
        r.onload = () => resolve(String(r.result));
        r.onerror = () => reject(new Error("Couldn't read that photo."));
        r.readAsDataURL(file);
      });
      write(DEMO_PHOTOS, { ...read<Record<string, string>>(DEMO_PHOTOS, {}), [s.phone]: url });
      return (await this.getProfile())!;
    },
    async removePhoto(): Promise<Profile> {
      const s = read<Session | null>(K.session, null);
      if (!s) throw new Error("Please log in first.");
      const all = read<Record<string, string>>(DEMO_PHOTOS, {});
      delete all[s.phone];
      write(DEMO_PHOTOS, all);
      return (await this.getProfile())!;
    },
    async getLeagues(): Promise<LeagueBoard> {
      const s = read<Session | null>(K.session, null);
      const photos = read<Record<string, string>>(DEMO_PHOTOS, {});
      return buildLeagueBoard(DEMO_LEAGUES, DEMO_RESULTS, (r) =>
        (r.phone && photos[r.phone]) || (s && r.player === `${s.firstName} ${s.lastName}` ? photos[s.phone] : undefined),
      );
    },
    async updateProfile(update: ProfileUpdate): Promise<ProfileResult> {
      const s = read<Session | null>(K.session, null);
      if (!s) throw new Error("Please log in first.");
      const firstName = update.firstName.trim();
      const lastName = update.lastName.trim();
      const email = update.email.trim().toLowerCase();
      if (!firstName || !lastName) throw new Error("Please enter your first and last name.");
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) throw new Error("Please enter a valid email address.");
      const all = readUsers();
      const i = all.findIndex((u) => u.phone === s.phone);
      if (i < 0) throw new Error("Account not found.");
      all[i] = { ...all[i], firstName, lastName, email };
      write(K.users, all);
      const session = toSession(all[i]);
      write(K.session, session);
      return { ok: true, session, profile: { phone: s.phone, firstName, lastName, email, memberSince: "" } };
    },
    async changePassword(current: string, next: string): Promise<ProfileResult> {
      const s = read<Session | null>(K.session, null);
      if (!s) throw new Error("Please log in first.");
      if (next.length < 6) throw new Error("Choose a password of at least 6 characters.");
      const all = readUsers();
      const i = all.findIndex((u) => u.phone === s.phone);
      if (i < 0 || !all[i].password || all[i].password !== current) return { ok: false, error: "bad-password" };
      all[i] = { ...all[i], password: next };
      write(K.users, all);
      return { ok: true };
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

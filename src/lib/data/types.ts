/**
 * The data-access seam. Both surfaces talk to the app **only** through
 * `SmashersRepository` — never `localStorage` or `fetch` directly (CLAUDE.md).
 * Today the `localAdapter` implements it over `localStorage`; later a
 * `restAdapter` implements the same interface over the API, and nothing in the
 * UI changes (docs/02-architecture.md, docs/10-port-plan.md Phase 2).
 *
 * Methods are async on purpose: the local adapter resolves immediately, but the
 * contract already matches a networked backend.
 */

import type {
  Booking,
  Config,
  Registration,
  Session,
  User,
} from "@/types";

/** A booking to create; the repository assigns `id` (and `createdAt` if absent). */
export type NewBooking = Omit<Booking, "id"> & { id?: string };

/** A registration to create; the repository assigns `id`, `createdAt`, `status`. */
export type NewRegistration = Omit<
  Registration,
  "id" | "createdAt" | "status"
> & { status?: Registration["status"] };

/** Result of the WhatsApp login steps (request code → verify → maybe sign up). */
export interface LoginResult {
  ok: boolean;
  /** Known customer → logged in. */
  session?: Session;
  /** Verified number with no customer record yet → ask for the name. */
  needsName?: boolean;
  phone?: string;
  error?: "invalid-phone" | "rate-limited" | "bad-code" | "expired" | "too-many-attempts";
  /** Dev/demo only: the code, so it can be shown on screen instead of sent. */
  devCode?: string;
}

export interface SmashersRepository {
  // ── Config (the staff-managed CMS) ──
  getConfig(): Promise<Config>;
  saveConfig(config: Config): Promise<Config>;

  // ── Bookings ──
  listBookings(): Promise<Booking[]>;
  createBooking(input: NewBooking): Promise<Booking>;
  /** Patch a booking (status change, edit, cancel). Throws if id is unknown. */
  updateBooking(id: string, patch: Partial<Booking>): Promise<Booking>;
  /** Upload the bank-transfer screenshot for a held booking → `awaiting`. */
  submitPayment(id: string, file: Blob): Promise<Booking>;

  // ── Users (identity = phone) ──
  listUsers(): Promise<User[]>;
  getUser(phone: string): Promise<User | null>;
  /** Upsert by phone (register, walk-in, staff edit). */
  saveUser(user: User): Promise<User>;

  // ── Event registrations ──
  listRegistrations(): Promise<Registration[]>;
  createRegistration(input: NewRegistration): Promise<Registration>;
  updateRegistration(
    id: string,
    patch: Partial<Registration>,
  ): Promise<Registration>;

  // ── Customer login (WhatsApp one-time code) + session ──
  /** Send a login code to a WhatsApp number. */
  requestLoginCode(phone: string): Promise<LoginResult>;
  /** Check the code: logs in a known customer, or returns `needsName`. */
  verifyLoginCode(phone: string, code: string): Promise<LoginResult>;
  /** Name step for a just-verified new number → logged in. */
  completeSignup(firstName: string, lastName: string): Promise<LoginResult>;
  getSession(): Promise<Session | null>;
  /** Only `null` (log out) is supported by every adapter. */
  setSession(session: Session | null): Promise<void>;

  // ── Staff passcode gate ──
  verifyStaffPass(pass: string): Promise<boolean>;
  getStaffAuth(): Promise<boolean>;
  setStaffAuth(unlocked: boolean): Promise<void>;
}

/** Minimal `localStorage`-shaped contract (so adapters are injectable/testable). */
export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

/** Canonical storage keys (design parity — docs/03-data-model.md). */
export const STORAGE_KEYS = {
  config: "smashers_config",
  bookings: "smashers_bookings",
  users: "smashers_users",
  regs: "smashers_regs",
  session: "smashers_session",
  staffAuth: "smashers_staff_auth",
} as const;

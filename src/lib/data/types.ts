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
export type NewBooking = Omit<Booking, "id"> & {
  id?: string;
  /** Promo code typed at checkout (the server decides the discount). */
  promoCode?: string;
};

/** A registration to create; the repository assigns `id`, `createdAt`, `status`. */
export type NewRegistration = Omit<
  Registration,
  "id" | "createdAt" | "status"
> & { status?: Registration["status"]; promoCode?: string };

/** Ask the server for the price of a booking or event registration (with discounts). */
export type QuoteRequest =
  | {
      kind: "booking";
      tables: number[];
      dateISO: string;
      startMin: number;
      endMin: number;
      session: string;
      promoCode?: string;
    }
  | { kind: "event"; eventId: string; dates: string[]; promoCode?: string };

export interface Quote {
  /** Price before discount, Rs. */
  base: number;
  /** Rs off (0 = none). */
  discount: number;
  total: number;
  /** e.g. "WELCOME10 · 10% off" ("" = no discount). */
  label: string;
  /** What happened to the promo code: none typed / applied / not valid here / a better discount won. */
  codeStatus: "none" | "applied" | "invalid" | "not-better";
}

/** Sign-up payload. */
export interface NewUser {
  firstName: string;
  lastName: string;
  phone: string;
  /** Required for new accounts (contact only — login stays phone + password). */
  email: string;
  password: string;
  /** "Keep me logged in": a 10-day login on this device; otherwise until the browser closes. */
  remember?: boolean;
}

export type AuthError = "not-found" | "bad-password" | "exists" | "bad-code";

/** Answer to a "forgot password" request — generic, so it never reveals whether a phone has an account. */
export interface ResetRequestResult {
  ok: boolean;
  message: string;
  /** Demo mode only (no WhatsApp): the code, shown on screen. */
  devCode?: string;
}

export interface AuthResult {
  ok: boolean;
  session: Session | null;
  error?: AuthError;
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

  /** Price with any discount the logged-in customer gets (deals, promo code, membership). */
  quote(input: QuoteRequest): Promise<Quote>;

  // ── Users (identity = phone) ──
  listUsers(): Promise<User[]>;
  getUser(phone: string): Promise<User | null>;
  /** Upsert by phone (register, walk-in, staff edit). */
  saveUser(user: User): Promise<User>;
  /** Whether any customer record owns this phone (guests must log in instead). */
  phoneRegistered(phone: string): Promise<boolean>;

  // ── Event registrations ──
  listRegistrations(): Promise<Registration[]>;
  createRegistration(input: NewRegistration): Promise<Registration>;
  updateRegistration(
    id: string,
    patch: Partial<Registration>,
  ): Promise<Registration>;

  // ── Customer auth + session ──
  /** `remember` = stay logged in on this device (10 days) instead of until the browser closes. */
  login(phone: string, password: string, remember?: boolean): Promise<AuthResult>;
  register(input: NewUser): Promise<AuthResult>;
  /** Send a 6-digit reset code by WhatsApp (if the phone has an account). */
  requestPasswordReset(phone: string): Promise<ResetRequestResult>;
  /** Check the code, set the new password and log in. */
  resetPassword(phone: string, code: string, password: string, remember?: boolean): Promise<AuthResult>;
  getSession(): Promise<Session | null>;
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
  resets: "smashers_resets",
  staffAuth: "smashers_staff_auth",
} as const;

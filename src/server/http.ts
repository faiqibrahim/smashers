/**
 * Glue between Next.js route handlers and the service: env config, the caller
 * (from signed httpOnly cookies), cookie issuing, and uniform JSON errors.
 * Server-only — never import from client components.
 */

import "server-only";
import { after, NextResponse, type NextRequest } from "next/server";
import type { Session } from "@/types";
import { createSheetsClient, createSheetsStore } from "./store";
import { createDriveClient, type DriveClient } from "./drive";
import { combinedPhotos, createAppPhotos, createDrivePhotos, type PhotoStore } from "./photos";
import { createSheetsLedger } from "./ledger";
import { createService, HttpError, type Caller, type Service } from "./service";
import { createHmac } from "node:crypto";
import { safeEqual, signToken, verifyToken } from "./crypto";
import { lazyKV } from "./storage";
import { createAlerter, errorText, type Alert } from "./alerts";
import { todayISO } from "@/lib/date";
import { createCloudWhatsApp, createOutboxWhatsApp, parseAdminNumbers, type WhatsApp } from "./whatsapp";

const CUSTOMER_COOKIE = "smashers_session";
const STAFF_COOKIE = "smashers_staff";
/** "Keep me logged in" (default on): a persistent 30-day cookie. */
const CUSTOMER_TTL = 60 * 60 * 24 * 30; // 30 days
/** Otherwise a browser-session cookie (gone when the browser closes), token valid ≤ 1 day. */
const CUSTOMER_SESSION_TTL = 60 * 60 * 24;
const STAFF_TTL = 60 * 60 * 12; // 12 hours
const RESET_COOKIE = "smashers_reset";
const RESET_TTL = 60 * 15; // a verified reset code unlocks the new-password step for 15 min

function env(name: string): string | undefined {
  const v = process.env[name];
  return v && v.trim() ? v : undefined;
}

let service: Service | null = null;
let alerter: Alert | null = null;

/**
 * Email alerts (server/alerts.ts): on only when RESEND_API_KEY + ALERT_EMAIL are
 * set — production context only in Netlify, so staging / previews / local stay quiet.
 * ALERT_EMAIL may list several addresses separated by commas; ALERT_FROM is
 * optional (a verified Resend sender; default onboarding@resend.dev, which only
 * delivers to the Resend account's own email).
 */
export function getAlert(): Alert {
  if (!alerter) {
    alerter = createAlerter({
      apiKey: env("RESEND_API_KEY"),
      to: env("ALERT_EMAIL"),
      from: env("ALERT_FROM"),
      kv: lazyKV(),
      site: siteUrl(),
      today: () => todayISO(new Date()),
    });
  }
  return alerter;
}

/** The configured service, or a 503 if the Sheets backend isn't configured. */
export function getService(): Service {
  if (service) return service;
  const sheetId = env("GOOGLE_SHEETS_ID");
  const clientEmail = env("GOOGLE_SERVICE_ACCOUNT_EMAIL");
  const privateKey = env("GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY");
  if (!sheetId || !clientEmail || !privateKey || !env("SESSION_SECRET")) {
    throw new HttpError(503, "backend-not-configured", "Backend is not configured");
  }
  const client = createSheetsClient({ sheetId, clientEmail, privateKey });
  const kv = lazyKV();
  service = createService({
    store: createSheetsStore(client),
    staffPasscode: env("STAFF_PASSCODE"),
    kv,
    whatsapp: whatsappFromEnv(kv),
    secret: env("SESSION_SECRET"),
    screenshotLink: (id) => `${siteUrl()}/api/bookings/${encodeURIComponent(id)}/screenshot?t=${screenshotToken(id)}`,
    // The books live in the same spreadsheet; posting is still off until the
    // owner sets Settings accountingSync = TRUE + accountingFrom.
    ledger: createSheetsLedger(client),
    // Post to the books after the response so bookings don't wait on it.
    defer: (task) => after(task),
    // Lets sheet cells name a photo by its file name in the shared Drive folder.
    photos: getDrive(),
    // Players' profile pictures: the club's Drive once the owner has given permission, else app storage.
    playerPhotos: playerPhotosFromEnv(kv),
    alert: getAlert(),
  });
  return service;
}

/**
 * Google Drive for profile pictures when the owner's one-time permission is set
 * (GOOGLE_DRIVE_CLIENT_ID / _CLIENT_SECRET / _REFRESH_TOKEN, optional
 * GOOGLE_DRIVE_PHOTOS_FOLDER — scripts/drive-auth.mts); otherwise app storage.
 * Older app-stored photos stay readable after the switch.
 */
function playerPhotosFromEnv(kv: ReturnType<typeof lazyKV>): PhotoStore {
  const app = createAppPhotos(kv);
  const clientId = env("GOOGLE_DRIVE_CLIENT_ID");
  const clientSecret = env("GOOGLE_DRIVE_CLIENT_SECRET");
  const refreshToken = env("GOOGLE_DRIVE_REFRESH_TOKEN");
  if (!clientId || !clientSecret || !refreshToken) return app;
  const drive = createDrivePhotos({ clientId, clientSecret, refreshToken, folderId: env("GOOGLE_DRIVE_PHOTOS_FOLDER") });
  return combinedPhotos(drive, [app]);
}

let drive: DriveClient | null = null;

/** Read-only Drive access for site photos (same service account as the sheet). */
export function getDrive(): DriveClient {
  if (drive) return drive;
  const clientEmail = env("GOOGLE_SERVICE_ACCOUNT_EMAIL");
  const privateKey = env("GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY");
  if (!clientEmail || !privateKey) throw new HttpError(503, "backend-not-configured", "Backend is not configured");
  drive = createDriveClient({ clientEmail, privateKey });
  return drive;
}

/** Real WhatsApp when Meta credentials are set; the dev outbox when DEV_OUTBOX=1; else none. */
function whatsappFromEnv(kv: ReturnType<typeof lazyKV>): WhatsApp | undefined {
  const token = env("WHATSAPP_TOKEN");
  const phoneNumberId = env("WHATSAPP_PHONE_NUMBER_ID");
  const adminNumbers = adminNumbersEnv();
  if (token && phoneNumberId && adminNumbers.length) {
    return createCloudWhatsApp({ token, phoneNumberId, adminNumbers, lang: env("WHATSAPP_TEMPLATE_LANG") });
  }
  if (devOutboxEnabled()) return createOutboxWhatsApp(kv, adminNumbers.length ? adminNumbers : undefined);
  return undefined;
}

/** Staff approver numbers (`WHATSAPP_ADMIN_NUMBERS`, comma-separated). */
function adminNumbersEnv(): string[] {
  return parseAdminNumbers(env("WHATSAPP_ADMIN_NUMBERS"));
}

/** The simulated WhatsApp outbox: local dev only, never with real credentials. */
export function devOutboxEnabled(): boolean {
  return env("DEV_OUTBOX") === "1" && !env("WHATSAPP_TOKEN");
}

export function whatsappEnv() {
  return { appSecret: env("WHATSAPP_APP_SECRET"), verifyToken: env("WHATSAPP_VERIFY_TOKEN"), adminNumbers: adminNumbersEnv() };
}

/** Public base URL (Netlify sets URL; local dev falls back to localhost). */
export function siteUrl(): string {
  return (env("URL") ?? "http://localhost:3000").replace(/\/$/, "");
}

/** Unguessable token for a staff screenshot link (HMAC of the booking id). */
export function screenshotToken(id: string): string {
  return createHmac("sha256", secret()).update(`screenshot:${id}`).digest("base64url");
}

export function validScreenshotToken(id: string, token: string | null): boolean {
  return !!token && safeEqual(token, screenshotToken(id));
}

/** Client IP for rate limiting (Netlify header first). */
export function clientIp(req: NextRequest): string {
  return (
    req.headers.get("x-nf-client-connection-ip") ??
    req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ??
    "unknown"
  );
}

function secret(): string {
  const s = env("SESSION_SECRET");
  if (!s) throw new HttpError(503, "backend-not-configured", "Backend is not configured");
  return s;
}

export function getCaller(req: NextRequest): Caller {
  const s = secret();
  const customer = verifyToken<Session>(req.cookies.get(CUSTOMER_COOKIE)?.value, s);
  const staff = verifyToken<{ staff: true }>(req.cookies.get(STAFF_COOKIE)?.value, s);
  return {
    customer: customer
      ? { role: "user", phone: customer.phone, firstName: customer.firstName, lastName: customer.lastName }
      : null,
    staff: !!staff?.staff,
  };
}

const cookieBase = {
  httpOnly: true,
  sameSite: "lax" as const,
  secure: process.env.NODE_ENV === "production",
  path: "/",
};

/**
 * Log the customer in with a signed httpOnly cookie.
 * `remember` = persistent for 30 days; otherwise a session cookie the browser
 * drops when it closes. `null` logs out.
 */
export function setCustomerCookie(res: NextResponse, session: Session | null, remember = false): NextResponse {
  if (!session) res.cookies.set(CUSTOMER_COOKIE, "", { ...cookieBase, maxAge: 0 });
  else if (remember)
    res.cookies.set(CUSTOMER_COOKIE, signToken(session, secret(), CUSTOMER_TTL), {
      ...cookieBase,
      maxAge: CUSTOMER_TTL,
    });
  else res.cookies.set(CUSTOMER_COOKIE, signToken(session, secret(), CUSTOMER_SESSION_TTL), cookieBase);
  return res;
}

/**
 * Re-issue the customer cookie with new session data (e.g. a changed name),
 * keeping the current cookie's expiry and kind (30-day "keep me logged in" or
 * browser-session).
 */
export function refreshCustomerCookie(req: NextRequest, res: NextResponse, session: Session): NextResponse {
  const s = secret();
  const old = verifyToken<Session & { exp: number }>(req.cookies.get(CUSTOMER_COOKIE)?.value, s);
  const left = old ? old.exp - Math.floor(Date.now() / 1000) : CUSTOMER_SESSION_TTL;
  if (left <= 0) return res;
  const persistent = left > CUSTOMER_SESSION_TTL;
  res.cookies.set(CUSTOMER_COOKIE, signToken(session, s, left), persistent ? { ...cookieBase, maxAge: left } : cookieBase);
  return res;
}

export function setStaffCookie(res: NextResponse, unlocked: boolean): NextResponse {
  if (!unlocked) res.cookies.set(STAFF_COOKIE, "", { ...cookieBase, maxAge: 0 });
  else
    res.cookies.set(STAFF_COOKIE, signToken({ staff: true }, secret(), STAFF_TTL), {
      ...cookieBase,
      maxAge: STAFF_TTL,
    });
  return res;
}

/** After a reset code is verified: remember the number for the new-password step. */
export function setResetCookie(res: NextResponse, phone: string | null): NextResponse {
  if (!phone) res.cookies.set(RESET_COOKIE, "", { ...cookieBase, maxAge: 0 });
  else res.cookies.set(RESET_COOKIE, signToken({ phone, reset: true }, secret(), RESET_TTL), { ...cookieBase, maxAge: RESET_TTL });
  return res;
}

export function getResetPhone(req: NextRequest): string | null {
  const t = verifyToken<{ phone: string; reset?: boolean }>(req.cookies.get(RESET_COOKIE)?.value, secret());
  return t?.reset ? t.phone : null;
}

export const json = (data: unknown, status = 200) =>
  NextResponse.json(data, { status, headers: { "cache-control": "no-store" } });

/** Read a JSON body or throw a 400. */
export async function body<T>(req: NextRequest): Promise<T> {
  try {
    return (await req.json()) as T;
  } catch {
    throw new HttpError(400, "bad-request", "Invalid JSON body");
  }
}

/** Wrap a handler: HttpErrors become JSON `{ error, message }`; others a logged 500. */
export function handle<A extends unknown[]>(fn: (...args: A) => Promise<Response>) {
  return async (...args: A): Promise<Response> => {
    try {
      return await fn(...args);
    } catch (e) {
      if (e instanceof HttpError) return json({ error: e.code, message: e.message }, e.status);
      console.error("[api]", e);
      // Something unexpected (the sheet not answering, a bug…): email the club after the response.
      const req = args[0] as { method?: string; nextUrl?: { pathname?: string } } | undefined;
      const where = req?.nextUrl?.pathname ? `${req.method ?? ""} ${req.nextUrl.pathname}`.trim() : "a page";
      try {
        after(() => getAlert()("Server error — a customer saw \"Something went wrong\"", `${where}: ${errorText(e)}`));
      } catch {
        // Outside a request (tests): nothing to send.
      }
      return json({ error: "server-error", message: "Something went wrong. Please try again." }, 500);
    }
  };
}

/**
 * `SmashersRepository` over the Next.js API (`/api/*`), which is backed by the
 * Google Sheets store (docs/13-sheets-schema.md). Sessions live in httpOnly
 * cookies set by the server, so nothing credential-like touches the browser.
 * Failed requests throw an `ApiError` carrying the server's user-facing message.
 */

import type { Booking, Config, Registration, Session, User } from "@/types";
import type {
  LoginResult,
  NewBooking,
  NewRegistration,
  NewUser,
  Quote,
  QuoteRequest,
  SmashersRepository,
} from "./types";

export class ApiError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
    /** The parsed response body, when there was one. */
    public body?: unknown,
  ) {
    super(message);
  }
}

async function call<T>(path: string, init: RequestInit = {}): Promise<T> {
  const res = await fetch(`/api${path}`, {
    ...init,
    // FormData (screenshot upload) sets its own multipart content-type.
    headers: typeof init.body === "string" ? { "content-type": "application/json" } : undefined,
    credentials: "same-origin",
    cache: "no-store",
  });
  const data = (await res.json().catch(() => null)) as
    | (T & { error?: string; message?: string })
    | null;
  if (!res.ok) {
    throw new ApiError(
      res.status,
      data?.error ?? "error",
      data?.message ?? "Something went wrong. Please try again.",
      data,
    );
  }
  return data as T;
}

/** Login steps return their result body even on 400/429 (bad code, rate limit) so the UI can be precise. */
async function loginCall(path: string, data: unknown): Promise<LoginResult> {
  try {
    return await call<LoginResult>(path, send("POST", data));
  } catch (e) {
    if (e instanceof ApiError && (e.status === 400 || e.status === 429) && e.body) return e.body as LoginResult;
    throw e;
  }
}

const send = (method: string, data?: unknown): RequestInit => ({
  method,
  body: data === undefined ? undefined : JSON.stringify(data),
});

export function createRestAdapter(): SmashersRepository {
  return {
    getConfig: () => call<Config>("/config"),
    saveConfig: (config) => call<Config>("/config", send("PUT", config)),

    listBookings: () => call<Booking[]>("/bookings"),
    createBooking: (input: NewBooking) => call<Booking>("/bookings", send("POST", input)),
    updateBooking: (id, patch) =>
      call<Booking>(`/bookings/${encodeURIComponent(id)}`, send("PATCH", patch)),
    async submitPayment(id, file) {
      const form = new FormData();
      form.append("file", file);
      return call<Booking>(`/bookings/${encodeURIComponent(id)}/payment`, { method: "POST", body: form });
    },

    quote: (input: QuoteRequest) => call<Quote>("/quote", send("POST", input)),

    listUsers: () => call<User[]>("/users"),
    async getUser(phone) {
      const users = await call<User[]>("/users");
      return users.find((u) => u.phone === phone) ?? null;
    },
    saveUser: (user) => call<User>("/users", send("PUT", user)),

    listRegistrations: () => call<Registration[]>("/registrations"),
    createRegistration: (input: NewRegistration) =>
      call<Registration>("/registrations", send("POST", input)),
    updateRegistration: (id, patch) =>
      call<Registration>(`/registrations/${encodeURIComponent(id)}`, send("PATCH", patch)),

    requestLoginCode: (phone) => loginCall("/auth/code", { phone }),
    verifyLoginCode: (phone, code, remember = true) => loginCall("/auth/verify", { phone, code, remember }),
    completeSignup: (input: NewUser, remember = true) => loginCall("/auth/signup", { ...input, remember }),
    getSession: () => call<Session | null>("/auth/session"),
    async setSession(session) {
      // Sessions are minted server-side by the WhatsApp-code login; only logout is client-driven.
      if (session) throw new Error("setSession(session) is not supported by the API adapter");
      await call("/auth/session", send("DELETE"));
    },

    async verifyStaffPass(pass) {
      try {
        // On success the server also sets the staff cookie.
        return (await call<{ unlocked: boolean }>("/staff/session", send("POST", { pass }))).unlocked;
      } catch (e) {
        if (e instanceof ApiError && e.status === 401) return false;
        throw e;
      }
    },
    async getStaffAuth() {
      return (await call<{ unlocked: boolean }>("/staff/session")).unlocked;
    },
    async setStaffAuth(unlocked) {
      if (!unlocked) await call("/staff/session", send("DELETE"));
      // unlocking happens in verifyStaffPass (server-set cookie)
    },
  };
}

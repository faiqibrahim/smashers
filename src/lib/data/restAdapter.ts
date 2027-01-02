/**
 * `SmashersRepository` over the Next.js API (`/api/*`), which is backed by the
 * Google Sheets store (docs/13-sheets-schema.md). Sessions live in httpOnly
 * cookies set by the server, so nothing credential-like touches the browser.
 * Failed requests throw an `ApiError` carrying the server's user-facing message.
 */

import type { Booking, Config, LeagueBoard, Registration, Session, User } from "@/types";
import type {
  LoginResult,
  NewBooking,
  NewRegistration,
  NewUser,
  Profile,
  ProfileResult,
  ProfileUpdate,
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

/** When the host (not our API) answers — e.g. an upload too large or a timeout — say what happened. */
function fallbackMessage(status: number): string {
  if (status === 413) return "That file is too large. Please upload a smaller screenshot (under 4 MB).";
  if (status === 502 || status === 504) {
    return "The server took too long to answer. Check My bookings before trying again — it may have gone through.";
  }
  return "Something went wrong. Please try again.";
}

/** No answer at all (no internet, weak signal): a clear message instead of "Something went wrong" (client, 2027-01-02). */
export const OFFLINE_CODE = "offline";
function offlineError(method: string): ApiError {
  const write = method !== "GET";
  return new ApiError(
    0,
    OFFLINE_CODE,
    write
      ? "No internet connection — check your signal and try again. If you were booking or paying, check My bookings first: it may have gone through."
      : "No internet connection — check your signal and try again.",
  );
}

async function call<T>(path: string, init: RequestInit = {}): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`/api${path}`, {
      ...init,
      // FormData (screenshot upload) sets its own multipart content-type.
      headers: typeof init.body === "string" ? { "content-type": "application/json" } : undefined,
      credentials: "same-origin",
      cache: "no-store",
    });
  } catch {
    throw offlineError((init.method ?? "GET").toUpperCase());
  }
  const data = (await res.json().catch(() => null)) as
    | (T & { error?: string; message?: string })
    | null;
  if (!res.ok) {
    throw new ApiError(res.status, data?.error ?? "error", data?.message ?? fallbackMessage(res.status), data);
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

    changeBooking: (id, change) =>
      call<Booking>(`/bookings/${encodeURIComponent(id)}/change`, send("POST", change)),

    quote: (input: QuoteRequest) => call<Quote>("/quote", send("POST", input)),

    listUsers: () => call<User[]>("/users"),
    async getUser(phone) {
      const users = await call<User[]>("/users");
      return users.find((u) => u.phone === phone) ?? null;
    },
    saveUser: (user) => call<User>("/users", send("PUT", user)),

    listRegistrations: () => call<Registration[]>("/registrations"),
    async createRegistration(input: NewRegistration, file?: Blob) {
      if (!file) return call<Registration>("/registrations", send("POST", input));
      const form = new FormData();
      form.append("data", JSON.stringify(input));
      form.append("file", file);
      return call<Registration>("/registrations", { method: "POST", body: form });
    },
    updateRegistration: (id, patch) =>
      call<Registration>(`/registrations/${encodeURIComponent(id)}`, send("PATCH", patch)),

    login: (phone, password, remember = true) => loginCall("/auth/login", { phone, password, remember }),
    async phoneRegistered(phone) {
      return (await call<{ exists: boolean }>(`/users/exists?phone=${encodeURIComponent(phone)}`)).exists;
    },
    requestCode: (phone, purpose) => loginCall("/auth/code", { phone, purpose }),
    register: (input: NewUser, remember = true) => loginCall("/auth/signup", { ...input, remember }),
    verifyResetCode: (phone, code) => loginCall("/auth/verify", { phone, code }),
    resetPassword: (password, remember = true) => loginCall("/auth/reset", { password, remember }),
    getSession: () => call<Session | null>("/auth/session"),
    getProfile: () => call<Profile | null>("/users/me"),
    updateProfile: (update: ProfileUpdate) => call<ProfileResult>("/users/me", send("PATCH", update)),
    changePassword: (current, next) => call<ProfileResult>("/auth/password", send("POST", { current, next })),
    async uploadPhoto(file) {
      const form = new FormData();
      form.append("file", file);
      return call<Profile>("/users/me/photo", { method: "POST", body: form });
    },
    removePhoto: () => call<Profile>("/users/me/photo", send("DELETE")),
    getLeagues: () => call<LeagueBoard>("/leagues"),
    async setSession(session) {
      // Sessions are minted server-side (login / sign-up / reset); only logout is client-driven.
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

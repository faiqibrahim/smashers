/**
 * Small login conveniences for the browser. Login is phone + password; the
 * session is a signed httpOnly cookie set by the server (the password is never
 * stored here). With "Keep me logged in" ticked we remember the phone number on
 * this device so the login form is pre-filled.
 */

const PHONE_KEY = "smashers_login_phone";

function storage(): Storage | null {
  try {
    return typeof window !== "undefined" ? window.localStorage : null;
  } catch {
    return null;
  }
}

/** The phone number remembered on this device ("" = none). */
export function rememberedPhone(): string {
  return storage()?.getItem(PHONE_KEY) ?? "";
}

/** Remember (or forget, with `null`) the phone number for the next login. */
export function setRememberedPhone(phone: string | null): void {
  const s = storage();
  if (!s) return;
  if (phone) s.setItem(PHONE_KEY, phone);
  else s.removeItem(PHONE_KEY);
}

/** After logging out: don't sign back in automatically without the user choosing to. */
export async function afterLogout(): Promise<void> {
  try {
    await navigator.credentials?.preventSilentAccess?.();
  } catch {
    /* ignore */
  }
}

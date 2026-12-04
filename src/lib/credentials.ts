/**
 * "Keep me logged in" helpers for the browser. The site never stores a password
 * itself: passwords go to the **browser's password manager** (Credential
 * Management API where supported — Chrome / Edge / Android), which fills them
 * back in on the next login. With "Keep me logged in" ticked we also remember
 * the phone number on this device so the login form is pre-filled even where
 * the API isn't available (Safari / Firefox rely on their own autofill).
 * The login itself is a signed httpOnly cookie set by the server.
 */

const PHONE_KEY = "smashers_login_phone";

type PasswordCredentialCtor = new (data: { id: string; password: string; name?: string }) => Credential;
interface PasswordLike {
  id: string;
  password?: string;
  type: string;
}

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

function passwordCredentialCtor(): PasswordCredentialCtor | null {
  if (typeof window === "undefined" || !navigator.credentials) return null;
  return (window as unknown as { PasswordCredential?: PasswordCredentialCtor }).PasswordCredential ?? null;
}

/** Offer the login to the browser's password manager (it asks the user to save). */
export async function saveToPasswordManager(phone: string, password: string, name: string): Promise<void> {
  const Ctor = passwordCredentialCtor();
  if (!Ctor) return;
  try {
    await navigator.credentials.store(new Ctor({ id: phone, password, name }));
  } catch {
    // Not available here (e.g. insecure context) — the form's autocomplete still works.
  }
}

/** A login saved in the browser's password manager, if the browser can hand it over. */
export async function savedLogin(): Promise<{ phone: string; password: string } | null> {
  if (!passwordCredentialCtor()) return null;
  try {
    const cred = (await navigator.credentials.get({
      password: true,
      mediation: "optional",
    } as CredentialRequestOptions)) as PasswordLike | null;
    return cred?.type === "password" && cred.password ? { phone: cred.id, password: cred.password } : null;
  } catch {
    return null;
  }
}

/** After logging out: don't sign back in automatically without the user choosing to. */
export async function afterLogout(): Promise<void> {
  try {
    await navigator.credentials?.preventSilentAccess?.();
  } catch {
    /* ignore */
  }
}

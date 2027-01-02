"use client";

import { useState } from "react";
import { rememberedPhone, setRememberedPhone } from "@/lib/credentials";
import { useLogin, useRegister, useRequestCode, useResetPassword, useVerifyResetCode } from "@/lib/hooks";
import { getRepository, type LoginResult } from "@/lib/data";
import { DATA_BACKEND } from "@/lib/data";
import { useToast } from "@/components/ui";
import { ModalShell, ModalError, modalInputClass } from "./ModalShell";
import { Logo } from "../Logo";

type Tab = "login" | "register" | "forgot";
/** Sign-up: the form, then the WhatsApp code. Forgot: phone → code → new password. */
type Step = "form" | "code" | "password";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const MIN_PASSWORD = 6;
const digits = (v: string) => v.replace(/\D/g, "");

const ERRORS: Record<NonNullable<LoginResult["error"]>, string> = {
  "invalid-phone": "Enter a Pakistani WhatsApp mobile number, e.g. 0300 1234567.",
  "rate-limited": "Too many attempts from your network — please wait a while (up to an hour) and try again.",
  busy: "Sign-up codes are busy right now — please try again later, or WhatsApp us.",
  "bad-code": "That code isn't right. Check the WhatsApp message and try again.",
  expired: "That code has expired — request a new one.",
  "too-many-attempts": "Too many wrong attempts — request a new code.",
  exists: "This number is already registered — log in instead (or use Forgot password).",
  "not-found": "No account uses this number — sign up instead.",
  "bad-login": "Wrong number or password.",
  "no-password": "This account has no password yet — use “Forgot password?” to set one.",
};

const failText = (e: unknown) => (e instanceof Error ? e.message : "Something went wrong. Please try again.");

/**
 * Log in / sign up / forgot password. Login = phone + password. A WhatsApp
 * code is only used to prove the number at sign-up and to reset a password
 * (docs/14-whatsapp-booking.md). Sign-up keeps the production form (first and
 * last name, phone, email, password) plus Confirm password. In demo/dev the
 * code is shown on screen instead of sent.
 */
export function AuthModal({
  open,
  initialTab,
  onClose,
}: {
  open: boolean;
  initialTab: "login" | "register" | "forgot";
  onClose: () => void;
}) {
  const { toast } = useToast();
  const login = useLogin();
  const requestCode = useRequestCode();
  const register = useRegister();
  const verifyReset = useVerifyResetCode();
  const resetPassword = useResetPassword();

  const [tab, setTab] = useState<Tab>(initialTab);
  const [step, setStep] = useState<Step>("form");
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [code, setCode] = useState("");
  const [devCode, setDevCode] = useState<string | null>(null);
  /** Sign-up: the typed number already has an account (checked when the field loses focus). */
  const [phoneTaken, setPhoneTaken] = useState(false);
  // "Keep me logged in" (default on): a 30-day login cookie.
  const [remember, setRemember] = useState(true);
  const [err, setErr] = useState("");

  const clearSecrets = () => {
    setPassword("");
    setConfirm("");
    setCode("");
    setDevCode(null);
  };

  const switchTab = (t: Tab) => {
    setTab(t);
    setStep("form");
    setErr("");
    setPhoneTaken(false);
    clearSecrets();
  };

  // Start over on the closed→open edge ("adjust state during render", no effect).
  const [wasOpen, setWasOpen] = useState(open);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) {
      switchTab(initialTab);
      const saved = rememberedPhone();
      if (saved && !phone) setPhone(saved);
    }
  }

  const done = (name: string, message: string) => {
    setRememberedPhone(remember ? digits(phone) : null);
    toast(message.replace("{name}", name), "success");
    setFirstName("");
    setLastName("");
    setEmail("");
    clearSecrets();
    onClose();
  };

  /** Shared guard for a new password + its confirmation. */
  const passwordProblem = () => {
    if (password.length < MIN_PASSWORD) return `Choose a password of at least ${MIN_PASSWORD} characters.`;
    if (password !== confirm) return "The passwords don't match.";
    return "";
  };

  // ── Log in ──
  const doLogin = async () => {
    setErr("");
    if (!phone.trim() || !password) return setErr("Enter your phone number and password.");
    const res = await login.mutateAsync({ phone: digits(phone), password, remember }).catch((e) => {
      setErr(failText(e));
      return null;
    });
    if (!res) return;
    if (!res.ok || !res.session) return setErr(ERRORS[res.error ?? "bad-login"]);
    done(res.session.firstName, "Welcome back, {name}!");
  };

  // ── Sign up ──
  const checkPhoneTaken = async () => {
    const p = digits(phone);
    if (tab !== "register" || !/^03\d{9}$/.test(p)) return setPhoneTaken(false);
    setPhoneTaken(await getRepository().phoneRegistered(p).catch(() => false));
  };

  const sendCode = async (purpose: "signup" | "reset") => {
    setErr("");
    const res = await requestCode.mutateAsync({ phone: digits(phone), purpose }).catch((e) => {
      setErr(failText(e));
      return null;
    });
    if (!res) return false;
    if (!res.ok) {
      if (res.error === "exists") setPhoneTaken(true);
      else setErr(ERRORS[res.error ?? "invalid-phone"]);
      return false;
    }
    setDevCode(res.devCode ?? null);
    setCode("");
    setStep("code");
    return true;
  };

  const startSignup = async () => {
    setErr("");
    if (!firstName.trim() || !lastName.trim() || !phone.trim() || !email.trim() || !password || !confirm) {
      return setErr("Please fill in every field.");
    }
    if (!/^03\d{9}$/.test(digits(phone))) return setErr(ERRORS["invalid-phone"]);
    if (phoneTaken) return; // the note under the phone field already says so
    if (!EMAIL_RE.test(email.trim())) return setErr("Please enter a valid email address.");
    const pw = passwordProblem();
    if (pw) return setErr(pw);
    await sendCode("signup");
  };

  const finishSignup = async () => {
    setErr("");
    if (code.length !== 6) return setErr("Enter the 6-digit code from WhatsApp.");
    const res = await register
      .mutateAsync({
        firstName: firstName.trim(),
        lastName: lastName.trim(),
        phone: digits(phone),
        email: email.trim(),
        password,
        code,
        remember,
      })
      .catch((e) => {
        setErr(failText(e));
        return null;
      });
    if (!res) return;
    if (!res.ok || !res.session) {
      if (res.error === "exists") {
        // Back to the form, where the note under the phone field explains it.
        setPhoneTaken(true);
        setStep("form");
        return;
      }
      return setErr(ERRORS[res.error ?? "bad-code"]);
    }
    done(res.session.firstName, "Account created — welcome to Smashers, {name}!");
  };

  // ── Forgot password ──
  const checkResetCode = async () => {
    setErr("");
    if (code.length !== 6) return setErr("Enter the 6-digit code from WhatsApp.");
    const res = await verifyReset.mutateAsync({ phone: digits(phone), code }).catch((e) => {
      setErr(failText(e));
      return null;
    });
    if (!res) return;
    if (!res.ok) return setErr(ERRORS[res.error ?? "bad-code"]);
    setPassword("");
    setConfirm("");
    setStep("password");
  };

  const saveNewPassword = async () => {
    setErr("");
    const pw = passwordProblem();
    if (pw) return setErr(pw);
    const res = await resetPassword.mutateAsync({ password, remember }).catch((e) => {
      setErr(failText(e));
      return null;
    });
    if (!res) return;
    if (!res.ok || !res.session) return setErr(ERRORS[res.error ?? "expired"]);
    done(res.session.firstName, "Password updated — welcome back, {name}!");
  };

  const submit = () => {
    if (tab === "login") return doLogin();
    if (tab === "register") return step === "form" ? startSignup() : finishSignup();
    if (step === "form") return sendCode("reset");
    return step === "code" ? checkResetCode() : saveNewPassword();
  };

  const pending =
    login.isPending || requestCode.isPending || register.isPending || verifyReset.isPending || resetPassword.isPending;

  const phoneInput = (opts: { placeholder: string; readOnly?: boolean; onBlur?: () => void }) => (
    <input
      data-testid="auth-phone"
      value={phone}
      onChange={(e) => {
        setPhone(e.target.value);
        setPhoneTaken(false);
      }}
      onBlur={opts.onBlur}
      placeholder={opts.placeholder}
      name="username"
      type="tel"
      inputMode="tel"
      // "username" lets the browser's password manager save + fill this login.
      autoComplete="username"
      readOnly={opts.readOnly}
      className={`${modalInputClass} ${opts.readOnly ? "opacity-70" : ""}`}
    />
  );

  const passwordInputs = (label: string) => (
    <>
      <input
        data-testid="auth-password"
        name="password"
        value={password}
        onChange={(e) => setPassword(e.target.value)}
        type="password"
        placeholder={label}
        autoComplete="new-password"
        className={modalInputClass}
      />
      <input
        data-testid="auth-confirm"
        value={confirm}
        onChange={(e) => setConfirm(e.target.value)}
        type="password"
        placeholder="Confirm password"
        autoComplete="new-password"
        className={modalInputClass}
      />
      <div className="-mt-1 text-[11.5px] text-[#85858d]">At least {MIN_PASSWORD} characters.</div>
    </>
  );

  const codeInput = (
    <>
      <p className="text-[13.5px] leading-[1.5] text-[#9d9da6]">
        We sent a 6-digit code to <span className="font-semibold text-[#f4f4f6]">{digits(phone)}</span> on WhatsApp.
      </p>
      {devCode && (
        <div
          data-testid="auth-dev-code"
          className="rounded-[11px] border border-dashed border-white/15 px-3.5 py-2.5 font-mono text-[12px] text-[#9d9da6]"
        >
          DEMO — no WhatsApp is sent. Your code: <span className="font-bold text-[var(--orange-2)]">{devCode}</span>
        </div>
      )}
      <input
        data-testid="auth-code"
        value={code}
        onChange={(e) => setCode(digits(e.target.value).slice(0, 6))}
        placeholder="6-digit code"
        autoComplete="one-time-code"
        inputMode="numeric"
        className={`${modalInputClass} text-center font-mono text-lg tracking-[0.4em]`}
      />
    </>
  );

  const linkClass =
    "font-mono text-[11px] tracking-[0.06em] text-[#9d9da6] underline transition-colors hover:text-[var(--orange-2)]";

  return (
    <ModalShell open={open} onClose={onClose} testId="auth-modal">
      <Logo height={44} className="-ml-1 mb-5" />

      {tab === "forgot" ? (
        <h3 className="mb-3 font-display text-[26px] uppercase">Reset password</h3>
      ) : (
        <div className="mb-[22px] flex gap-1.5 rounded-[11px] bg-white/[0.04] p-1">
          <TabButton testId="auth-tab-login" active={tab === "login"} onClick={() => switchTab("login")}>
            Log in
          </TabButton>
          <TabButton testId="auth-tab-register" active={tab === "register"} onClick={() => switchTab("register")}>
            Sign up
          </TabButton>
        </div>
      )}

      <form
        key={`${tab}-${step}`}
        className="flex animate-[sm-appear_0.24s_ease-out] flex-col gap-3 motion-reduce:animate-none"
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
      >
        {tab === "login" && (
          <>
            {phoneInput({ placeholder: "Phone number" })}
            <input
              data-testid="auth-password"
              name="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              type="password"
              placeholder="Password"
              autoComplete="current-password"
              className={modalInputClass}
            />
            <RememberMe checked={remember} onChange={setRemember} />
            <SubmitButton testId="auth-submit" pending={pending}>
              Log in
            </SubmitButton>
            <button type="button" data-testid="auth-forgot" onClick={() => switchTab("forgot")} className={`self-center ${linkClass}`}>
              Forgot password?
            </button>
          </>
        )}

        {tab === "register" && step === "form" && (
          <>
            <div className="flex gap-2.5">
              <input
                data-testid="auth-first"
                value={firstName}
                onChange={(e) => setFirstName(e.target.value)}
                placeholder="First name"
                autoComplete="given-name"
                className={modalInputClass}
              />
              <input
                data-testid="auth-last"
                value={lastName}
                onChange={(e) => setLastName(e.target.value)}
                placeholder="Last name"
                autoComplete="family-name"
                className={modalInputClass}
              />
            </div>
            {phoneInput({ placeholder: "Phone number (WhatsApp)", onBlur: () => void checkPhoneTaken() })}
            {phoneTaken && (
              <div data-testid="auth-phone-taken" className="-mt-1 text-[12.5px] text-[#ffb3a7]">
                This number is already registered.{" "}
                <button type="button" onClick={() => switchTab("login")} className="underline">
                  Log in
                </button>{" "}
                or{" "}
                <button type="button" onClick={() => switchTab("forgot")} className="underline">
                  reset the password
                </button>
                .
              </div>
            )}
            <input
              data-testid="auth-email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              type="email"
              placeholder="Email"
              autoComplete="email"
              className={modalInputClass}
            />
            {passwordInputs("Create a password")}
            <RememberMe checked={remember} onChange={setRemember} />
            <SubmitButton testId="auth-submit" pending={pending}>
              Create account
            </SubmitButton>
            <p className="text-center text-[11.5px] text-[#85858d]">We&apos;ll send a code to your WhatsApp to verify the number.</p>
          </>
        )}

        {tab === "register" && step === "code" && (
          <>
            {codeInput}
            <SubmitButton testId="auth-submit" pending={pending}>
              Verify &amp; create account
            </SubmitButton>
            <div className="flex justify-between">
              <button type="button" onClick={() => setStep("form")} className={linkClass}>
                ← Edit details
              </button>
              <button type="button" onClick={() => void sendCode("signup")} className={linkClass}>
                Send a new code
              </button>
            </div>
          </>
        )}

        {tab === "forgot" && step === "form" && (
          <>
            <p className="text-[13.5px] leading-[1.5] text-[#c8c8cf]">
              Enter your registered phone number. We&apos;ll send a 6-digit code to it on WhatsApp.
            </p>
            {phoneInput({ placeholder: "Phone number" })}
            <SubmitButton testId="auth-submit" pending={pending}>
              Send code on WhatsApp
            </SubmitButton>
          </>
        )}

        {tab === "forgot" && step === "code" && (
          <>
            {codeInput}
            <SubmitButton testId="auth-submit" pending={pending}>
              Verify code
            </SubmitButton>
            <button type="button" onClick={() => void sendCode("reset")} className={`self-end ${linkClass}`}>
              Send a new code
            </button>
          </>
        )}

        {tab === "forgot" && step === "password" && (
          <>
            <p className="text-[13.5px] leading-[1.5] text-[#c8c8cf]">Code verified ✓ — choose a new password.</p>
            {passwordInputs("New password")}
            <RememberMe checked={remember} onChange={setRemember} />
            <SubmitButton testId="auth-submit" pending={pending}>
              Update password
            </SubmitButton>
          </>
        )}

        {tab === "forgot" && (
          <button type="button" data-testid="auth-back-login" onClick={() => switchTab("login")} className={`self-start ${linkClass}`}>
            ← Back to log in
          </button>
        )}
      </form>

      <ModalError message={err} />

      {/* The seeded demo account only exists in the in-browser demo mode. */}
      {DATA_BACKEND === "local" && tab === "login" && (
        <div className="mt-5 border-t border-white/[0.08] pt-4 font-mono text-[10.5px] leading-[1.8] tracking-[0.03em] text-[#85858d]">
          DEMO PLAYER · 03001234567 / smash
        </div>
      )}
    </ModalShell>
  );
}

function TabButton({
  active,
  onClick,
  children,
  testId,
}: {
  active: boolean;
  onClick: () => void;
  children: React.ReactNode;
  testId: string;
}) {
  return (
    <button
      type="button"
      data-testid={testId}
      onClick={onClick}
      className={`flex-1 rounded-lg py-2.5 text-[14px] font-semibold transition-colors ${
        active ? "bg-[var(--orange)] text-[#0a0a0c]" : "text-[#9d9da6] hover:text-[#f4f4f2]"
      }`}
    >
      {children}
    </button>
  );
}

/** Persistent login (default on): a 30-day signed httpOnly cookie; the number is remembered on this device. */
function RememberMe({ checked, onChange }: { checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="flex cursor-pointer items-start gap-2.5 py-0.5 text-[13px] text-[#c8c8cf]">
      <input
        type="checkbox"
        data-testid="auth-remember"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        className="mt-[2px] h-4 w-4 accent-[var(--orange)]"
      />
      <span>
        Keep me logged in
        <span className="block text-[11.5px] text-[#85858d]">
          Stay signed in on this device for 30 days. Untick on a shared device.
        </span>
      </span>
    </label>
  );
}

function SubmitButton({
  testId,
  pending,
  children,
}: {
  testId: string;
  pending: boolean;
  children: React.ReactNode;
}) {
  return (
    <button
      type="submit"
      data-testid={testId}
      disabled={pending}
      className="mt-1 w-full rounded-xl bg-[var(--orange)] p-3.5 text-[15px] font-bold text-[#0a0a0c] transition-transform hover:-translate-y-0.5 disabled:opacity-70"
    >
      {pending ? "Please wait…" : children}
    </button>
  );
}

"use client";

import { useEffect, useState } from "react";
import { rememberedPhone, savedLogin, saveToPasswordManager, setRememberedPhone } from "@/lib/credentials";
import { useLogin, useRegister, useRequestReset, useResetPassword } from "@/lib/hooks";
import { DATA_BACKEND } from "@/lib/data";
import { useToast } from "@/components/ui";
import { ModalShell, ModalError, modalInputClass } from "./ModalShell";
import { Logo } from "../Logo";

type Tab = "login" | "register";
type View = Tab | "forgot";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

/**
 * Login / sign-up modal. Validates against the repository through
 * `useLogin`/`useRegister`; on success the session cache updates (nav + booking
 * react), a welcome toast fires and the modal closes. Mirrors the design's
 * `doLogin`/`doRegister` error copy. Sign-up asks for an email too; "Forgot
 * password?" sends a 6-digit code by WhatsApp, then sets a new password.
 */
export function AuthModal({
  open,
  initialTab,
  onClose,
}: {
  open: boolean;
  initialTab: Tab;
  onClose: () => void;
}) {
  const { toast } = useToast();
  const login = useLogin();
  const register = useRegister();
  const requestReset = useRequestReset();
  const resetPassword = useResetPassword();

  const [tab, setTab] = useState<View>(initialTab);
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  // "Keep me logged in" (opt-in): a 10-day login cookie instead of a browser-session one.
  const [remember, setRemember] = useState(false);
  // Forgot password: "request" (enter phone) → "verify" (code + new password).
  const [resetStep, setResetStep] = useState<"request" | "verify">("request");
  const [info, setInfo] = useState("");
  const [err, setErr] = useState("");

  // Reset to the requested tab + clear errors on the closed→open edge. This is
  // React's "adjust state during render when a prop changes" pattern — no effect.
  const [wasOpen, setWasOpen] = useState(open);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) {
      setTab(initialTab);
      setErr("");
      setInfo("");
      // "Keep me logged in" last time → the phone is remembered on this device.
      const saved = rememberedPhone();
      if (saved && !phone) {
        setPhone(saved);
        setRemember(true);
      }
    }
  }

  // Ask the browser's password manager for a saved login (Chrome / Edge /
  // Android) and fill both fields. Elsewhere the browser's own autofill applies.
  useEffect(() => {
    if (!open || tab !== "login") return;
    let live = true;
    void savedLogin().then((c) => {
      if (!live || !c) return;
      setPhone(c.phone);
      setPassword(c.password);
      setRemember(true);
    });
    return () => {
      live = false;
    };
  }, [open, tab]);

  /** After a successful login / sign-up / reset: remember (or forget) this device's login. */
  const keepLogin = (name: string) => {
    const p = phone.trim();
    if (remember) {
      setRememberedPhone(p);
      void saveToPasswordManager(p, password, name);
    } else {
      setRememberedPhone(null);
    }
  };

  const reset = () => {
    setFirstName("");
    setLastName("");
    setPhone("");
    setEmail("");
    setPassword("");
    setCode("");
    setResetStep("request");
    setInfo("");
    setErr("");
  };

  const switchTab = (t: View) => {
    setTab(t);
    setErr("");
    setInfo("");
    if (t === "forgot") {
      setResetStep("request");
      setCode("");
      setPassword("");
    }
  };

  const fail = (e: unknown) =>
    setErr(e instanceof Error ? e.message : "Something went wrong. Please try again.");

  const doLogin = async () => {
    const res = await login.mutateAsync({ phone: phone.trim(), password, remember }).catch((e) => {
      fail(e);
      return null;
    });
    if (!res) return;
    if (res.ok && res.session) {
      keepLogin(`${res.session.firstName} ${res.session.lastName}`);
      toast(`Welcome back, ${res.session.firstName}!`, "success");
      reset();
      onClose();
    } else {
      setErr("Wrong number or password.");
    }
  };

  const doRegister = async () => {
    if (!firstName.trim() || !lastName.trim() || !phone.trim() || !email.trim() || !password) {
      setErr("Please fill in every field.");
      return;
    }
    if (!EMAIL_RE.test(email.trim())) {
      setErr("Please enter a valid email address.");
      return;
    }
    const res = await register.mutateAsync({
      firstName: firstName.trim(),
      lastName: lastName.trim(),
      phone: phone.trim(),
      email: email.trim(),
      password,
      remember,
    }).catch((e) => {
      fail(e);
      return null;
    });
    if (!res) return;
    if (res.ok && res.session) {
      keepLogin(`${res.session.firstName} ${res.session.lastName}`);
      toast(`Account created — welcome, ${res.session.firstName}!`, "success");
      reset();
      onClose();
    } else if (res.error === "exists") {
      setErr("That number is already registered — log in instead.");
    } else {
      setErr("Could not create your account. Please try again.");
    }
  };

  const doRequestReset = async () => {
    if (!phone.trim()) {
      setErr("Enter the phone number of your account.");
      return;
    }
    setErr("");
    const res = await requestReset.mutateAsync(phone.trim()).catch((e) => {
      fail(e);
      return null;
    });
    if (!res) return;
    setInfo(res.message);
    // Demo mode (no WhatsApp): show the code on screen.
    if (res.devCode) toast(`Demo mode — your code is ${res.devCode}`, "info");
    setResetStep("verify");
  };

  const doResetPassword = async () => {
    if (!/^\d{6}$/.test(code.trim())) {
      setErr("Enter the 6-digit code from WhatsApp.");
      return;
    }
    if (password.length < 4) {
      setErr("Choose a new password (at least 4 characters).");
      return;
    }
    const res = await resetPassword
      .mutateAsync({ phone: phone.trim(), code: code.trim(), password, remember })
      .catch((e) => {
        fail(e);
        return null;
      });
    if (!res) return;
    if (res.ok && res.session) {
      keepLogin(`${res.session.firstName} ${res.session.lastName}`);
      toast(`Password updated — welcome back, ${res.session.firstName}!`, "success");
      reset();
      onClose();
    } else {
      setErr("That code is wrong or has expired. Request a new one.");
    }
  };

  return (
    <ModalShell open={open} onClose={onClose} testId="auth-modal">
      <Logo height={44} className="-ml-1 mb-5" />

      <div className="mb-[22px] flex gap-1.5 rounded-[11px] bg-white/[0.04] p-1">
        <TabButton active={tab !== "register"} onClick={() => switchTab("login")}>
          Log in
        </TabButton>
        <TabButton active={tab === "register"} onClick={() => switchTab("register")}>
          Sign up
        </TabButton>
      </div>

      {tab === "login" ? (
        <form
          className="flex flex-col gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            void doLogin();
          }}
        >
          <input
            data-testid="auth-phone"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            placeholder="Phone number"
            name="username"
            type="tel"
            inputMode="tel"
            // "username" lets the browser's password manager offer to save + fill this login.
            autoComplete="username"
            className={modalInputClass}
          />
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
          <SubmitButton testId="auth-submit" pending={login.isPending}>
            Log in
          </SubmitButton>
          <button
            type="button"
            data-testid="auth-forgot"
            onClick={() => switchTab("forgot")}
            className="self-center font-mono text-[11px] tracking-[0.06em] text-[#9d9da6] underline transition-colors hover:text-[var(--orange-2)]"
          >
            Forgot password?
          </button>
        </form>
      ) : tab === "forgot" ? (
        <form
          className="flex flex-col gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            void (resetStep === "request" ? doRequestReset() : doResetPassword());
          }}
        >
          <div className="text-[13.5px] leading-[1.5] text-[#c8c8cf]">
            {resetStep === "request"
              ? "Enter your account's phone number. We'll send a 6-digit code to it on WhatsApp."
              : info}
          </div>
          <input
            data-testid="auth-phone"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            placeholder="Phone number"
            autoComplete="tel"
            readOnly={resetStep === "verify"}
            className={modalInputClass}
          />
          {resetStep === "verify" && (
            <>
              <input
                data-testid="auth-code"
                value={code}
                onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
                placeholder="6-digit code"
                inputMode="numeric"
                autoComplete="one-time-code"
                className={`${modalInputClass} font-mono tracking-[0.3em]`}
              />
              <input
                data-testid="auth-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                type="password"
                placeholder="New password"
                autoComplete="new-password"
                className={modalInputClass}
              />
            </>
          )}
          {resetStep === "verify" && <RememberMe checked={remember} onChange={setRemember} />}
          <SubmitButton
            testId="auth-submit"
            pending={resetStep === "request" ? requestReset.isPending : resetPassword.isPending}
          >
            {resetStep === "request" ? "Send code on WhatsApp" : "Set new password"}
          </SubmitButton>
          <div className="flex justify-between font-mono text-[11px] tracking-[0.06em] text-[#9d9da6]">
            <button type="button" onClick={() => switchTab("login")} className="underline hover:text-[var(--orange-2)]">
              ← Back to log in
            </button>
            {resetStep === "verify" && (
              <button
                type="button"
                onClick={() => void doRequestReset()}
                className="underline hover:text-[var(--orange-2)]"
              >
                Send a new code
              </button>
            )}
          </div>
        </form>
      ) : (
        <form
          className="flex flex-col gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            void doRegister();
          }}
        >
          <div className="flex gap-2.5">
            <input
              value={firstName}
              onChange={(e) => setFirstName(e.target.value)}
              placeholder="First name"
              autoComplete="given-name"
              className={modalInputClass}
            />
            <input
              value={lastName}
              onChange={(e) => setLastName(e.target.value)}
              placeholder="Last name"
              autoComplete="family-name"
              className={modalInputClass}
            />
          </div>
          <input
            data-testid="auth-phone"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            placeholder="Phone number (WhatsApp)"
            name="username"
            autoComplete="username"
            className={modalInputClass}
          />
          <input
            data-testid="auth-email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            type="email"
            placeholder="Email"
            autoComplete="email"
            className={modalInputClass}
          />
          <input
            data-testid="auth-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            type="password"
            placeholder="Create a password"
            autoComplete="new-password"
            className={modalInputClass}
          />
          <RememberMe checked={remember} onChange={setRemember} />
          <SubmitButton testId="auth-submit" pending={register.isPending}>
            Create account
          </SubmitButton>
        </form>
      )}

      <ModalError message={err} />

      {/* The seeded demo account only exists in the in-browser demo mode. */}
      {DATA_BACKEND === "local" && (
        <div className="mt-5 border-t border-white/[0.08] pt-4 font-mono text-[10.5px] leading-[1.8] tracking-[0.03em] text-[#6b6b74]">
          DEMO PLAYER · 03001234567 / smash
        </div>
      )}
    </ModalShell>
  );
}

/** Opt-in persistent login. The password is never stored by the site — only a signed httpOnly cookie. */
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
        <span className="block text-[11.5px] text-[#6b6b74]">
          Stay signed in on this device for 10 days, and let your browser save your number and
          password to fill in next time. Don&apos;t tick on a shared device.
        </span>
      </span>
    </label>
  );
}

function TabButton({
  active,
  onClick,
  children,
}: {
  active: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`flex-1 rounded-lg p-2.5 text-[13px] font-semibold transition-colors ${
        active ? "bg-[var(--orange)] text-[#0a0a0c]" : "bg-transparent text-[#c8c8cf]"
      }`}
    >
      {children}
    </button>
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
      className="mt-1 w-full rounded-[11px] bg-[var(--orange)] p-3.5 text-[15px] font-bold text-[#0a0a0c] transition-transform hover:-translate-y-0.5 disabled:opacity-70"
    >
      {children}
    </button>
  );
}

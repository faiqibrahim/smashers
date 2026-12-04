"use client";

import { useState } from "react";
import { rememberedPhone, setRememberedPhone } from "@/lib/credentials";
import { useCompleteSignup, useRequestCode, useVerifyCode } from "@/lib/hooks";
import type { LoginResult } from "@/lib/data";
import { useToast } from "@/components/ui";
import { ModalShell, ModalError, modalInputClass } from "./ModalShell";
import { Logo } from "../Logo";

type Step = "phone" | "code" | "name";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

const ERRORS: Record<NonNullable<LoginResult["error"]>, string> = {
  "invalid-phone": "Enter a Pakistani WhatsApp mobile number, e.g. 0300 1234567.",
  "rate-limited": "Too many codes requested — please wait a few minutes and try again.",
  "bad-code": "That code isn't right. Check the WhatsApp message and try again.",
  expired: "That code has expired — request a new one.",
  "too-many-attempts": "Too many wrong attempts — request a new code.",
};

const failText = (e: unknown) => (e instanceof Error ? e.message : "Something went wrong. Please try again.");

/**
 * Login / sign-up by WhatsApp (docs/14-whatsapp-booking.md): enter a WhatsApp
 * number → type the 6-digit code we send there → new numbers add name + email.
 * There are no passwords; "Log in" and "Sign up" are the same flow
 * (`initialTab` only picks the heading). In demo/dev the code is shown on
 * screen instead of sent.
 */
export function AuthModal({
  open,
  initialTab,
  onClose,
}: {
  open: boolean;
  initialTab: "login" | "register";
  onClose: () => void;
}) {
  const { toast } = useToast();
  const requestCode = useRequestCode();
  const verify = useVerifyCode();
  const signup = useCompleteSignup();

  const [step, setStep] = useState<Step>("phone");
  const [phone, setPhone] = useState("");
  const [code, setCode] = useState("");
  const [devCode, setDevCode] = useState<string | null>(null);
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [email, setEmail] = useState("");
  // "Keep me logged in" (default on): a 30-day login, so customers rarely need a new code.
  const [remember, setRemember] = useState(true);
  const [err, setErr] = useState("");

  // Start over on the closed→open edge ("adjust state during render", no effect).
  const [wasOpen, setWasOpen] = useState(open);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) {
      setStep("phone");
      setCode("");
      setDevCode(null);
      setErr("");
      const saved = rememberedPhone();
      if (saved && !phone) setPhone(saved);
    }
  }

  const done = (name: string, isNew: boolean) => {
    setRememberedPhone(remember ? phone : null);
    toast(isNew ? `Welcome to Smashers, ${name}!` : `Welcome back, ${name}!`, "success");
    setCode("");
    setFirstName("");
    setLastName("");
    setEmail("");
    onClose();
  };

  const sendCode = async () => {
    setErr("");
    const res = await requestCode.mutateAsync(phone.trim()).catch((e) => {
      setErr(failText(e));
      return null;
    });
    if (!res) return;
    if (!res.ok) return setErr(ERRORS[res.error ?? "invalid-phone"]);
    setPhone(res.phone ?? phone);
    setDevCode(res.devCode ?? null);
    setCode("");
    setStep("code");
  };

  const checkCode = async () => {
    setErr("");
    const res = await verify.mutateAsync({ phone, code, remember }).catch((e) => {
      setErr(failText(e));
      return null;
    });
    if (!res) return;
    if (!res.ok) return setErr(ERRORS[res.error ?? "bad-code"]);
    if (res.session) return done(res.session.firstName, false);
    if (res.firstName) setFirstName(res.firstName);
    if (res.lastName) setLastName(res.lastName);
    setStep("name");
  };

  const saveName = async () => {
    setErr("");
    if (!firstName.trim() || !lastName.trim()) return setErr("Please enter your first and last name.");
    if (!EMAIL_RE.test(email.trim())) return setErr("Please enter a valid email address.");
    const res = await signup
      .mutateAsync({ firstName: firstName.trim(), lastName: lastName.trim(), email: email.trim(), remember })
      .catch((e) => {
        setErr(failText(e));
        return null;
      });
    if (!res) return;
    if (!res.ok || !res.session) return setErr("Your code expired — please start again.");
    done(res.session.firstName, true);
  };

  const heading = step === "name" ? "One last thing" : initialTab === "register" ? "Join Smashers" : "Log in";

  return (
    <ModalShell open={open} onClose={onClose} testId="auth-modal">
      <Logo height={44} className="-ml-1 mb-5" />
      <h3 className="mb-1.5 font-display text-[26px] uppercase">{heading}</h3>

      {step === "phone" && (
        <form
          className="flex flex-col gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            void sendCode();
          }}
        >
          <p className="mb-1 text-[13.5px] leading-[1.5] text-[#9d9da6]">
            Enter your WhatsApp number — we&apos;ll send you a 6-digit code. No password needed.
          </p>
          <input
            data-testid="auth-phone"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            placeholder="WhatsApp number, e.g. 0300 1234567"
            type="tel"
            inputMode="tel"
            autoComplete="tel"
            className={modalInputClass}
          />
          <RememberMe checked={remember} onChange={setRemember} />
          <SubmitButton testId="auth-submit" pending={requestCode.isPending}>
            Send code on WhatsApp
          </SubmitButton>
        </form>
      )}

      {step === "code" && (
        <form
          className="flex flex-col gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            void checkCode();
          }}
        >
          <p className="mb-1 text-[13.5px] leading-[1.5] text-[#9d9da6]">
            We sent a code to <span className="font-semibold text-[#f4f4f6]">{phone}</span> on WhatsApp.
          </p>
          {devCode && (
            <div
              data-testid="auth-dev-code"
              className="rounded-[11px] border border-dashed border-white/15 px-3.5 py-2.5 font-mono text-[12px] text-[#9d9da6]"
            >
              DEMO — no WhatsApp is sent. Your code:{" "}
              <span className="font-bold text-[var(--orange-2)]">{devCode}</span>
            </div>
          )}
          <input
            data-testid="auth-code"
            value={code}
            onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
            placeholder="6-digit code"
            autoComplete="one-time-code"
            inputMode="numeric"
            className={`${modalInputClass} text-center font-mono text-lg tracking-[0.4em]`}
          />
          <SubmitButton testId="auth-submit" pending={verify.isPending}>
            Verify
          </SubmitButton>
          <button
            type="button"
            data-testid="auth-change-number"
            onClick={() => {
              setStep("phone");
              setErr("");
            }}
            className="self-center font-mono text-[11px] tracking-[0.06em] text-[#9d9da6] underline transition-colors hover:text-[var(--orange-2)]"
          >
            Use a different number / resend
          </button>
        </form>
      )}

      {step === "name" && (
        <form
          className="flex flex-col gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            void saveName();
          }}
        >
          <p className="mb-1 text-[13.5px] leading-[1.5] text-[#9d9da6]">
            Number verified ✓ — tell us who you are to create your account.
          </p>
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
          <input
            data-testid="auth-email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            type="email"
            placeholder="Email"
            autoComplete="email"
            className={modalInputClass}
          />
          <SubmitButton testId="auth-submit" pending={signup.isPending}>
            Create account
          </SubmitButton>
        </form>
      )}

      <ModalError message={err} />
    </ModalShell>
  );
}

/** Persistent login (default on). Only a signed httpOnly cookie is kept — there is no password. */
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
          Stay signed in on this device for 30 days and remember your number. Untick on a shared device.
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
      className="mt-1 w-full rounded-[11px] bg-[var(--orange)] p-3.5 text-[15px] font-bold text-[#0a0a0c] transition-transform hover:-translate-y-0.5 disabled:opacity-70"
    >
      {pending ? "Please wait…" : children}
    </button>
  );
}

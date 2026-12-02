"use client";

import { useState } from "react";
import Image from "next/image";
import { useLogin, useRegister } from "@/lib/hooks";
import { DATA_BACKEND } from "@/lib/data";
import { useToast } from "@/components/ui";
import { ModalShell, ModalError, modalInputClass } from "./ModalShell";

type Tab = "login" | "register";

/**
 * Login / sign-up modal. Validates against the repository through
 * `useLogin`/`useRegister`; on success the session cache updates (nav + booking
 * react), a welcome toast fires and the modal closes. Mirrors the design's
 * `doLogin`/`doRegister` error copy.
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

  const [tab, setTab] = useState<Tab>(initialTab);
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  const [err, setErr] = useState("");

  // Reset to the requested tab + clear errors on the closed→open edge. This is
  // React's "adjust state during render when a prop changes" pattern — no effect.
  const [wasOpen, setWasOpen] = useState(open);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) {
      setTab(initialTab);
      setErr("");
    }
  }

  const reset = () => {
    setFirstName("");
    setLastName("");
    setPhone("");
    setPassword("");
    setErr("");
  };

  const switchTab = (t: Tab) => {
    setTab(t);
    setErr("");
  };

  const fail = (e: unknown) =>
    setErr(e instanceof Error ? e.message : "Something went wrong. Please try again.");

  const doLogin = async () => {
    const res = await login.mutateAsync({ phone: phone.trim(), password }).catch((e) => {
      fail(e);
      return null;
    });
    if (!res) return;
    if (res.ok && res.session) {
      toast(`Welcome back, ${res.session.firstName}!`, "success");
      reset();
      onClose();
    } else {
      setErr("Wrong number or password.");
    }
  };

  const doRegister = async () => {
    if (!firstName.trim() || !lastName.trim() || !phone.trim() || !password) {
      setErr("Please fill in every field.");
      return;
    }
    const res = await register.mutateAsync({
      firstName: firstName.trim(),
      lastName: lastName.trim(),
      phone: phone.trim(),
      password,
    }).catch((e) => {
      fail(e);
      return null;
    });
    if (!res) return;
    if (res.ok && res.session) {
      toast(`Account created — welcome, ${res.session.firstName}!`, "success");
      reset();
      onClose();
    } else if (res.error === "exists") {
      setErr("That number is already registered — log in instead.");
    } else {
      setErr("Could not create your account. Please try again.");
    }
  };

  return (
    <ModalShell open={open} onClose={onClose} testId="auth-modal">
      <Image
        src="/assets/smashers-logo.webp"
        alt="Smashers"
        width={30}
        height={30}
        className="mb-5"
      />

      <div className="mb-[22px] flex gap-1.5 rounded-[11px] bg-white/[0.04] p-1">
        <TabButton active={tab === "login"} onClick={() => switchTab("login")}>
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
            autoComplete="tel"
            className={modalInputClass}
          />
          <input
            data-testid="auth-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            type="password"
            placeholder="Password"
            autoComplete="current-password"
            className={modalInputClass}
          />
          <SubmitButton testId="auth-submit" pending={login.isPending}>
            Log in
          </SubmitButton>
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
            placeholder="Phone number"
            autoComplete="tel"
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

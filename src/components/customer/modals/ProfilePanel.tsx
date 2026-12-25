"use client";

import { useRef, useState } from "react";
import { useChangePassword, useProfile, useProfilePhoto, useUpdateProfile } from "@/lib/hooks";
import { compressImage } from "@/lib/image";
import { initials } from "@/lib/leagues";
import { useToast } from "@/components/ui";
import { fromISODate } from "@/lib/date";
import { ModalError, modalInputClass } from "./ModalShell";

const MIN_PASSWORD = 6;

const errorText = (e: unknown) =>
  e instanceof Error && e.message
    ? e.message
    : "Something went wrong. Please try again.";

/** "6 Dec 2026" from an ISO date ("" when unknown). */
function memberSince(iso: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return "";
  return fromISODate(iso).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

/**
 * Account → Profile: the customer's details (name + email editable; the phone
 * is the login and WhatsApp number, so it's read-only) and a change-password form.
 */
export function ProfilePanel({ onForgot }: { onForgot?: () => void }) {
  const profile = useProfile();

  if (profile.isPending) {
    return (
      <div className="py-10 text-center text-[13px] text-[#9d9da6]">
        Loading your profile…
      </div>
    );
  }
  if (profile.isError || !profile.data) {
    return (
      <div className="py-10 text-center text-[13px] text-[#ff8a7a]">
        Couldn&apos;t load your profile.{" "}
        <button
          type="button"
          onClick={() => void profile.refetch()}
          className="underline"
        >
          Try again
        </button>
      </div>
    );
  }
  // Keyed by the saved values so the form resets to them after a save.
  const p = profile.data;
  return (
    <div className="flex flex-col gap-4" data-testid="profile-panel">
      <PhotoCard photo={p.photo} name={`${p.firstName} ${p.lastName}`} />
      <DetailsForm
        key={`${p.firstName}|${p.lastName}|${p.email}`}
        profile={p}
      />
      <PasswordForm onForgot={onForgot} />
    </div>
  );
}

/**
 * Profile picture: upload / change / remove. The picture is saved to the
 * club's Google Drive and shows next to the player's name in the league
 * rankings and results (client, 2026-12-25). Shrunk in the browser first.
 */
function PhotoCard({ photo, name }: { photo?: string; name: string }) {
  const { upload, remove } = useProfilePhoto();
  const { toast } = useToast();
  const input = useRef<HTMLInputElement>(null);
  const [err, setErr] = useState("");
  const busy = upload.isPending || remove.isPending;

  const pick = async (file: File | undefined) => {
    if (!file) return;
    setErr("");
    if (!file.type.startsWith("image/")) return setErr("Please choose a photo.");
    const small = await compressImage(file, { maxSide: 800, quality: 0.85, minBytes: 0 });
    if (!/^image\/(jpeg|png|webp)$/.test(small.type)) return setErr("Please choose a JPG, PNG or WebP photo.");
    upload.mutate(small, {
      onSuccess: () => toast("Profile photo saved", "success"),
      onError: (e) => setErr(errorText(e)),
    });
  };

  return (
    <div className="flex items-center gap-4 rounded-[14px] border border-white/[0.08] bg-white/[0.03] p-4" data-testid="profile-photo">
      <div className="relative h-[76px] w-[76px] shrink-0 overflow-hidden rounded-full border border-white/15 bg-[#1d1d23]">
        {photo ? (
          // eslint-disable-next-line @next/next/no-img-element -- own API route / demo data URL
          <img src={photo} alt="Your profile photo" className="h-full w-full object-cover" data-testid="profile-photo-img" />
        ) : (
          <span className="flex h-full w-full items-center justify-center font-display text-[26px] text-[#9d9da6]">{initials(name)}</span>
        )}
      </div>
      <div className="min-w-0 flex-1">
        <div className="text-sm font-semibold">Profile photo</div>
        <div className="mt-0.5 text-[12.5px] leading-[1.45] text-[#9d9da6]">Shown with your name in the league rankings and results.</div>
        <div className="mt-2.5 flex flex-wrap gap-2">
          <button
            type="button"
            data-testid="profile-photo-pick"
            disabled={busy}
            onClick={() => input.current?.click()}
            className="rounded-[9px] bg-[var(--orange)] px-3.5 py-[7px] text-[12.5px] font-bold text-[#0a0a0c] disabled:opacity-50"
          >
            {upload.isPending ? "Saving…" : photo ? "Change photo" : "Upload photo"}
          </button>
          {photo && (
            <button
              type="button"
              data-testid="profile-photo-remove"
              disabled={busy}
              onClick={() => remove.mutate(undefined, { onError: (e) => setErr(errorText(e)) })}
              className="rounded-[9px] border border-white/15 px-3.5 py-[7px] text-[12.5px] font-semibold text-[#c8c8cf] hover:text-white disabled:opacity-50"
            >
              Remove
            </button>
          )}
        </div>
        <input
          ref={input}
          type="file"
          accept="image/*"
          className="hidden"
          data-testid="profile-photo-input"
          onChange={(e) => {
            void pick(e.target.files?.[0]);
            e.target.value = "";
          }}
        />
        <ModalError message={err} />
      </div>
    </div>
  );
}

function DetailsForm({
  profile,
}: {
  profile: {
    phone: string;
    firstName: string;
    lastName: string;
    email: string;
    memberSince: string;
  };
}) {
  const update = useUpdateProfile();
  const { toast } = useToast();
  const [first, setFirst] = useState(profile.firstName);
  const [last, setLast] = useState(profile.lastName);
  const [email, setEmail] = useState(profile.email);
  const [err, setErr] = useState("");

  const dirty =
    first.trim() !== profile.firstName ||
    last.trim() !== profile.lastName ||
    email.trim().toLowerCase() !== profile.email;
  const since = memberSince(profile.memberSince);

  const save = (e: React.FormEvent) => {
    e.preventDefault();
    setErr("");
    if (!first.trim() || !last.trim())
      return setErr("Please enter your first and last name.");
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email.trim()))
      return setErr("Please enter a valid email address.");
    update.mutate(
      { firstName: first.trim(), lastName: last.trim(), email: email.trim() },
      {
        onSuccess: () => toast("Profile updated", "success"),
        onError: (x) => setErr(errorText(x)),
      },
    );
  };

  return (
    <form
      onSubmit={save}
      noValidate
      className="rounded-xl border border-white/[0.07] bg-white/[0.03] p-4"
      data-testid="profile-details"
    >
      <Heading>Your details</Heading>
      <div className="grid grid-cols-1 gap-2.5 min-[420px]:grid-cols-2">
        <Field label="First name">
          <input
            data-testid="profile-first"
            value={first}
            onChange={(e) => setFirst(e.target.value)}
            autoComplete="given-name"
            className={modalInputClass}
          />
        </Field>
        <Field label="Last name">
          <input
            data-testid="profile-last"
            value={last}
            onChange={(e) => setLast(e.target.value)}
            autoComplete="family-name"
            className={modalInputClass}
          />
        </Field>
      </div>
      <div className="mt-2.5 flex flex-col gap-2.5">
        <Field label="Email">
          <input
            data-testid="profile-email"
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            autoComplete="email"
            className={modalInputClass}
          />
        </Field>
        <Field
          label="Phone (WhatsApp)"
          hint="This is your login, so it can't be changed here. Contact the club to change it."
        >
          <input
            data-testid="profile-phone"
            value={profile.phone}
            readOnly
            className={`${modalInputClass} cursor-not-allowed opacity-60`}
          />
        </Field>
      </div>
      {since && (
        <div className="mt-3 font-mono text-[11px] text-[#9d9da6]">
          Member since {since}
        </div>
      )}
      <ModalError message={err} />
      <button
        type="submit"
        data-testid="profile-save"
        disabled={!dirty || update.isPending}
        className="mt-4 w-full rounded-[11px] bg-[var(--orange)] p-3 text-[14px] font-bold text-[#0a0a0c] transition-[transform,opacity] hover:-translate-y-0.5 disabled:translate-y-0 disabled:opacity-40"
      >
        {update.isPending ? "Saving…" : "Save changes"}
      </button>
    </form>
  );
}

function PasswordForm({ onForgot }: { onForgot?: () => void }) {
  const change = useChangePassword();
  const { toast } = useToast();
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [confirm, setConfirm] = useState("");
  const [err, setErr] = useState("");
  const [wrongCurrent, setWrongCurrent] = useState(false);
  const currentRef = useRef<HTMLInputElement>(null);

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    setErr("");
    setWrongCurrent(false);
    if (!current) return setErr("Enter your current password.");
    if (next.length < MIN_PASSWORD)
      return setErr(
        `Choose a new password of at least ${MIN_PASSWORD} characters.`,
      );
    if (next !== confirm) return setErr("The new passwords don't match.");
    if (next === current)
      return setErr("The new password is the same as the current one.");
    change.mutate(
      { current, next },
      {
        onSuccess: (res) => {
          if (!res.ok) {
            setWrongCurrent(true);
            currentRef.current?.focus();
            currentRef.current?.select();
            return;
          }
          setCurrent("");
          setNext("");
          setConfirm("");
          toast("Password changed", "success");
        },
        onError: (x) => setErr(errorText(x)),
      },
    );
  };

  return (
    <form
      onSubmit={submit}
      noValidate
      className="rounded-xl border border-white/[0.07] bg-white/[0.03] p-4"
      data-testid="profile-password"
    >
      <Heading>Change password</Heading>
      {/* Hidden username so password managers update the right login. */}
      <input
        type="text"
        name="username"
        autoComplete="username"
        className="hidden"
        readOnly
        value=""
      />
      <div className="flex flex-col gap-2.5">
        <Field
          label="Current password"
          error={wrongCurrent ? "Your current password is wrong." : undefined}
        >
          <input
            ref={currentRef}
            data-testid="profile-current"
            type="password"
            value={current}
            onChange={(e) => {
              setCurrent(e.target.value);
              setWrongCurrent(false);
            }}
            autoComplete="current-password"
            aria-invalid={wrongCurrent}
            className={`${modalInputClass} ${wrongCurrent ? "!border-[#ff8a7a]" : ""}`}
          />
        </Field>
        <Field label="New password">
          <input
            data-testid="profile-new"
            type="password"
            value={next}
            onChange={(e) => setNext(e.target.value)}
            placeholder={`At least ${MIN_PASSWORD} characters`}
            autoComplete="new-password"
            className={modalInputClass}
          />
        </Field>
        <Field label="Confirm new password">
          <input
            data-testid="profile-confirm"
            type="password"
            value={confirm}
            onChange={(e) => setConfirm(e.target.value)}
            autoComplete="new-password"
            className={modalInputClass}
          />
        </Field>
      </div>
      <ModalError message={err} />
      <button
        type="submit"
        data-testid="profile-password-save"
        disabled={change.isPending}
        className="mt-4 w-full rounded-[11px] bg-[var(--orange)] p-3 text-[14px] font-bold text-[#0a0a0c] transition-[transform,opacity] hover:-translate-y-0.5 disabled:translate-y-0 disabled:opacity-50"
      >
        {change.isPending ? "Updating…" : "Update password"}
      </button>
      {onForgot && (
        <button
          type="button"
          data-testid="profile-forgot"
          onClick={onForgot}
          className="mt-3 w-full text-center text-[12.5px] text-[var(--orange-2)] underline-offset-2 hover:underline"
        >
          Forgot your current password?
        </button>
      )}
    </form>
  );
}

function Heading({ children }: { children: React.ReactNode }) {
  return (
    <div className="mb-3 font-mono text-[11px] uppercase tracking-[0.14em] text-[var(--orange-2)]">
      {children}
    </div>
  );
}

function Field({
  label,
  hint,
  error,
  children,
}: {
  label: string;
  hint?: string;
  error?: string;
  children: React.ReactNode;
}) {
  return (
    <label className="flex min-w-0 flex-col gap-1.5">
      <span className="font-mono text-[10.5px] uppercase tracking-[0.1em] text-[#9d9da6]">
        {label}
      </span>
      {children}
      {hint && (
        <span className="text-[11.5px] leading-[1.4] text-[#6b6b74]">
          {hint}
        </span>
      )}
      {error && (
        <span
          data-testid="profile-field-error"
          className="text-[12.5px] leading-[1.4] text-[#ff8a7a]"
        >
          {error}
        </span>
      )}
    </label>
  );
}

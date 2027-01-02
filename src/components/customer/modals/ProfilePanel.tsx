"use client";

import { useRef, useState } from "react";
import { useChangePassword, useProfile, useProfilePhoto } from "@/lib/hooks";
import { compressImage } from "@/lib/image";
import { initials } from "@/lib/leagues";
import { useToast } from "@/components/ui";
import { fromISODate } from "@/lib/date";
import { ModalError, modalInputClass } from "./ModalShell";
import { ViewablePhoto } from "../PhotoViewer";
import { ConfirmDialog } from "./ConfirmDialog";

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
 * Account → Profile: photo, the customer's details (read-only — name, email
 * and phone are changed by the club) and a change-password form.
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
  const camera = useRef<HTMLInputElement>(null);
  // Phones / tablets: "Take a photo" or "Choose from gallery" (client, 2026-12-28); computers open the file picker.
  const [choosing, setChoosing] = useState(false);
  const [err, setErr] = useState("");
  // Remove asks first — a stray tap shouldn't delete the photo (client, 2027-01-02).
  const [askRemove, setAskRemove] = useState(false);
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
          <ViewablePhoto src={photo} name={name} className="block h-full w-full">
            {/* eslint-disable-next-line @next/next/no-img-element -- own API route / demo data URL */}
            <img src={photo} alt="Your profile photo" className="h-full w-full object-cover" data-testid="profile-photo-img" />
          </ViewablePhoto>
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
            aria-expanded={choosing}
            onClick={() => {
              if (window.matchMedia("(pointer: coarse)").matches) setChoosing((c) => !c);
              else input.current?.click();
            }}
            className="rounded-xl bg-[var(--orange)] px-3.5 py-[7px] text-[12.5px] font-bold text-[#0a0a0c] disabled:opacity-50"
          >
            {upload.isPending ? "Saving…" : photo ? "Change photo" : "Upload photo"}
          </button>
          {photo && (
            <button
              type="button"
              data-testid="profile-photo-remove"
              disabled={busy}
              onClick={() => setAskRemove(true)}
              className="rounded-[9px] border border-white/15 px-3.5 py-[7px] text-[12.5px] font-semibold text-[#c8c8cf] hover:text-white disabled:opacity-50"
            >
              Remove
            </button>
          )}
        </div>
        {askRemove && photo && (
          <ConfirmDialog
            title="Remove photo?"
            testId="photo-remove-dialog"
            keepLabel="Keep photo"
            confirmLabel="Remove"
            pendingLabel="Removing…"
            pending={remove.isPending}
            onClose={() => setAskRemove(false)}
            onConfirm={() =>
              remove.mutate(undefined, {
                onSuccess: () => {
                  setAskRemove(false);
                  toast("Profile photo removed", "success");
                },
                onError: (e) => {
                  setAskRemove(false);
                  setErr(errorText(e));
                },
              })
            }
          >
            {/* eslint-disable-next-line @next/next/no-img-element -- own API route / demo data URL */}
            <img src={photo} alt="" className="mx-auto mb-3 h-16 w-16 rounded-full border border-white/15 object-cover" />
            It will be taken off your profile and the league rankings. You can add a new one any time.
          </ConfirmDialog>
        )}
        {choosing && !busy && (
          <div className="mt-2.5 flex animate-[sm-appear_0.22s_ease-out] flex-col gap-2 rounded-xl border border-white/10 bg-[#16161b] p-2 motion-reduce:animate-none" data-testid="photo-source">
            <button
              type="button"
              data-testid="photo-camera"
              onClick={() => {
                setChoosing(false);
                camera.current?.click();
              }}
              className="flex min-h-[46px] items-center gap-3 rounded-lg px-3 text-left text-[14px] font-semibold text-[var(--text)] hover:bg-white/[0.05]"
            >
              <CameraIcon /> Take a photo
            </button>
            <button
              type="button"
              data-testid="photo-gallery"
              onClick={() => {
                setChoosing(false);
                input.current?.click();
              }}
              className="flex min-h-[46px] items-center gap-3 rounded-lg px-3 text-left text-[14px] font-semibold text-[var(--text)] hover:bg-white/[0.05]"
            >
              <GalleryIcon /> Choose from gallery
            </button>
            <button
              type="button"
              onClick={() => setChoosing(false)}
              className="min-h-[40px] rounded-lg text-[13px] font-semibold text-[#9d9da6] hover:text-white"
            >
              Cancel
            </button>
          </div>
        )}
        {/* Front camera straight away (phones); ignored on computers. */}
        <input
          ref={camera}
          type="file"
          accept="image/*"
          capture="user"
          className="hidden"
          data-testid="profile-photo-camera"
          onChange={(e) => {
            void pick(e.target.files?.[0]);
            e.target.value = "";
          }}
        />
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

/**
 * The customer's details, read-only (client, 2026-12-25): name, email and phone
 * can't be changed online — only the password (below). The club changes them
 * in the sheet on request.
 */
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
  const since = memberSince(profile.memberSince);
  const rows: [string, string, string][] = [
    ["Name", `${profile.firstName} ${profile.lastName}`.trim(), "profile-name"],
    ["Email", profile.email || "—", "profile-email"],
    ["Phone (WhatsApp)", profile.phone, "profile-phone"],
  ];
  return (
    <div className="rounded-xl border border-white/[0.07] bg-white/[0.03] p-4" data-testid="profile-details">
      <Heading>Your details</Heading>
      <dl className="flex flex-col">
        {rows.map(([label, value, id]) => (
          <div key={id} className="flex flex-col gap-0.5 border-b border-white/[0.06] py-2.5 last:border-b-0 min-[420px]:flex-row min-[420px]:items-baseline min-[420px]:justify-between min-[420px]:gap-4">
            <dt className="font-mono text-[11px] uppercase tracking-[0.12em] text-[#9d9da6]">{label}</dt>
            <dd data-testid={id} className="break-all text-[14px] font-semibold text-[var(--text)] min-[420px]:text-right">{value}</dd>
          </div>
        ))}
      </dl>
      {since && <div className="mt-2 font-mono text-[11px] text-[#9d9da6]">Member since {since}</div>}
      <div className="mt-3 text-[12.5px] leading-[1.45] text-[#9d9da6]">
        To change your name, email or phone, please contact the club.
      </div>
    </div>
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
        className="mt-4 w-full rounded-xl bg-[var(--orange)] p-3 text-[14px] font-bold text-[#0a0a0c] transition-[transform,opacity] hover:-translate-y-0.5 disabled:translate-y-0 disabled:opacity-50"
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
        <span className="text-[11.5px] leading-[1.4] text-[#85858d]">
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

function CameraIcon() {
  return (
    <svg aria-hidden width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="var(--orange-2)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M4 8h3l2-3h6l2 3h3v11H4z" />
      <circle cx="12" cy="13" r="3.5" />
    </svg>
  );
}

function GalleryIcon() {
  return (
    <svg aria-hidden width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="var(--orange-2)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <rect x="3" y="4" width="18" height="16" rx="2" />
      <circle cx="9" cy="10" r="1.8" />
      <path d="M21 16l-5-5-8 8" />
    </svg>
  );
}

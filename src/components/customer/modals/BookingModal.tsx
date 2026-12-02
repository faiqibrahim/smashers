"use client";

import { useState } from "react";
import type { Session } from "@/types";
import type { BookingPending } from "../booking/BookingSection";
import { useCreateBooking, useRegister } from "@/lib/hooks";
import { useToast } from "@/components/ui";
import { money } from "@/lib/format";
import { ModalShell, ModalError, modalInputClass } from "./ModalShell";

/**
 * Confirms the grid's pending booking. Logged-in users see a prefilled note and
 * place immediately; guests enter name/phone (with an optional password to open
 * an account). Rejects a phone that already belongs to an account — that user
 * must log in. Mirrors the design's `placeBooking`.
 */
export function BookingModal({
  open,
  onClose,
  session,
  pending,
  onPlaced,
  onRequestLogin,
}: {
  open: boolean;
  onClose: () => void;
  session: Session | null;
  pending: BookingPending | null;
  /** Called after a successful placement (drives the summary success state). */
  onPlaced: () => void;
  onRequestLogin: () => void;
}) {
  const { toast } = useToast();
  const createBooking = useCreateBooking();
  const register = useRegister();

  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  const [err, setErr] = useState("");
  // Covers the whole multi-request placement so a double-click can't fire twice.
  const [busy, setBusy] = useState(false);

  // Clear any prior error on the closed→open edge (render-time, no effect).
  const [wasOpen, setWasOpen] = useState(open);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) setErr("");
  }

  if (!pending) return null;
  const isUser = !!session;

  const place = async () => {
    if (busy) return;
    setBusy(true);
    setErr("");
    try {
      await placeUnsafe();
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Something went wrong. Please try again.");
    } finally {
      setBusy(false);
    }
  };

  const placeUnsafe = async () => {
    let fn: string, ln: string, ph: string;

    if (session) {
      fn = session.firstName;
      ln = session.lastName;
      ph = session.phone;
    } else {
      fn = firstName.trim();
      ln = lastName.trim();
      ph = phone.trim();
      if (!fn || !ln || !ph) {
        setErr("Please enter your name and phone number.");
        return;
      }
      // A phone that already has an account is rejected by the repository
      // (`account-exists`, surfaced via the catch in `place`).
      // Optional account creation when a guest sets a password.
      if (password) {
        const res = await register.mutateAsync({ firstName: fn, lastName: ln, phone: ph, password });
        if (!res.ok) {
          setErr(
            res.error === "exists"
              ? "This number already has an account — please log in to book."
              : "Could not create your account. Please try again.",
          );
          return;
        }
      }
    }

    if (!pending.tables.length) {
      setErr("Select at least one available table.");
      return;
    }

    await createBooking.mutateAsync({
      phone: ph,
      firstName: fn,
      lastName: ln,
      tables: pending.tables,
      dateISO: pending.dateISO,
      startMin: pending.startMin,
      endMin: pending.endMin,
      durLabel: pending.durLabel,
      players: pending.players,
      total: pending.total,
      status: "confirmed",
    });

    const n = pending.tables.length;
    toast(`${n} ${n === 1 ? "table booked!" : "tables booked!"}`, "success");
    setFirstName("");
    setLastName("");
    setPhone("");
    setPassword("");
    onPlaced();
  };

  return (
    <ModalShell open={open} onClose={onClose} maxWidth="max-w-[460px]" testId="booking-modal">
      <div className="mb-2 font-mono text-[11px] uppercase tracking-[0.16em] text-[var(--orange-2)]">
        Confirm booking
      </div>
      <h3 className="mb-[18px] font-display text-[26px] uppercase">{pending.tableLabel}</h3>

      <div className="mb-5 flex flex-col gap-[9px] rounded-[14px] border border-white/[0.08] bg-white/[0.03] px-[18px] py-4">
        <SumRow label="Day" value={pending.sumDate} />
        <SumRow label="Time" value={pending.rangeLabel} />
        <SumRow label="Duration" value={pending.durLabel} />
        <SumRow label="Players" value={String(pending.players)} />
        <div className="mt-[3px] flex items-center justify-between border-t border-white/10 pt-[9px] text-[15px]">
          <span className="text-[#9d9da6]">Total</span>
          <span className="font-display text-[22px] text-[var(--orange-2)]">{money(pending.total)}</span>
        </div>
      </div>

      {isUser ? (
        <div className="mb-[18px] flex items-center gap-2.5 rounded-[11px] border border-[rgba(198,255,0,0.2)] bg-[rgba(198,255,0,0.07)] px-3.5 py-3 text-[13.5px] text-[#cfe98a]">
          <span className="h-[7px] w-[7px] rounded-full bg-[var(--acid)]" />
          {/* One text node: in a flex row, separate runs would drop the space before "—". */}
          <span>{`Booking as ${session?.firstName ?? ""} — you'll find it under My bookings.`}</span>
        </div>
      ) : (
        <div className="mb-[18px] flex flex-col gap-[11px]">
          <div className="font-mono text-[11px] tracking-[0.14em] text-[#9d9da6]">YOUR DETAILS</div>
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
            data-testid="book-phone"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            placeholder="Phone number"
            autoComplete="tel"
            className={modalInputClass}
          />
          <input
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            type="password"
            placeholder="Set a password (optional)"
            autoComplete="new-password"
            className={modalInputClass}
          />
          <div className="text-[12.5px] text-[#9d9da6]">
            Already have an account?{" "}
            <button
              type="button"
              onClick={onRequestLogin}
              className="font-semibold text-[var(--orange-2)] underline"
            >
              Log in
            </button>
          </div>
        </div>
      )}

      <ModalError message={err} />

      <button
        type="button"
        data-testid="book-confirm"
        onClick={() => void place()}
        disabled={busy}
        className="mt-3.5 w-full rounded-xl bg-[var(--orange)] p-[15px] text-base font-bold text-[#0a0a0c] shadow-[0_10px_30px_rgba(255,94,26,.4)] transition-transform hover:-translate-y-0.5 disabled:opacity-70"
      >
        {busy ? "Booking…" : "Confirm booking →"}
      </button>
      <div className="mt-[13px] text-center font-mono text-[10.5px] tracking-[0.08em] text-[#6b6b74]">
        No card needed · pay at the arena
      </div>
    </ModalShell>
  );
}

function SumRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-center justify-between text-sm">
      <span className="text-[#9d9da6]">{label}</span>
      <span className="font-semibold">{value}</span>
    </div>
  );
}

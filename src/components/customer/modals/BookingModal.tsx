"use client";

import { useState } from "react";
import type { Session } from "@/types";
import type { BookingPending } from "../booking/BookingSection";
import { useCreateBooking, useQuote } from "@/lib/hooks";
import { useToast } from "@/components/ui";
import { ModalShell, ModalError } from "./ModalShell";
import { PromoPrice } from "./PromoPrice";

/**
 * Confirms the grid's pending booking for the logged-in customer. Booking
 * requires an account: a logged-out visitor is sent to log in / sign up first
 * (BookingSection keeps the selection and reopens this modal afterwards).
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
  const [err, setErr] = useState("");
  // Covers the request so a double-click can't fire twice.
  const [busy, setBusy] = useState(false);

  // Clear any prior error on the closed→open edge (render-time, no effect).
  const [wasOpen, setWasOpen] = useState(open);
  const [promo, setPromo] = useState("");
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) {
      setErr("");
      setPromo("");
    }
  }

  // The server's price for this customer (deals / promo code / membership).
  const quote = useQuote(
    open && session && pending
      ? {
          kind: "booking",
          tables: pending.tables,
          dateISO: pending.dateISO,
          startMin: pending.startMin,
          endMin: pending.endMin,
          session: pending.session,
          promoCode: promo,
        }
      : null,
  );
  const codeOk = !promo || quote.data?.codeStatus !== "invalid";

  if (!pending) return null;

  const place = async () => {
    if (busy || !session) return;
    if (!pending.tables.length) {
      setErr("Select at least one available table.");
      return;
    }
    setBusy(true);
    setErr("");
    try {
      await createBooking.mutateAsync({
        phone: session.phone,
        firstName: session.firstName,
        lastName: session.lastName,
        tables: pending.tables,
        dateISO: pending.dateISO,
        startMin: pending.startMin,
        endMin: pending.endMin,
        durLabel: pending.durLabel,
        session: pending.session,
        total: quote.data?.total ?? pending.total,
        status: "confirmed",
        // Only send a code the server accepted (an invalid one would refuse the booking).
        promoCode: codeOk ? promo : "",
      });
      const n = pending.tables.length;
      toast(`${n} ${n === 1 ? "table booked!" : "tables booked!"}`, "success");
      onPlaced();
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Something went wrong. Please try again.");
    } finally {
      setBusy(false);
    }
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
        <SumRow label="Session" value={pending.sessionLabel} />
        <PromoPrice
          key={open ? "open" : "closed"}
          quote={quote.data}
          fallbackTotal={pending.total}
          appliedCode={promo}
          onApply={setPromo}
          loading={quote.isFetching}
        />
      </div>

      {session ? (
        <div className="mb-[18px] flex items-center gap-2.5 rounded-[11px] border border-[rgba(198,255,0,0.2)] bg-[rgba(198,255,0,0.07)] px-3.5 py-3 text-[13.5px] text-[#cfe98a]">
          <span className="h-[7px] w-[7px] rounded-full bg-[var(--acid)]" />
          {/* One text node: in a flex row, separate runs would drop the space before "—". */}
          <span>{`Booking as ${session.firstName} — you'll find it under My bookings.`}</span>
        </div>
      ) : (
        <div className="mb-[18px] rounded-[11px] border border-white/10 bg-white/[0.03] px-3.5 py-3 text-[13.5px] text-[#c8c8cf]">
          Booking needs a free account.{" "}
          <button
            type="button"
            onClick={onRequestLogin}
            className="font-semibold text-[var(--orange-2)] underline"
          >
            Log in or sign up
          </button>
        </div>
      )}

      <ModalError message={err} />

      <button
        type="button"
        data-testid="book-confirm"
        onClick={() => void place()}
        disabled={busy || !session}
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

"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import type { Booking, Config, Session } from "@/types";
import type { BookingPending } from "../booking/BookingSection";
import { useBookings, useCreateBooking, useQuote, useSubmitPayment } from "@/lib/hooks";
import { useToast } from "@/components/ui";
import { money } from "@/lib/format";
import { APPROVAL_MINUTES, approvalDeadline } from "@/lib/bookingStatus";
import { SentCard } from "./SentCard";
import { CalendarButton } from "./CalendarButton";
import { ModalShell, ModalError } from "./ModalShell";
import { ConfirmDialog } from "./ConfirmDialog";
import { PromoPrice } from "./PromoPrice";
import { BankTransfer } from "./BankTransfer";
import { codeRejected } from "@/lib/discounts";

/** Re-render every second while a countdown is visible. */
function subscribeSecond(cb: () => void) {
  const id = setInterval(cb, 1000);
  return () => clearInterval(id);
}
const nowSec = () => Math.floor(Date.now() / 1000);
// Server/hydration snapshot must be stable (a changing value makes React warn and re-render).
const serverSec = () => 0;

/**
 * Books the grid's pending slot through the WhatsApp payment flow
 * (docs/14-whatsapp-booking.md): summary + price (deals / promo code) → (log in)
 * → **hold** the slot for 10 min → pay by bank transfer and upload the
 * screenshot → staff approve on WhatsApp (auto-confirms after 15 min) →
 * confirmed. The modal follows the live booking status by polling.
 */
export function BookingModal({
  open,
  onClose,
  session,
  pending,
  config,
  onPlaced,
  onRequestLogin,
}: {
  open: boolean;
  onClose: () => void;
  session: Session | null;
  pending: BookingPending | null;
  /** For the bank-transfer details (Settings tab). */
  config: Config;
  /** Called once the booking is confirmed (drives the summary success state). */
  onPlaced: () => void;
  onRequestLogin: () => void;
}) {
  const { toast } = useToast();
  const createBooking = useCreateBooking();
  const submitPayment = useSubmitPayment();
  const [heldId, setHeldId] = useState<string | null>(null);
  /** Who made the hold + for which slot (key), so a new slot / another login starts fresh. */
  const [heldFor, setHeldFor] = useState<{ phone: string; key: string } | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const [promo, setPromo] = useState("");
  const [err, setErr] = useState("");
  // Closing mid-payment (a stray tap outside, ×, Esc) asks first (client, 2027-01-02).
  const [askLeave, setAskLeave] = useState(false);
  const announced = useRef<string | null>(null);

  // Follow our booking live while it's held / awaiting approval.
  const { data: bookings } = useBookings({ pollMs: heldId ? 5000 : undefined });
  const booking: Booking | undefined = heldId ? bookings?.find((b) => b.id === heldId) : undefined;
  const status = booking?.status;
  const now = useSyncExternalStore(subscribeSecond, nowSec, serverSec);

  // Start fresh on the closed→open edge, unless the SAME customer reopens the
  // SAME slot mid-flow (held / awaiting). Another slot or another login never
  // sees an earlier booking's "payment received" state; that booking carries
  // on and is listed under My bookings.
  const [wasOpen, setWasOpen] = useState(open);
  const resume =
    !!heldFor && !!pending && heldFor.phone === session?.phone && heldFor.key === slotKey(pending) &&
    !!status && !["confirmed", "denied", "expired", "cancelled"].includes(status);
  const reset = () => {
    setHeldId(null);
    setHeldFor(null);
    setFile(null);
    setPromo("");
    setErr("");
  };
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open && !resume) reset();
  }
  // Logged out / switched account while open → never show their booking.
  if (heldFor && heldFor.phone !== session?.phone) reset();

  // The server's price for this customer (deals / promo code / membership).
  const quote = useQuote(
    open && session && pending && !heldId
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
  const codeOk = !promo || !codeRejected(quote.data?.codeStatus);

  // Announce the outcome once per booking (toast + summary success state).
  const outcomeKey = heldId && (status === "confirmed" || status === "denied") ? `${heldId}:${status}` : null;
  useEffect(() => {
    if (!outcomeKey || announced.current === outcomeKey) return;
    announced.current = outcomeKey;
    if (outcomeKey.endsWith(":confirmed")) {
      toast("Booking confirmed! We've sent the details on WhatsApp.", "success");
      onPlaced();
    } else {
      toast("Payment couldn't be verified — we'll contact you about a refund.", "error");
    }
  }, [outcomeKey, toast, onPlaced]);

  if (!pending) return null;

  const hold = async () => {
    if (!session || createBooking.isPending) return;
    if (!pending.tables.length) return setErr("Select at least one available table.");
    setErr("");
    try {
      const b = await createBooking.mutateAsync({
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
        status: "held",
        // Only send a code the server accepted (an invalid one would refuse the booking).
        promoCode: codeOk ? promo : "",
      });
      setHeldId(b.id);
      setHeldFor({ phone: session.phone, key: slotKey(pending) });
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Couldn't hold the slot. Please try again.");
    }
  };

  const pay = async () => {
    if (!heldId || !file) return setErr("Please attach your payment screenshot first.");
    setErr("");
    try {
      await submitPayment.mutateAsync({ id: heldId, file });
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Upload failed. Please try again.");
    }
  };

  const secsLeft = (iso?: string) => (iso ? Math.max(0, Math.floor(Date.parse(iso) / 1000) - now) : 0);
  // Seconds until an awaiting booking confirms by itself (15 min after the screenshot).
  const deadline = booking ? approvalDeadline(booking) : null;
  const autoLeft = deadline ? Math.max(0, Math.floor(deadline / 1000) - now) : null;
  const mmss = (s: number) => `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
  const total = booking?.total ?? quote.data?.total ?? pending.total;

  return (
    <ModalShell
      open={open}
      onClose={() => (heldId && status === "held" && !submitPayment.isPending ? setAskLeave(true) : onClose())}
      maxWidth="max-w-[460px]"
      testId="booking-modal"
    >
      {askLeave && heldId && status === "held" && (
        <ConfirmDialog
          title="Leave payment?"
          testId="leave-dialog"
          keepLabel="Stay"
          confirmLabel="Leave"
          onClose={() => setAskLeave(false)}
          onConfirm={() => {
            setAskLeave(false);
            onClose();
          }}
        >
          Your table stays on hold for the rest of the 10 minutes. You can finish paying from <b className="text-white">My bookings</b>.
        </ConfirmDialog>
      )}
      <div className="mb-2 font-mono text-[11px] uppercase tracking-[0.16em] text-[var(--orange-2)]">
        {!heldId ? "Book this slot" : status === "confirmed" ? "Confirmed" : "Complete your booking"}
      </div>
      <h3 className="mb-[18px] font-display text-[26px] uppercase">{pending.tableLabel}</h3>

      <div className="mb-5 flex flex-col gap-[9px] rounded-[14px] border border-white/[0.08] bg-white/[0.03] px-[18px] py-4">
        <SumRow label="Day" value={pending.sumDate} />
        <SumRow label="Time" value={pending.rangeLabel} />
        <SumRow label="Duration" value={pending.durLabel} />
        <SumRow label="Session" value={pending.sessionLabel} />
        {heldId ? (
          <div className="mt-[3px] flex items-center justify-between border-t border-white/10 pt-[9px] text-[15px]">
            <span className="text-[#9d9da6]">Total</span>
            <span data-testid="booking-total" className="font-display text-[22px] text-[var(--orange-2)]">
              {money(total)}
            </span>
          </div>
        ) : (
          <PromoPrice
            key={open ? "open" : "closed"}
            quote={quote.data}
            fallbackTotal={pending.total}
            appliedCode={promo}
            onApply={setPromo}
            loading={quote.isFetching}
          />
        )}
      </div>

      {!heldId && (
        <div
          data-testid="student-discount"
          className="mb-[14px] flex gap-2.5 rounded-[11px] border border-[rgba(125,255,192,0.22)] bg-[rgba(125,255,192,0.06)] px-3.5 py-3 text-[13px] leading-[1.5] text-[#c8f5dd]"
        >
          <span aria-hidden className="text-base leading-none">🎓</span>
          <span>
            <b className="text-[#7dffc0]">Are you a student?</b> Get a 25% discount when booking Monday to Thursday
            between 4 PM and 7 PM. Please bring your valid student ID card to avail of the discount.
          </span>
        </div>
      )}

      {/* 1. Not logged in → log in / sign up first. */}
      {!heldId && !session && (
        <>
          <Note>Booking needs a free account — log in, or sign up in under a minute.</Note>
          <Primary testId="book-login" onClick={onRequestLogin}>
            Log in / Sign up →
          </Primary>
        </>
      )}

      {/* 2. Logged in → hold the slot. */}
      {!heldId && session && (
        <>
          <Note>
            {`We'll hold it for 10 minutes while you pay ${money(quote.data?.total ?? pending.total)} by bank transfer and upload the screenshot. Booking as ${session.firstName} (${session.phone}).`}
          </Note>
          <Primary testId="book-confirm" onClick={() => void hold()} pending={createBooking.isPending}>
            Hold slot for 10 minutes →
          </Primary>
        </>
      )}

      {/* 3. Held → pay + upload. */}
      {heldId && status === "held" && (
        <div data-testid="book-pay" className="flex flex-col gap-3">
          <div className="flex items-center justify-between rounded-[11px] border border-[rgba(255,94,26,0.3)] bg-[rgba(255,94,26,0.08)] px-3.5 py-2.5 text-[13.5px]">
            <span>Slot held — pay within</span>
            <span data-testid="hold-countdown" className="font-mono text-[17px] font-bold text-[var(--orange-2)]">
              {mmss(secsLeft(booking?.holdExpiresAt))}
            </span>
          </div>
          <BankTransfer config={config} total={total} file={file} onFile={setFile} />
          <Primary testId="book-submit" onClick={() => void pay()} pending={submitPayment.isPending} disabled={!file}>
            {file ? "Send for approval →" : "Attach screenshot first"}
          </Primary>
        </div>
      )}

      {/* 4. Awaiting staff approval / outcomes. */}
      {heldId && status === "awaiting" && (
        <SentCard
          testId="book-awaiting"
          title="Request sent"
          steps={["Slot held", "Payment sent", "Club confirms"]}
          secsLeft={autoLeft}
        >
          Smashers is checking your payment. You&apos;ll get a <b className="text-white">WhatsApp confirmation</b>, usually
          within {APPROVAL_MINUTES} minutes. Your slot stays reserved — you can close this window.
        </SentCard>
      )}
      {heldId && status === "confirmed" && (
        <>
          <Note testId="book-confirmed" tone="ok">
            ✓ You&apos;re booked! Details are in <b>My bookings</b> and on WhatsApp. See you at the club.
          </Note>
          {booking && (
            <div className="-mt-1 mb-[14px] flex justify-center">
              <CalendarButton
                testId="book-calendar"
                event={{
                  uid: booking.id,
                  title: "Table tennis at Smashers",
                  details: "Smashers Table Tennis Club",
                  location: config.address,
                  dateISO: booking.dateISO,
                  startMin: booking.startMin,
                  endMin: booking.endMin,
                }}
              />
            </div>
          )}
        </>
      )}
      {heldId && status === "denied" && (
        <Note tone="bad">We couldn&apos;t verify this payment. Our team will contact you on WhatsApp about a refund.</Note>
      )}
      {heldId && status === "expired" && (
        <Note tone="bad">The 10-minute hold expired before payment. Pick the slot again to retry.</Note>
      )}
      {heldId && status && status !== "held" && (
        <button
          type="button"
          data-testid="book-done"
          onClick={onClose}
          className="w-full rounded-xl border border-white/15 p-[13px] text-[15px] font-semibold text-[#f4f4f2] transition-colors hover:border-white/30"
        >
          Done
        </button>
      )}

      <ModalError message={err} />
      {!heldId && (
        <div className="mt-[13px] text-center font-mono text-[10.5px] tracking-[0.08em] text-[#85858d]">
          Pay by bank transfer · confirmed on WhatsApp
        </div>
      )}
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

function Note({
  children,
  tone = "info",
  testId,
}: {
  children: React.ReactNode;
  tone?: "info" | "ok" | "bad";
  testId?: string;
}) {
  const cls =
    tone === "ok"
      ? "border-[rgba(198,255,0,0.25)] bg-[rgba(198,255,0,0.08)] text-[#dfffa0]"
      : tone === "bad"
        ? "border-[rgba(255,138,122,0.3)] bg-[rgba(255,138,122,0.08)] text-[#ffb3a7]"
        : "border-white/[0.08] bg-white/[0.03] text-[#c8c8cf]";
  return (
    <div data-testid={testId} className={`mb-[14px] rounded-[11px] border px-3.5 py-3 text-[13.5px] leading-[1.55] ${cls}`}>
      {children}
    </div>
  );
}

function Primary({
  children,
  onClick,
  pending,
  disabled,
  testId,
}: {
  children: React.ReactNode;
  onClick: () => void;
  pending?: boolean;
  disabled?: boolean;
  testId: string;
}) {
  return (
    <button
      type="button"
      data-testid={testId}
      onClick={onClick}
      disabled={pending || disabled}
      className="w-full rounded-xl bg-[var(--orange)] p-[15px] text-base font-bold text-[#0a0a0c] shadow-[0_10px_30px_rgba(255,94,26,.4)] transition-transform hover:-translate-y-0.5 disabled:translate-y-0 disabled:cursor-not-allowed disabled:bg-[#33333b] disabled:text-[#85858d] disabled:shadow-none"
    >
      {pending ? "Please wait…" : children}
    </button>
  );
}

/**
 * Identifies a picked slot by date + time + session. Not by tables: once held,
 * our own table shows as taken, so the re-picked selection no longer lists it.
 */
function slotKey(p: BookingPending): string {
  return [p.dateISO, p.startMin, p.endMin, p.session].join("|");
}

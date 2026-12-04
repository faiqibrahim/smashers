"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import type { Booking, Config, Session } from "@/types";
import type { BookingPending } from "../booking/BookingSection";
import { useBookings, useCreateBooking, useQuote, useSubmitPayment } from "@/lib/hooks";
import { useToast } from "@/components/ui";
import { money } from "@/lib/format";
import { APPROVAL_MINUTES } from "@/lib/bookingStatus";
import { ModalShell, ModalError } from "./ModalShell";
import { PromoPrice } from "./PromoPrice";

/** Re-render every second while a countdown is visible. */
function subscribeSecond(cb: () => void) {
  const id = setInterval(cb, 1000);
  return () => clearInterval(id);
}
const nowSec = () => Math.floor(Date.now() / 1000);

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
  const [file, setFile] = useState<File | null>(null);
  const [promo, setPromo] = useState("");
  const [err, setErr] = useState("");
  const announced = useRef<string | null>(null);

  // Follow our booking live while it's held / awaiting approval.
  const { data: bookings } = useBookings({ pollMs: heldId ? 5000 : undefined });
  const booking: Booking | undefined = heldId ? bookings?.find((b) => b.id === heldId) : undefined;
  const status = booking?.status;
  const now = useSyncExternalStore(subscribeSecond, nowSec, nowSec);

  // Start fresh on the closed→open edge, unless a booking is mid-flow.
  const [wasOpen, setWasOpen] = useState(open);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open && (!status || ["confirmed", "denied", "expired", "cancelled"].includes(status))) {
      setHeldId(null);
      setFile(null);
      setPromo("");
      setErr("");
    }
  }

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
  const codeOk = !promo || quote.data?.codeStatus !== "invalid";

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
  const mmss = (s: number) => `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
  const total = booking?.total ?? quote.data?.total ?? pending.total;
  const bankReady = !!(config.bankAccountNumber && config.bankAccountTitle);

  return (
    <ModalShell open={open} onClose={onClose} maxWidth="max-w-[460px]" testId="booking-modal">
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

      {/* 1. Not logged in → WhatsApp login first. */}
      {!heldId && !session && (
        <>
          <Note>Booking needs a free account — log in with your WhatsApp number, it takes a few seconds.</Note>
          <Primary testId="book-login" onClick={onRequestLogin}>
            Log in with WhatsApp →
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
          <div className="rounded-[11px] border border-white/[0.08] bg-white/[0.03] px-3.5 py-3 text-[13.5px] leading-[1.7]">
            <div className="mb-1 font-mono text-[11px] tracking-[0.14em] text-[#9d9da6]">TRANSFER {money(total)} TO</div>
            {bankReady ? (
              <>
                <div>{config.bankName}</div>
                <div className="font-semibold">{config.bankAccountTitle}</div>
                <div className="flex items-center justify-between gap-2">
                  <span data-testid="bank-account" className="select-all break-words font-mono">
                    {config.bankAccountNumber}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      void navigator.clipboard?.writeText(config.bankAccountNumber);
                      toast("Account number copied", "info");
                    }}
                    className="shrink-0 rounded-md border border-white/15 px-2 py-1 font-mono text-[10.5px] tracking-[0.08em] text-[#c8c8cf] hover:border-white/30"
                  >
                    COPY
                  </button>
                </div>
              </>
            ) : (
              <div className="text-[#9d9da6]">Bank details coming soon — contact us on {config.contactPhone}.</div>
            )}
          </div>
          <label
            className={`flex cursor-pointer items-center gap-3 rounded-[11px] border border-dashed px-3.5 py-3 text-[13.5px] transition-colors ${
              file ? "border-[rgba(198,255,0,0.35)] bg-[rgba(198,255,0,0.05)]" : "border-white/20 hover:border-white/35"
            }`}
          >
            <span className="text-lg">{file ? "✓" : "⬆"}</span>
            <span className="min-w-0 flex-1">
              <span className="block font-semibold text-[#f4f4f2]">
                {file ? "Screenshot attached" : "Attach your payment screenshot"}
              </span>
              <span className="block truncate text-[12px] text-[#9d9da6]">
                {file ? file.name : "JPG, PNG or HEIC · max 5 MB"}
              </span>
            </span>
            <input
              data-testid="book-file"
              type="file"
              accept="image/*"
              onChange={(e) => setFile(e.target.files?.[0] ?? null)}
              className="sr-only"
            />
          </label>
          <Primary testId="book-submit" onClick={() => void pay()} pending={submitPayment.isPending} disabled={!file}>
            {file ? "Send for approval →" : "Attach screenshot first"}
          </Primary>
        </div>
      )}

      {/* 4. Awaiting staff approval / outcomes. */}
      {heldId && status === "awaiting" && (
        <Note testId="book-awaiting">
          <b>Payment received.</b>{" "}Smashers is checking it now — you&apos;ll get a WhatsApp confirmation, usually
          within {APPROVAL_MINUTES} minutes. Your slot stays reserved meanwhile; you can close this window.
        </Note>
      )}
      {heldId && status === "confirmed" && (
        <Note testId="book-confirmed" tone="ok">
          ✓ You&apos;re booked! Details are in <b>My bookings</b> and on WhatsApp. See you at the club.
        </Note>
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
        <div className="mt-[13px] text-center font-mono text-[10.5px] tracking-[0.08em] text-[#6b6b74]">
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

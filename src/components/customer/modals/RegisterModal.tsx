"use client";

import { useMemo, useState } from "react";
import type { ArenaEvent, Config, Registration, Session } from "@/types";
import { useCreateRegistration, useQuote } from "@/lib/hooks";
import { useToast } from "@/components/ui";
import { regDayOptions, registrationTotal } from "@/lib/events";
import { money } from "@/lib/format";
import { clockLabel } from "@/lib/time";
import { fromISODate } from "@/lib/date";
import { ModalShell, ModalError } from "./ModalShell";
import { PromoPrice } from "./PromoPrice";
import { BankTransfer } from "./BankTransfer";

/**
 * Register for an event **by day**: the event's next days (e.g. Sat 6 Dec, Sun
 * 7 Dec) as checkboxes and a live total (fee × days). Paid days follow the
 * booking payment flow without a hold: transfer the total, attach the
 * screenshot, submit → pending until staff Confirm/Deny on WhatsApp
 * (docs/14-whatsapp-booking.md). Days already registered or full are shown but
 * can't be picked. The server re-checks the days and recomputes the total.
 */
export function RegisterModal({
  open,
  onClose,
  event,
  session,
  registrations,
  today,
  nowMin,
  config,
}: {
  open: boolean;
  onClose: () => void;
  event: ArenaEvent | null;
  session: Session | null;
  registrations: Registration[];
  today: string | null;
  /** Arena minutes past midnight: today's day closes once the event starts. */
  nowMin?: number;
  /** Bank-transfer details (Settings tab). */
  config: Config;
}) {
  const { toast } = useToast();
  const createReg = useCreateRegistration();
  const [picked, setPicked] = useState<string[]>([]);
  const [err, setErr] = useState("");
  const [file, setFile] = useState<File | null>(null);
  /** Submitted and waiting for staff approval (shown until the modal closes). */
  const [sent, setSent] = useState<Registration | null>(null);
  /** The customer changed the ticks themselves (don't re-tick a one-day event). */
  const [touched, setTouched] = useState(false);

  // Reset the picks on the closed→open edge (render-time, no effect).
  const [wasOpen, setWasOpen] = useState(open);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) {
      setPicked([]);
      setErr("");
      setFile(null);
      setSent(null);
      setTouched(false);
    }
  }

  // The server's price for this customer (automatic deals / membership; no promo codes for events).
  const quote = useQuote(
    open && session && event && picked.length && event.fee > 0
      ? { kind: "event", eventId: event.id, dates: picked }
      : null,
  );

  const options = useMemo(
    () =>
      event && today
        ? regDayOptions({ event, registrations, phone: session?.phone ?? null, today, nowMin })
        : [],
    [event, registrations, session, today, nowMin],
  );
  // A one-day event: its only open day is ticked already.
  const onlyDay = options.length === 1 && !options[0].registered && !options[0].full ? options[0].dateISO : null;
  if (open && onlyDay && !picked.length && !sent && !touched) setPicked([onlyDay]);

  if (!event) return null;
  const total = registrationTotal(event, picked.length);
  // What the customer pays after any discount (the server decides).
  const due = picked.length && quote.data?.base === total ? quote.data.total : total;
  const needsPayment = due > 0;
  const toggle = (d: string) => {
    setTouched(true);
    setPicked((p) => (p.includes(d) ? p.filter((x) => x !== d) : [...p, d].sort()));
  };

  const confirm = () => {
    if (!session || !picked.length || createReg.isPending) return;
    if (needsPayment && !file) return setErr("Please attach your payment screenshot first.");
    setErr("");
    createReg.mutate(
      {
        phone: session.phone,
        name: `${session.firstName} ${session.lastName}`,
        eventName: event.id,
        dates: picked,
        ...(needsPayment && file ? { file } : {}),
      },
      {
        onSuccess: (reg) => {
          if (reg.status === "awaiting") {
            setSent(reg);
            toast("Payment sent — we'll confirm your registration on WhatsApp", "success");
          } else {
            toast(`Registered for ${event.title}!`, "success");
            onClose();
          }
        },
        onError: (e) => setErr(e.message),
      },
    );
  };

  if (sent) {
    return (
      <ModalShell open={open} onClose={onClose} maxWidth="max-w-[460px]" testId="register-modal">
        <div className="mb-2 font-mono text-[11px] uppercase tracking-[0.16em] text-[var(--orange-2)]">Registration sent</div>
        <h3 className="mb-4 pr-8 font-display text-[26px] uppercase leading-[1.05]">{event.title}</h3>
        <div
          data-testid="reg-awaiting"
          className="mb-4 rounded-[11px] border border-white/[0.08] bg-white/[0.03] px-3.5 py-3 text-[13.5px] leading-[1.55] text-[#c8c8cf]"
        >
          <b>Payment received.</b> Your registration is <b>pending</b>{" "}until Smashers checks the payment — you&apos;ll get
          a WhatsApp message once it&apos;s approved. You can see it under <b>My bookings</b>.
        </div>
        <button
          type="button"
          data-testid="reg-done"
          onClick={onClose}
          className="w-full rounded-xl border border-white/15 p-[13px] text-[15px] font-semibold text-[#f4f4f2] transition-colors hover:border-white/30"
        >
          Done
        </button>
      </ModalShell>
    );
  }

  return (
    <ModalShell open={open} onClose={onClose} maxWidth="max-w-[460px]" testId="register-modal">
      <div className="mb-2 font-mono text-[11px] uppercase tracking-[0.16em] text-[var(--orange-2)]">
        Register
      </div>
      <h3 className="mb-3 pr-8 font-display text-[26px] uppercase leading-[1.05]">{event.title}</h3>
      {/* This event's own details (Events tab) — never another event's. */}
      <dl data-testid="reg-details" className="mb-4 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 rounded-[11px] border border-white/[0.08] bg-white/[0.03] px-3.5 py-3 text-[13px]">
        <dt className="font-mono text-[10.5px] uppercase tracking-[0.12em] leading-[1.9] text-[#6b6b74]">When</dt>
        <dd data-testid="reg-when" className="text-[#e8e8ec]">{eventWhen(event)}</dd>
        <dt className="font-mono text-[10.5px] uppercase tracking-[0.12em] leading-[1.9] text-[#6b6b74]">Time</dt>
        {/* The real start–end from the sheet (the free-text `time` label can be out of date). */}
        <dd data-testid="reg-time" className="text-[#e8e8ec]">{`${clockLabel(event.startMin)} – ${clockLabel(event.endMin)}`}</dd>
        <dt className="font-mono text-[10.5px] uppercase tracking-[0.12em] leading-[1.9] text-[#6b6b74]">Fee</dt>
        <dd data-testid="reg-fee" className="text-[#e8e8ec]">{event.fee > 0 ? `${money(event.fee)} per day` : event.price || "Free"}</dd>
      </dl>
      {event.desc && <p className="mb-4 text-[13px] leading-[1.5] text-[#9d9da6]">{event.desc}</p>}
      <p className="mb-3 text-[13.5px] text-[#c8c8cf]">Pick the days you&apos;ll play.</p>

      {options.length === 0 ? (
        <div className="mb-4 rounded-xl border border-dashed border-white/10 p-4 text-center text-[13.5px] text-[#9d9da6]">
          No upcoming days to register for right now.
        </div>
      ) : (
        <div className="mb-5 flex flex-col gap-2" role="group" aria-label="Event days">
          {options.map((o) => {
            const disabled = o.registered || o.full;
            const on = o.registered || picked.includes(o.dateISO);
            return (
              <label
                key={o.dateISO}
                data-testid={`reg-day-${o.dateISO}`}
                className={`flex items-center gap-3 rounded-[11px] border px-3.5 py-3 text-sm transition-colors ${
                  disabled ? "cursor-default opacity-60" : "cursor-pointer"
                } ${
                  on && !disabled
                    ? "border-[var(--orange)] bg-[rgba(255,94,26,0.12)]"
                    : "border-white/[0.1] bg-white/[0.03] hover:border-white/25"
                }`}
              >
                <input
                  type="checkbox"
                  checked={on}
                  disabled={disabled}
                  onChange={() => toggle(o.dateISO)}
                  className="h-4 w-4 accent-[var(--orange)]"
                />
                <span className="flex-1 font-semibold">{o.label}</span>
                {o.note && (
                  <span
                    className={`font-mono text-[10.5px] tracking-[0.06em] ${
                      o.registered ? "text-[var(--acid)]" : o.full ? "text-[#ff8a7a]" : "text-[#9d9da6]"
                    }`}
                  >
                    {o.note.toUpperCase()}
                  </span>
                )}
              </label>
            );
          })}
        </div>
      )}

      <div className="flex flex-col gap-[9px]">
        <PromoPrice
          key={open ? "open" : "closed"}
          // A quote for other days would be stale: only show it for the current picks.
          quote={picked.length && quote.data?.base === total ? quote.data : undefined}
          fallbackTotal={total}
          appliedCode=""
          onApply={() => {}}
          allowCode={false}
          loading={quote.isFetching}
          totalLabel={`Total · ${picked.length} ${picked.length === 1 ? "day" : "days"}`}
          totalTestId="reg-total"
          what="registration"
        />
      </div>

      {picked.length > 0 && needsPayment && (
        <div data-testid="reg-pay" className="mt-4 flex flex-col gap-3">
          <BankTransfer config={config} total={due} file={file} onFile={setFile} testId="reg-file" />
        </div>
      )}

      <ModalError message={err} />

      <button
        type="button"
        data-testid="reg-confirm"
        onClick={confirm}
        disabled={!picked.length || createReg.isPending || (needsPayment && !file)}
        className="mt-4 w-full rounded-xl bg-[var(--orange)] p-[15px] text-base font-bold text-[#0a0a0c] shadow-[0_10px_30px_rgba(255,94,26,.4)] transition-transform hover:-translate-y-0.5 disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:translate-y-0"
      >
        {createReg.isPending
          ? "Sending…"
          : !needsPayment
            ? "Confirm registration →"
            : file
              ? "Send for approval →"
              : picked.length
                ? "Attach screenshot first"
                : "Pick your days"}
      </button>
      <div className="mt-[13px] text-center font-mono text-[10.5px] tracking-[0.08em] text-[#6b6b74]">
        {needsPayment || (!picked.length && event.fee > 0)
          ? "Pay by bank transfer · confirmed on WhatsApp"
          : "Free · no payment needed"}
      </div>
    </ModalShell>
  );
}

const DAY_FULL = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const MONTH_FULL = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

/** "Saturday 9 January 2027" for a dated event; "Every Saturday & Sunday" for a weekly one. */
export function eventWhen(e: ArenaEvent): string {
  if (e.dateISO) {
    const d = fromISODate(e.dateISO);
    return `${DAY_FULL[d.getDay()]} ${d.getDate()} ${MONTH_FULL[d.getMonth()]} ${d.getFullYear()}`;
  }
  const days = [...(e.days ?? [])].sort((a, b) => ((a + 6) % 7) - ((b + 6) % 7));
  if (!days.length) return "See the dates below";
  if (days.length === 7) return "Every day";
  return `Every ${days.map((d) => DAY_FULL[d]).join(" & ")}`;
}

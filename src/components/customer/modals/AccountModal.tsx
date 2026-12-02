"use client";

import { useMemo, useState } from "react";
import type { ArenaEvent, Session } from "@/types";
import {
  useBookings,
  useRegistrations,
  useUpdateBooking,
  useLogout,
  useSubmitPayment,
} from "@/lib/hooks";
import { useToast } from "@/components/ui";
import { buildAccountView, type AccountBookingRow } from "@/lib/events";
import { todayISO } from "@/lib/date";
import { ModalShell } from "./ModalShell";

/**
 * The logged-in user's account: upcoming bookings (cancellable), past visits,
 * and event registrations, plus sign-out. Cancellation patches the booking via
 * `useUpdateBooking`; sign-out clears the session. Mirrors the design's account
 * panel + `cancelBooking`/`logout`.
 */
export function AccountModal({
  open,
  onClose,
  session,
  events,
}: {
  open: boolean;
  onClose: () => void;
  session: Session | null;
  events: ArenaEvent[];
}) {
  const { toast } = useToast();
  // Poll while anything of ours is held / awaiting approval so statuses stay live.
  const [poll, setPoll] = useState(false);
  const { data: bookingsData } = useBookings({ pollMs: open && poll ? 5000 : undefined });
  const submitPayment = useSubmitPayment();
  const { data: regsData } = useRegistrations();
  const updateBooking = useUpdateBooking();
  const logout = useLogout();

  const view = useMemo(
    () =>
      buildAccountView({
        bookings: bookingsData ?? [],
        registrations: regsData ?? [],
        events,
        session,
        today: todayISO(),
      }),
    [bookingsData, regsData, events, session],
  );

  const pendingStatus = view.upcoming.some((r) => r.status === "held" || r.status === "awaiting");
  if (pendingStatus !== poll) setPoll(pendingStatus);

  const pay = (id: string, file: File) => {
    submitPayment.mutate(
      { id, file },
      {
        onSuccess: () => toast("Payment sent — we'll confirm on WhatsApp shortly", "success"),
        onError: (e) => toast(e.message, "error"),
      },
    );
  };

  const cancel = (id: string) => {
    updateBooking.mutate(
      { id, patch: { status: "cancelled", cancelledBy: "user" } },
      {
        onSuccess: () => toast("Booking cancelled", "warn"),
        onError: (e) => toast(e.message, "error"),
      },
    );
  };

  const signOut = () => {
    logout.mutate(undefined, {
      onSuccess: () => {
        toast("Signed out", "info");
        onClose();
      },
    });
  };

  return (
    <ModalShell open={open} onClose={onClose} maxWidth="max-w-[580px]" align="top" testId="account-modal">
      <div className="mb-6 flex items-end justify-between pr-[30px]">
        <div>
          <div className="mb-1.5 font-mono text-[11px] tracking-[0.16em] text-[var(--orange-2)]">
            Your account
          </div>
          <h3 className="font-display text-[30px] uppercase">Hi, {session?.firstName}</h3>
        </div>
        <button
          type="button"
          data-testid="account-logout"
          onClick={signOut}
          className="rounded-[9px] border border-white/[0.12] bg-white/[0.05] px-3.5 py-[9px] font-mono text-[11px] tracking-[0.1em] text-[#c8c8cf] transition-colors hover:text-white"
        >
          LOG OUT
        </button>
      </div>

      <SectionLabel className="text-[var(--acid)]">Upcoming</SectionLabel>
      <div className="mb-[26px] flex flex-col gap-2.5">
        {view.upcoming.map((row) => (
          <BookingRow key={row.id} row={row} onCancel={() => cancel(row.id)} onPay={(f) => pay(row.id, f)} />
        ))}
        {view.upcoming.length === 0 && (
          <EmptyNote>
            No upcoming bookings —{" "}
            <button
              type="button"
              onClick={onClose}
              className="font-semibold text-[var(--orange-2)] underline"
            >
              book a table
            </button>
            .
          </EmptyNote>
        )}
      </div>

      <SectionLabel className="text-[#9d9da6]">Past visits</SectionLabel>
      <div className="mb-[26px] flex flex-col gap-2.5">
        {view.past.map((row) => (
          <BookingRow key={row.id} row={row} past />
        ))}
        {view.past.length === 0 && <EmptyNote>No past visits yet.</EmptyNote>}
      </div>

      <SectionLabel className="text-[#9d9da6]">Event registrations</SectionLabel>
      {view.regs.length > 0 ? (
        <div className="flex flex-col gap-2.5">
          {view.regs.map((r) => (
            <div
              key={r.id}
              className="flex items-center justify-between rounded-xl border border-white/[0.07] border-l-[3px] border-l-[var(--orange)] bg-white/[0.03] px-4 py-[13px]"
            >
              <span className="text-sm font-semibold">{r.name}</span>
              <span className="font-mono text-[11px] text-[var(--acid)]">REGISTERED</span>
            </div>
          ))}
        </div>
      ) : (
        <EmptyNote>No event registrations yet.</EmptyNote>
      )}
    </ModalShell>
  );
}

function BookingRow({
  row,
  past = false,
  onCancel,
  onPay,
}: {
  row: AccountBookingRow;
  past?: boolean;
  onCancel?: () => void;
  /** Held rows: upload the payment screenshot from here too. */
  onPay?: (file: File) => void;
}) {
  const waiting = row.status === "held" || row.status === "awaiting";
  return (
    <div
      className={`flex flex-wrap items-center gap-x-3.5 gap-y-2.5 rounded-xl border px-4 py-3.5 ${
        past ? "border-white/[0.06] bg-white/[0.02]" : "border-white/[0.07] bg-white/[0.03]"
      } ${row.cancelled ? "opacity-50" : ""}`}
    >
      <div className="min-w-[60%] flex-1">
        <div className={`text-[15px] font-bold ${past ? "text-[#c8c8cf]" : ""}`}>
          {row.title} · {row.date}
        </div>
        <div className="mt-[3px] text-[12.5px] text-[#9d9da6]">
          {row.time} · {row.meta}
        </div>
      </div>
      <div className="text-right">
        <div className={`text-sm font-bold ${past ? "text-[#c8c8cf]" : ""}`}>{row.total}</div>
        <div
          className={`mt-[3px] font-mono text-[9.5px] tracking-[0.06em] ${
            waiting ? "text-[var(--orange-2)]" : row.ok ? "text-[var(--acid)]" : "text-[#ff8a7a]"
          }`}
        >
          {row.statusLabel}
        </div>
      </div>
      {row.status === "held" && onPay && (
        <label
          data-testid={`account-pay-${row.id}`}
          className="cursor-pointer rounded-[9px] bg-[var(--orange)] px-3.5 py-[9px] text-xs font-bold text-[#0a0a0c]"
        >
          Upload payment
          <input
            type="file"
            accept="image/*"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) onPay(f);
            }}
          />
        </label>
      )}
      {row.canCancel && onCancel && (
        <button
          type="button"
          data-testid={`account-cancel-${row.id}`}
          onClick={onCancel}
          className="rounded-[9px] border border-[rgba(255,94,26,0.25)] bg-[rgba(255,94,26,0.08)] px-3.5 py-[9px] text-xs font-semibold text-[#ff8a7a] transition-colors hover:bg-[rgba(255,94,26,0.16)]"
        >
          Cancel
        </button>
      )}
    </div>
  );
}

function SectionLabel({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <div className={`mb-3 font-mono text-[11px] tracking-[0.14em] ${className}`}>{children}</div>
  );
}

function EmptyNote({ children }: { children: React.ReactNode }) {
  return (
    <div className="rounded-xl border border-dashed border-white/10 bg-white/[0.02] p-[18px] text-center text-[13.5px] text-[#9d9da6]">
      {children}
    </div>
  );
}

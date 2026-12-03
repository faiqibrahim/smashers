"use client";

import { useMemo } from "react";
import type { ArenaEvent, Session, SessionType, TableInfo } from "@/types";
import {
  useBookings,
  useRegistrations,
  useUpdateBooking,
  useLogout,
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
  tableList,
  sessions,
}: {
  open: boolean;
  onClose: () => void;
  session: Session | null;
  events: ArenaEvent[];
  tableList: TableInfo[];
  sessions: SessionType[];
}) {
  const { toast } = useToast();
  const { data: bookingsData } = useBookings();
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
        tableList,
        sessions,
      }),
    [bookingsData, regsData, events, session, tableList, sessions],
  );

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
          <BookingRow key={row.id} row={row} onCancel={() => cancel(row.id)} />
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
              className="flex items-center justify-between gap-3 rounded-xl border border-white/[0.07] border-l-[3px] border-l-[var(--orange)] bg-white/[0.03] px-4 py-[13px]"
            >
              <div className="min-w-0">
                <div className="text-sm font-semibold">{r.name}</div>
                {r.dates && <div className="mt-[3px] text-[12.5px] text-[#9d9da6]">{r.dates}</div>}
              </div>
              <div className="text-right">
                {r.total && <div className="text-sm font-bold">{r.total}</div>}
                <div className="mt-[3px] font-mono text-[11px] text-[var(--acid)]">REGISTERED</div>
              </div>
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
}: {
  row: AccountBookingRow;
  past?: boolean;
  onCancel?: () => void;
}) {
  return (
    <div
      className={`flex items-center gap-3.5 rounded-xl border px-4 py-3.5 ${
        past ? "border-white/[0.06] bg-white/[0.02]" : "border-white/[0.07] bg-white/[0.03]"
      } ${row.cancelled ? "opacity-50" : ""}`}
    >
      <div className="min-w-0 flex-1">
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
            row.ok ? "text-[var(--acid)]" : "text-[#ff8a7a]"
          }`}
        >
          {row.statusLabel}
        </div>
      </div>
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

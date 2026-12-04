"use client";

import { useMemo, useState } from "react";
import type { ArenaEvent, Session, SessionType, TableInfo } from "@/types";
import {
  useBookings,
  useRegistrations,
  useUpdateBooking,
  useLogout,
  useSubmitPayment,
} from "@/lib/hooks";
import { useToast } from "@/components/ui";
import { buildAccountView, type AccountBookingRow } from "@/lib/events";
import { arenaClock } from "@/lib/date";
import { money } from "@/lib/format";
import { ModalShell } from "./ModalShell";

/**
 * The logged-in user's account: booking history in two tabs — **Upcoming**
 * (cancellable) and **History** (completed / cancelled / no-show, with totals) —
 * each showing date, time, table, session type, duration and amount; plus event
 * registrations and sign-out. Cancellation patches the booking via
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
  cancelCutoff = 60,
}: {
  open: boolean;
  onClose: () => void;
  session: Session | null;
  events: ArenaEvent[];
  tableList: TableInfo[];
  sessions: SessionType[];
  /** Online cancellation closes this many minutes before the start. */
  cancelCutoff?: number;
}) {
  const { toast } = useToast();
  // Poll faster while any of ours is held / awaiting approval, so statuses stay live.
  const [poll, setPoll] = useState(false);
  const { data: bookingsData } = useBookings({ pollMs: open && poll ? 5000 : undefined });
  const submitPayment = useSubmitPayment();
  const { data: regsData } = useRegistrations();
  const updateBooking = useUpdateBooking();
  const logout = useLogout();
  const [tab, setTab] = useState<"upcoming" | "history">("upcoming");

  // Re-read the clock each time the modal opens (render-time, no effect).
  const [clock, setClock] = useState(() => arenaClock());
  const [wasOpen, setWasOpen] = useState(open);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) {
      setClock(arenaClock());
      setTab("upcoming");
    }
  }

  const view = useMemo(
    () =>
      buildAccountView({
        bookings: bookingsData ?? [],
        registrations: regsData ?? [],
        events,
        session,
        today: clock.dateISO,
        nowMin: clock.minutes,
        cancelCutoff,
        tableList,
        sessions,
      }),
    [bookingsData, regsData, events, session, tableList, sessions, clock, cancelCutoff],
  );
  const rows = tab === "upcoming" ? view.upcoming : view.past;
  const pendingStatus = view.upcoming.some((r) => r.status === "held" || r.status === "awaiting");
  if (pendingStatus !== poll) setPoll(pendingStatus);

  /** Held rows: upload the payment screenshot from here too (e.g. after closing the booking window). */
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

      <div className="mb-4 flex gap-1 rounded-[11px] border border-white/[0.08] bg-white/[0.03] p-1" role="tablist">
        {(
          [
            ["upcoming", "Upcoming", view.upcoming.length],
            ["history", "History", view.past.length],
          ] as const
        ).map(([id, label, n]) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={tab === id}
            data-testid={`account-tab-${id}`}
            onClick={() => setTab(id)}
            className={`flex-1 rounded-lg p-2.5 text-[13px] font-semibold transition-colors ${
              tab === id ? "bg-[var(--orange)] text-[#0a0a0c]" : "text-[#c8c8cf] hover:text-white"
            }`}
          >
            {label} <span className="font-mono text-[11px] opacity-75">({n})</span>
          </button>
        ))}
      </div>

      {tab === "history" && view.stats.sessions > 0 && (
        <div data-testid="account-stats" className="mb-3 grid grid-cols-3 gap-2 text-center">
          <Stat value={String(view.stats.sessions)} label={view.stats.sessions === 1 ? "session played" : "sessions played"} />
          <Stat value={`${view.stats.hours}`} label="hours on the table" />
          <Stat value={money(view.stats.spent)} label="total spent" />
        </div>
      )}

      {/* Fixed height: a long history scrolls inside the box, the modal stays put. */}
      <div
        className="overflow-y-auto overscroll-contain [scrollbar-width:thin] [scrollbar-color:rgba(255,255,255,0.18)_transparent] [&>*]:shrink-0 -mr-2 mb-[26px] flex max-h-[min(400px,44vh)] flex-col gap-2.5 pr-2"
        data-testid={`account-list-${tab}`}
      >
        {rows.map((row) => (
          <BookingRow
            key={row.id}
            row={row}
            past={tab === "history"}
            onCancel={tab === "upcoming" ? () => cancel(row.id) : undefined}
            onPay={tab === "upcoming" ? (f) => pay(row.id, f) : undefined}
          />
        ))}
        {rows.length === 0 &&
          (tab === "upcoming" ? (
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
          ) : (
            <EmptyNote>No past bookings yet — they&apos;ll show here after you play.</EmptyNote>
          ))}
      </div>

      <SectionLabel className="text-[#9d9da6]">Event registrations</SectionLabel>
      {view.regs.length > 0 ? (
        <div className="overflow-y-auto overscroll-contain [scrollbar-width:thin] [scrollbar-color:rgba(255,255,255,0.18)_transparent] [&>*]:shrink-0 -mr-2 flex max-h-[220px] flex-col gap-2.5 pr-2" data-testid="account-regs">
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
  onPay,
}: {
  row: AccountBookingRow;
  past?: boolean;
  onCancel?: () => void;
  /** Held rows: upload the payment screenshot. */
  onPay?: (file: File) => void;
}) {
  const waiting = row.status === "held" || row.status === "awaiting";
  const details = [
    ["Time", row.time],
    ["Session", row.session || "—"],
    ["Duration", row.duration],
  ] as const;
  return (
    <div
      data-testid={`account-booking-${row.id}`}
      className={`rounded-xl border px-4 py-3.5 ${
        past ? "border-white/[0.06] bg-white/[0.02]" : "border-white/[0.07] bg-white/[0.03]"
      } ${row.cancelled ? "opacity-60" : ""}`}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className={`text-[15px] font-bold ${past ? "text-[#d6d6dc]" : ""}`}>{row.date}</div>
          <div className="mt-[2px] font-mono text-[11px] uppercase tracking-[0.08em] text-[var(--orange-2)]">
            {row.title}
          </div>
        </div>
        <div className="shrink-0 text-right">
          <div className={`text-[15px] font-bold ${past ? "text-[#d6d6dc]" : ""}`}>{row.total}</div>
          <div
            className={`mt-[3px] font-mono text-[9.5px] uppercase tracking-[0.08em] ${
              waiting ? "text-[var(--orange-2)]" : row.ok ? "text-[var(--acid)]" : "text-[#ff8a7a]"
            }`}
          >
            {row.statusLabel}
          </div>
        </div>
      </div>
      <div className="mt-2.5 grid grid-cols-3 gap-2 border-t border-white/[0.06] pt-2.5">
        {details.map(([label, value]) => (
          <div key={label} className="min-w-0">
            <div className="font-mono text-[9.5px] uppercase tracking-[0.1em] text-[#6b6b74]">{label}</div>
            <div className="mt-0.5 text-[12.5px] leading-snug text-[#c8c8cf]">{value}</div>
          </div>
        ))}
      </div>
      {row.cancelNote && (
        <div className="mt-2.5 text-[12px] text-[#ffb38a]" data-testid={`account-cancel-note-${row.id}`}>
          {row.cancelNote}
        </div>
      )}
      {(row.deal || (row.canCancel && onCancel) || (row.status === "held" && onPay)) && (
        <div className="mt-2.5 flex flex-wrap items-center justify-between gap-3">
          <span className="text-[12px] text-[#7dffc0]">{row.deal}</span>
          {row.status === "held" && onPay && (
            <label
              data-testid={`account-pay-${row.id}`}
              className="cursor-pointer rounded-[9px] bg-[var(--orange)] px-3.5 py-[7px] text-xs font-bold text-[#0a0a0c]"
            >
              Upload payment
              <input
                type="file"
                accept="image/*"
                className="sr-only"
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
              className="rounded-[9px] border border-[rgba(255,94,26,0.25)] bg-[rgba(255,94,26,0.08)] px-3.5 py-[7px] text-xs font-semibold text-[#ff8a7a] transition-colors hover:bg-[rgba(255,94,26,0.16)]"
            >
              Cancel booking
            </button>
          )}
        </div>
      )}
    </div>
  );
}

function Stat({ value, label }: { value: string; label: string }) {
  return (
    <div className="rounded-[10px] border border-white/[0.07] bg-white/[0.03] px-2 py-2.5">
      <div className="font-display text-[19px] leading-none text-[var(--orange-2)]">{value}</div>
      <div className="mt-1 font-mono text-[9px] uppercase tracking-[0.08em] text-[#9d9da6]">{label}</div>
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

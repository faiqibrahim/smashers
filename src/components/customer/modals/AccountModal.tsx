"use client";

import { useMemo, useState } from "react";
import type { ArenaEvent, Session, SessionType, TableInfo } from "@/types";
import {
  useBookings,
  useRegistrations,
  useUpdateBooking,
  useUpdateRegistration,
  useLogout,
  useConfig,
  useSubmitPayment,
} from "@/lib/hooks";
import { BOOK_AGAIN_EVENT, type BookAgainDetail } from "@/lib/hooks/useBookingDraft";
import type { CalendarEvent } from "@/lib/calendar";
import { CalendarButton } from "./CalendarButton";
import { useToast } from "@/components/ui";
import { buildAccountView, cutoffLabel, type AccountBookingRow, type AccountRegRow } from "@/lib/events";
import { ConfirmDialog } from "./ConfirmDialog";
import { arenaClock } from "@/lib/date";
import { money } from "@/lib/format";
import { ModalShell } from "./ModalShell";
import { ProfilePanel } from "./ProfilePanel";
import { ChangeBookingDialog } from "./ChangeBookingDialog";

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
  cancelCutoff = 90,
  onForgotPassword,
}: {
  open: boolean;
  onClose: () => void;
  session: Session | null;
  events: ArenaEvent[];
  tableList: TableInfo[];
  sessions: SessionType[];
  /** Online cancellation closes this many minutes before the start. */
  cancelCutoff?: number;
  /** Profile → "Forgot your current password?": open the reset flow. */
  onForgotPassword?: () => void;
}) {
  const { toast } = useToast();
  // Poll faster while any of ours is held / awaiting approval, so statuses stay live.
  const [poll, setPoll] = useState(false);
  const { data: bookingsData } = useBookings({ pollMs: open && poll ? 5000 : undefined });
  const submitPayment = useSubmitPayment();
  const [pollRegs, setPollRegs] = useState(false);
  const { data: regsData } = useRegistrations({ pollMs: open && pollRegs ? 5000 : undefined });
  const updateBooking = useUpdateBooking();
  const updateReg = useUpdateRegistration();
  /** An unpaid hold the customer asked to release ("Release this table?"). */
  const [releaseRow, setReleaseRow] = useState<AccountBookingRow | null>(null);
  /** The cancel popup: confirm, "too late" or "cancelled" (with the refund note). */
  const [dialog, setDialog] = useState<
    | { kind: "booking" | "registration"; id: string; step: "confirm" | "blocked" | "done"; title: string }
    | null
  >(null);
  const logout = useLogout();
  const { data: config } = useConfig();
  /** The booking being moved (Change dialog). */
  const [changingId, setChangingId] = useState<string | null>(null);
  const changing = changingId ? bookingsData?.find((b) => b.id === changingId) : undefined;
  const [tab, setTab] = useState<"upcoming" | "history" | "profile">("upcoming");

  // Re-read the clock each time the modal opens (render-time, no effect).
  const [clock, setClock] = useState(() => arenaClock());
  const [wasOpen, setWasOpen] = useState(open);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) {
      setClock(arenaClock());
      setTab("upcoming");
      setDialog(null);
      setChangingId(null);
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
  const regsPending = view.regs.some((r) => r.status === "awaiting");
  if (regsPending !== pollRegs) setPollRegs(regsPending);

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

  /** Cancel pressed on a booking: an unpaid hold is just released; a paid one asks first. */
  const askCancel = (row: AccountBookingRow) => {
    setClock(arenaClock());
    if (row.cancelBlocked) return setDialog({ kind: "booking", id: row.id, step: "blocked", title: row.date });
    // An unpaid hold asks too — one stray tap would give the table away (client, 2027-01-02).
    if (row.status === "held") return setReleaseRow(row);
    setDialog({ kind: "booking", id: row.id, step: "confirm", title: `${row.date} · ${row.time}` });
  };

  const releaseHold = () => {
    if (!releaseRow) return;
    updateBooking.mutate(
      { id: releaseRow.id, patch: { status: "cancelled", cancelledBy: "user" } },
      {
        onSuccess: () => {
          setReleaseRow(null);
          toast("Hold released", "info");
        },
        onError: (e) => {
          setReleaseRow(null);
          toast(e.message, "error");
        },
      },
    );
  };

  const askCancelReg = (r: AccountRegRow) => {
    setClock(arenaClock());
    setDialog({ kind: "registration", id: r.id, step: r.cancelBlocked ? "blocked" : "confirm", title: r.name });
  };

  const doCancel = () => {
    if (!dialog) return;
    const done = () => setDialog({ ...dialog, step: "done" });
    const fail = (e: Error) => {
      // The server re-checks the deadline (the clock may have moved on).
      if (/can.?t be cancelled|up to/i.test(e.message)) setDialog({ ...dialog, step: "blocked" });
      else {
        setDialog(null);
        toast(e.message, "error");
      }
    };
    if (dialog.kind === "booking") {
      updateBooking.mutate({ id: dialog.id, patch: { status: "cancelled", cancelledBy: "user" } }, { onSuccess: done, onError: fail });
    } else {
      updateReg.mutate({ id: dialog.id, patch: { status: "cancelled", cancelledBy: "user" } }, { onSuccess: done, onError: fail });
    }
  };

  /** A confirmed booking for the phone's calendar (with a 1-hour reminder). */
  const calendarEvent = (row: AccountBookingRow): CalendarEvent => ({
    uid: row.id,
    title: "Table tennis at Smashers",
    details: [`${row.title}${row.session ? ` · ${row.session}` : ""} · ${row.duration}`, "Smashers Table Tennis Club"].join("\n"),
    location: config?.address ?? "",
    dateISO: row.dateISO,
    startMin: row.startMin,
    endMin: row.endMin,
  });
  /** "Book again": the booking section picks the same tables, session, time and length on the next free day. */
  const bookAgain = (row: AccountBookingRow) => {
    const detail: BookAgainDetail = { startMin: row.startMin, durMin: row.endMin - row.startMin, tables: row.tables, sessionId: row.sessionId };
    onClose();
    // Not on the home page (Rankings): open it with the slot in the link.
    if (!document.getElementById("booking")) {
      window.location.assign(`/?again=${encodeURIComponent(JSON.stringify(detail))}#booking`);
      return;
    }
    window.dispatchEvent(new CustomEvent(BOOK_AGAIN_EVENT, { detail }));
  };

  // Log out asks first (client, 2026-12-28): the button is easy to touch by mistake.
  const [askLogout, setAskLogout] = useState(false);
  const signOut = () => {
    logout.mutate(undefined, {
      onSuccess: () => {
        setAskLogout(false);
        toast("Logged out", "info");
        onClose();
      },
      onError: (e) => toast(e.message, "error"),
    });
  };

  return (
    <ModalShell open={open} onClose={onClose} maxWidth="max-w-[580px]" align="top" testId="account-modal" phoneFull>
      <div className="mb-6 flex items-end justify-between sm:pr-[30px]">
        <div>
          <div className="mb-1.5 font-mono text-[11px] tracking-[0.16em] text-[var(--orange-2)]">
            Your account
          </div>
          <h3 className="font-display text-[30px] uppercase">Hi, {session?.firstName}</h3>
        </div>
        <button
          type="button"
          data-testid="account-logout"
          onClick={() => setAskLogout(true)}
          className="rounded-[9px] border border-white/[0.12] bg-white/[0.05] px-3.5 py-[9px] font-mono text-[11px] tracking-[0.1em] text-[#c8c8cf] transition-colors hover:text-white"
        >
          LOG OUT
        </button>
      </div>

      <div className="mb-4 flex gap-1 rounded-[11px] border border-white/[0.08] bg-white/[0.03] p-1 max-sm:sticky max-sm:top-[calc(60px+env(safe-area-inset-top))] max-sm:z-[5] max-sm:bg-[#141418] max-sm:shadow-[0_8px_20px_rgba(0,0,0,0.45)]" role="tablist">
        {(
          [
            ["upcoming", "Upcoming", view.upcoming.length],
            ["history", "History", view.past.length],
            ["profile", "Profile", null],
          ] as const
        ).map(([id, label, n]) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={tab === id}
            data-testid={`account-tab-${id}`}
            onClick={() => setTab(id)}
            className={`flex-1 whitespace-nowrap rounded-lg px-1.5 py-2.5 text-[12.5px] font-semibold transition-colors min-[420px]:p-2.5 min-[420px]:text-[13px] ${
              tab === id ? "bg-[var(--orange)] text-[#0a0a0c]" : "text-[#c8c8cf] hover:text-white"
            }`}
          >
            {label}
            {n !== null && <span className="font-mono text-[11px] opacity-75"> ({n})</span>}
          </button>
        ))}
      </div>

      {tab === "profile" ? (
        <div key="profile" className="animate-[sm-appear_0.24s_ease-out] motion-reduce:animate-none sm:-mr-2 sm:max-h-[min(640px,66vh)] sm:overflow-y-auto sm:overscroll-contain sm:pr-2 [scrollbar-width:thin] [scrollbar-color:rgba(255,255,255,0.18)_transparent]">
          <ProfilePanel onForgot={onForgotPassword} />
        </div>
      ) : (
      <div key={tab} className="animate-[sm-appear_0.24s_ease-out] motion-reduce:animate-none">
      {tab === "history" && view.stats.sessions > 0 && (
        <div data-testid="account-stats" className="mb-3 grid grid-cols-3 gap-2 text-center">
          <Stat value={String(view.stats.sessions)} label={view.stats.sessions === 1 ? "session played" : "sessions played"} />
          <Stat value={`${view.stats.hours}`} label={view.stats.hours === 1 ? "hour on the table" : "hours on the table"} />
          <Stat value={money(view.stats.spent)} label="total spent" />
        </div>
      )}

      {/* Desktop: a long history scrolls inside the box. Phones: no inner scroll box (it trapped the finger,
          client 2026-12-25) — the list grows and the whole window scrolls. */}
      <div
        className="[scrollbar-width:thin] [scrollbar-color:rgba(255,255,255,0.18)_transparent] [&>*]:shrink-0 mb-[26px] flex flex-col gap-2.5 sm:-mr-2 sm:max-h-[min(400px,44vh)] sm:overflow-y-auto sm:overscroll-contain sm:pr-2"
        data-testid={`account-list-${tab}`}
      >
        {rows.map((row) => (
          <BookingRow
            key={row.id}
            row={row}
            past={tab === "history"}
            onCancel={tab === "upcoming" ? () => askCancel(row) : undefined}
            onChange={tab === "upcoming" && row.status === "confirmed" && row.canCancel ? () => setChangingId(row.id) : undefined}
            onPay={tab === "upcoming" ? (f) => pay(row.id, f) : undefined}
            calendar={tab === "upcoming" && row.status === "confirmed" ? calendarEvent(row) : undefined}
            onAgain={tab === "history" ? () => bookAgain(row) : undefined}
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
        <div className="[scrollbar-width:thin] [scrollbar-color:rgba(255,255,255,0.18)_transparent] [&>*]:shrink-0 flex flex-col gap-2.5 sm:-mr-2 sm:max-h-[220px] sm:overflow-y-auto sm:overscroll-contain sm:pr-2" data-testid="account-regs">
          {view.regs.map((r) => (
            <div
              key={r.id}
              className="flex items-center justify-between gap-3 rounded-xl border border-white/[0.07] border-l-[3px] border-l-[var(--orange)] bg-white/[0.03] px-4 py-[13px]"
            >
              <div className="min-w-0">
                <div className="text-sm font-semibold">{r.name}</div>
                {(r.dates || r.time) && (
                  <div className="mt-[3px] text-[12.5px] text-[#9d9da6]">{[r.dates, r.time].filter(Boolean).join(" · ")}</div>
                )}
              </div>
              <div className="flex shrink-0 flex-col items-end">
                {r.total && <div className="text-sm font-bold">{r.total}</div>}
                <div
                  data-testid={`account-reg-status-${r.id}`}
                  className={`mt-[3px] font-mono text-[11px] uppercase ${
                    r.status === "awaiting" ? "text-[var(--orange-2)]" : r.status === "denied" ? "text-[#ff8a7a]" : "text-[var(--acid)]"
                  }`}
                >
                  {r.statusLabel}
                </div>
                {(r.canCancel || r.cancelBlocked) && (
                  <button
                    type="button"
                    data-testid={`account-reg-cancel-${r.id}`}
                    onClick={() => askCancelReg(r)}
                    className="mt-2 rounded-[9px] border border-[rgba(255,94,26,0.25)] bg-[rgba(255,94,26,0.08)] px-3 py-[5px] text-[11.5px] font-semibold text-[#ff8a7a] transition-colors hover:bg-[rgba(255,94,26,0.16)]"
                  >
                    Cancel
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      ) : (
        <EmptyNote>No event registrations yet.</EmptyNote>
      )}
      </div>
      )}

      {changing && config && (
        <ChangeBookingDialog
          booking={changing}
          bookings={bookingsData ?? []}
          config={config}
          onClose={() => setChangingId(null)}
        />
      )}
      {releaseRow && (
        <ConfirmDialog
          title="Release this table?"
          testId="release-dialog"
          keepLabel="Keep it"
          confirmLabel="Release"
          pendingLabel="Releasing…"
          pending={updateBooking.isPending}
          onClose={() => setReleaseRow(null)}
          onConfirm={releaseHold}
        >
          <b className="text-white">{releaseRow.date} · {releaseRow.time}</b> isn&apos;t paid yet. Releasing it lets someone else book it.
        </ConfirmDialog>
      )}
      {askLogout && (
        <LogoutDialog name={session?.firstName ?? ""} pending={logout.isPending} onConfirm={signOut} onClose={() => setAskLogout(false)} />
      )}
      {dialog && (
        <CancelDialog
          dialog={dialog}
          cutoff={cancelCutoff}
          pending={updateBooking.isPending || updateReg.isPending}
          onConfirm={doCancel}
          onClose={() => setDialog(null)}
        />
      )}
    </ModalShell>
  );
}

function BookingRow({
  row,
  past = false,
  onCancel,
  onChange,
  onPay,
  calendar,
  onAgain,
}: {
  row: AccountBookingRow;
  past?: boolean;
  /** Upcoming confirmed: "Add to calendar". */
  calendar?: CalendarEvent;
  /** History: "Book again". */
  onAgain?: () => void;
  onCancel?: () => void;
  /** Confirmed upcoming bookings (before the cutoff): move to another day / time / table. */
  onChange?: () => void;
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
            <div className="font-mono text-[9.5px] uppercase tracking-[0.1em] text-[#85858d]">{label}</div>
            <div className="mt-0.5 text-[12.5px] leading-snug text-[#c8c8cf]">{value}</div>
          </div>
        ))}
      </div>
      {row.cancelNote && (
        <div className="mt-2.5 text-[12px] text-[#ffb38a]" data-testid={`account-cancel-note-${row.id}`}>
          {row.cancelNote}
        </div>
      )}
      {(row.deal || ((row.canCancel || row.cancelBlocked) && onCancel) || onChange || calendar || onAgain || (row.status === "held" && onPay)) && (
        <div className="mt-2.5 flex flex-wrap items-center justify-between gap-3">
          <span className="text-[12px] text-[#7dffc0]">{row.deal}</span>
          {row.status === "held" && onPay && (
            <label
              data-testid={`account-pay-${row.id}`}
              className="cursor-pointer rounded-xl bg-[var(--orange)] px-3.5 py-[7px] text-xs font-bold text-[#0a0a0c]"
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
          <span className="flex flex-wrap gap-2">
          {calendar && <CalendarButton event={calendar} testId={`account-calendar-${row.id}`} />}
          {onAgain && (
            <button
              type="button"
              data-testid={`account-again-${row.id}`}
              onClick={onAgain}
              className="rounded-[9px] bg-[var(--orange)] px-3.5 py-[7px] text-xs font-bold text-[#0a0a0c] transition-transform hover:-translate-y-px"
            >
              Book again ↻
            </button>
          )}
          {onChange && (
            <button
              type="button"
              data-testid={`account-change-${row.id}`}
              onClick={onChange}
              className="rounded-[9px] border border-white/15 bg-white/[0.04] px-3.5 py-[7px] text-xs font-semibold text-[#f4f4f2] transition-colors hover:border-white/30"
            >
              Change
            </button>
          )}
          {(row.canCancel || row.cancelBlocked) && onCancel && (
            <button
              type="button"
              data-testid={`account-cancel-${row.id}`}
              onClick={onCancel}
              className="rounded-[9px] border border-[rgba(255,94,26,0.25)] bg-[rgba(255,94,26,0.08)] px-3.5 py-[7px] text-xs font-semibold text-[#ff8a7a] transition-colors hover:bg-[rgba(255,94,26,0.16)]"
            >
              {row.status === "held" ? "Release hold" : "Cancel booking"}
            </button>
          )}
          </span>
        </div>
      )}
    </div>
  );
}

/**
 * The cancellation popup over the account modal: confirm (with the refund
 * note), "too late" (inside the policy window), or done.
 */
function CancelDialog({
  dialog,
  cutoff,
  pending,
  onConfirm,
  onClose,
}: {
  dialog: { kind: "booking" | "registration"; step: "confirm" | "blocked" | "done"; title: string };
  cutoff: number;
  pending: boolean;
  onConfirm: () => void;
  onClose: () => void;
}) {
  const booking = dialog.kind === "booking";
  const policy = booking
    ? `Bookings can only be cancelled at least ${cutoffLabel(cutoff)} before the scheduled time.`
    : "Registrations can only be cancelled until the day before the event — not on the event day itself.";
  const heading =
    dialog.step === "blocked"
      ? "Cancellation not allowed"
      : dialog.step === "done"
        ? booking ? "Booking cancelled" : "Registration cancelled"
        : booking ? "Cancel this booking?" : "Cancel this registration?";
  return (
    <div
      role="alertdialog"
      aria-modal="true"
      aria-label={heading}
      data-testid={`cancel-dialog-${dialog.step}`}
      className="fixed inset-0 z-[210] flex items-center justify-center bg-[rgba(8,8,10,0.78)] p-5 backdrop-blur-[2px]"
    >
      <div className="w-full max-w-[380px] rounded-2xl border border-white/10 bg-[#141418] p-5 shadow-[0_20px_60px_rgba(0,0,0,.6)]">
        <div className="mb-1 font-mono text-[10.5px] uppercase tracking-[0.14em] text-[#9d9da6]">{dialog.title}</div>
        <h4 className={`mb-2.5 font-display text-[22px] uppercase ${dialog.step === "blocked" ? "text-[#ff8a7a]" : ""}`}>
          {heading}
        </h4>
        <p className="mb-4 text-[13.5px] leading-[1.55] text-[#c8c8cf]">
          {dialog.step === "blocked" && <>{policy} It&apos;s too late to cancel online — please call or WhatsApp us.</>}
          {dialog.step === "confirm" && <>{policy} If you cancel now, your refund will be processed within up to 3 days.</>}
          {dialog.step === "done" && (
            <>We&apos;ve sent you a confirmation on WhatsApp. Your refund will be processed within up to 3 days.</>
          )}
        </p>
        {dialog.step === "confirm" ? (
          <div className="flex gap-2.5">
            <button
              type="button"
              onClick={onClose}
              className="flex-1 rounded-xl border border-white/15 p-3 text-[14px] font-semibold text-[#f4f4f2] hover:border-white/30"
            >
              Keep it
            </button>
            <button
              type="button"
              data-testid="cancel-dialog-yes"
              onClick={onConfirm}
              disabled={pending}
              className="flex-1 rounded-xl bg-[#ff5e4a] p-3 text-[14px] font-bold text-[#0a0a0c] disabled:opacity-60"
            >
              {pending ? "Cancelling…" : booking ? "Cancel booking" : "Cancel registration"}
            </button>
          </div>
        ) : (
          <button
            type="button"
            data-testid="cancel-dialog-close"
            onClick={onClose}
            className="w-full rounded-xl border border-white/15 p-3 text-[14px] font-semibold text-[#f4f4f2] hover:border-white/30"
          >
            OK
          </button>
        )}
      </div>
    </div>
  );
}

/** "Log out?" — asked before logging out, like other apps. */
function LogoutDialog({ name, pending, onConfirm, onClose }: { name: string; pending: boolean; onConfirm: () => void; onClose: () => void }) {
  return (
    <div
      role="alertdialog"
      aria-modal="true"
      aria-label="Log out?"
      data-testid="logout-dialog"
      className="fixed inset-0 z-[210] flex animate-[sm-fade-in_0.18s_ease-out] items-center justify-center bg-[rgba(8,8,10,0.78)] p-5 backdrop-blur-[2px] motion-reduce:animate-none"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-[360px] animate-[sm-rise_0.22s_ease-out] rounded-2xl border border-white/10 bg-[#141418] p-5 text-center shadow-[0_20px_60px_rgba(0,0,0,.6)] motion-reduce:animate-none">
        <h4 className="mb-2 font-display text-[22px] uppercase">Log out?</h4>
        <p className="mb-5 text-[13.5px] leading-[1.55] text-[#c8c8cf]">
          {name ? <>You&apos;re logged in as <b className="text-white">{name}</b>. </> : null}
          You&apos;ll need your phone number and password to log in again.
        </p>
        <div className="flex gap-2.5">
          <button
            type="button"
            data-testid="logout-no"
            onClick={onClose}
            autoFocus
            className="flex-1 rounded-xl border border-white/15 p-3 text-[14px] font-semibold text-[#f4f4f2] hover:border-white/30"
          >
            Stay logged in
          </button>
          <button
            type="button"
            data-testid="logout-yes"
            onClick={onConfirm}
            disabled={pending}
            className="flex-1 rounded-xl bg-[#ff5e4a] p-3 text-[14px] font-bold text-[#0a0a0c] disabled:opacity-60"
          >
            {pending ? "Logging out…" : "Log out"}
          </button>
        </div>
      </div>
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

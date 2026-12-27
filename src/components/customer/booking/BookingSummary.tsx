import type { SessionType } from "@/types";
import type { BookingView } from "@/lib/grid";
import type { BookingPending } from "./BookingSection";
import { money } from "@/lib/format";

/**
 * Sticky summary: live tables/day/time/duration, the session type picker (Singles
 * / Doubles / Mix — sets the rate), the hourly rate +
 * total, a warning when nothing is picked, and the confirm CTA. After a booking
 * is placed the success block shows — driven by the `placed` snapshot, not the
 * live `view` (which has reset, since the booked table is now occupied).
 */
export function BookingSummary({
  view,
  sumDate,
  sessions,
  sessionId,
  onSessionChange,
  confirmed,
  placed,
  isUser,
  onConfirm,
  onViewBookings,
  hideSessions,
}: {
  view: BookingView;
  sumDate: string;
  sessions: SessionType[];
  sessionId: string;
  onSessionChange: (id: string) => void;
  confirmed: boolean;
  /** The booking just placed — snapshotted at confirm time for the success block. */
  placed: BookingPending | null;
  isUser: boolean;
  onConfirm: () => void;
  onViewBookings: () => void;
  /** The session is picked above the grid; the summary only shows it. */
  hideSessions?: boolean;
}) {
  return (
    <div className="rounded-[20px] border border-white/10 bg-[linear-gradient(180deg,#16161b,#101013)] p-5 shadow sm:p-7-[0_24px_60px_rgba(0,0,0,.45)] lg:sticky lg:top-24">
      <div className="mb-3 font-mono text-[11px] uppercase tracking-[0.18em] text-[var(--orange-2)] sm:mb-[22px]">
        Booking summary
      </div>

      <div className="flex flex-col">
        <Row label="Tables" value={view.tableLabel} />
        <Row label="Day" value={sumDate} />
        <Row label="Time" value={view.rangeLabel} />
        <Row label="Duration" value={view.durLabel} />
        {hideSessions && <Row label="Session" value={view.rateLabel} />}
        <div className={`border-b border-white/[0.07] py-[13px] ${hideSessions ? "hidden" : ""}`}>
          <div className="mb-2.5 text-sm text-[#9d9da6]">Session</div>
          <div role="radiogroup" aria-label="Session type" className="flex flex-col gap-2">
            {sessions.map((s) => {
              const on = s.id === sessionId;
              return (
                <button
                  key={s.id}
                  type="button"
                  role="radio"
                  aria-checked={on}
                  data-testid={`session-${s.id}`}
                  onClick={() => onSessionChange(s.id)}
                  className={`flex min-h-[46px] items-center justify-between gap-3 rounded-[10px] border px-3.5 py-2.5 text-left text-sm leading-snug transition-colors ${
                    on
                      ? "border-[var(--orange)] bg-[rgba(255,94,26,0.12)] text-[var(--text)]"
                      : "border-white/[0.1] bg-white/[0.03] text-[#c8c8cf] hover:border-white/25"
                  }`}
                >
                  <span className="font-semibold">{s.label}</span>
                  <span className={`shrink-0 whitespace-nowrap font-mono text-[12px] ${on ? "text-[var(--orange-2)]" : "text-[#a8a8b0]"}`}>
                    {money(s.price)}/hr
                  </span>
                </button>
              );
            })}
          </div>
        </div>
        <div className="flex items-center justify-between py-[13px]">
          <span className="text-sm text-[#9d9da6]">Rate · per table</span>
          <span className="text-[15px] font-bold">{money(view.startRate)}/hr</span>
        </div>
      </div>

      <div className="my-2 mb-[22px] flex items-center justify-between border-t-[1.5px] border-white/[0.14] pt-[18px]">
        <span className="font-mono text-[13px] uppercase tracking-[0.14em] text-[#c8c8cf]">Total</span>
        <span data-testid="summary-total" className="font-display text-[38px] text-[var(--orange-2)]">
          {money(view.total)}
        </span>
      </div>

      {view.warnMsg && (
        <div className="mb-3.5 flex items-start gap-2.5 rounded-xl border border-[rgba(255,94,26,0.3)] bg-[rgba(255,94,26,0.1)] px-3.5 py-3 text-[13px] leading-[1.45] text-[#ffb792]">
          <span className="text-[15px]">⚠</span>
          <span>{view.warnMsg}</span>
        </div>
      )}

      <button
        type="button"
        data-testid="confirm-booking"
        onClick={onConfirm}
        disabled={!view.valid}
        className={`w-full rounded-xl p-4 text-base font-bold transition-transform ${
          view.valid
            ? "bg-[var(--orange)] text-[#0a0a0c] hover:-translate-y-0.5"
            : "cursor-not-allowed bg-[#33333b] text-[#85858d]"
        }`}
      >
        {view.valid ? (isUser ? "Confirm booking" : "Log in to book") : "Select a table"}
      </button>

      {confirmed && placed && (
        <div className="mt-4 rounded-xl border border-[rgba(198,255,0,0.3)] bg-[rgba(198,255,0,0.1)] px-[15px] py-[13px]">
          <div className="flex items-center gap-2.5 text-[13.5px] leading-[1.45] text-[#dfffa0]">
            <span className="text-lg">✓</span>
            <span>
              {placed.tableLabel} booked for {placed.sumDate}, {placed.rangeLabel}. Confirmation sent on WhatsApp.
            </span>
          </div>
          {isUser && (
            <button
              type="button"
              onClick={onViewBookings}
              className="mt-2.5 font-mono text-[11px] tracking-[0.08em] text-[var(--acid)] underline"
            >
              VIEW MY BOOKINGS →
            </button>
          )}
        </div>
      )}

      <div className="mt-3.5 text-center font-mono text-[11.5px] leading-[1.5] tracking-[0.06em] text-[#8a8a93]">
        <span className="whitespace-nowrap">Held 10 min</span> · <span className="whitespace-nowrap">pay by bank transfer</span> ·{" "}
        <span className="whitespace-nowrap">confirmed on WhatsApp</span>
      </div>
    </div>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-center justify-between border-b border-white/[0.07] py-[13px]">
      <span className="text-sm text-[#9d9da6]">{label}</span>
      <span className="text-right text-[15px] font-bold">{value}</span>
    </div>
  );
}

/**
 * Phones: the summary as a bar stuck to the bottom of the screen while the
 * booking section is in view — what's picked, the total and the Book button.
 */
export function BookingBar({
  view,
  sumDate,
  isUser,
  onConfirm,
}: {
  view: BookingView;
  sumDate: string;
  isUser: boolean;
  onConfirm: () => void;
}) {
  return (
    <div
      data-testid="booking-bar"
      className="sticky bottom-[var(--tabbar-h)] z-[5] -mx-5 mt-4 flex items-center gap-3 border-t border-[rgba(255,94,26,0.35)] bg-[rgba(14,14,18,0.97)] px-4 pb-3 pt-3 sm:bottom-0 sm:pb-[max(14px,env(safe-area-inset-bottom))] shadow-[0_-12px_30px_rgba(0,0,0,.5)] backdrop-blur-[8px] sm:-mx-10 min-[900px]:hidden"
    >
      <div className="min-w-0 flex-1">
        <div className="truncate text-[12px] text-[#c8c8cf]">
          {sumDate} · {view.rangeLabel} · {view.tableLabel} · {view.rateLabel}
        </div>
        <div className="font-display text-[26px] leading-tight text-[var(--orange-2)]" data-testid="bar-total">
          {money(view.total)}
        </div>
      </div>
      <button
        type="button"
        data-testid="bar-book"
        onClick={onConfirm}
        disabled={!view.valid}
        className={`min-h-[50px] shrink-0 rounded-xl px-5 text-[15px] font-bold ${view.valid ? "bg-[var(--orange)] text-[#0a0a0c]" : "bg-[#33333b] text-[#85858d]"}`}
      >
        {view.valid ? (isUser ? "Book now" : "Log in to book") : "Pick a table"}
      </button>
    </div>
  );
}

import type { BookingView } from "@/lib/grid";
import type { BookingPending } from "./BookingSection";
import { money } from "@/lib/format";

/**
 * Sticky summary: live tables/day/time/duration/players, the applicable rate +
 * total, a warning when nothing is picked, and the confirm CTA. After a booking
 * is placed the success block shows — driven by the `placed` snapshot, not the
 * live `view` (which has reset, since the booked table is now occupied).
 */
export function BookingSummary({
  view,
  sumDate,
  players,
  onIncPlayers,
  onDecPlayers,
  confirmed,
  placed,
  isUser,
  onConfirm,
  onViewBookings,
}: {
  view: BookingView;
  sumDate: string;
  players: number;
  onIncPlayers: () => void;
  onDecPlayers: () => void;
  confirmed: boolean;
  /** The booking just placed — snapshotted at confirm time for the success block. */
  placed: BookingPending | null;
  isUser: boolean;
  onConfirm: () => void;
  onViewBookings: () => void;
}) {
  return (
    <div className="rounded-[20px] border border-white/10 bg-[linear-gradient(180deg,#16161b,#101013)] p-7 shadow-[0_24px_60px_rgba(0,0,0,.45)] lg:sticky lg:top-24">
      <div className="mb-[22px] font-mono text-[11px] uppercase tracking-[0.18em] text-[var(--orange-2)]">
        Booking summary
      </div>

      <div className="flex flex-col">
        <Row label="Tables" value={view.tableLabel} />
        <Row label="Day" value={sumDate} />
        <Row label="Time" value={view.rangeLabel} />
        <Row label="Duration" value={view.durLabel} />
        <div className="flex items-center justify-between border-b border-white/[0.07] py-[13px]">
          <span className="text-sm text-[#9d9da6]">Players</span>
          <span className="flex items-center gap-3">
            <PlayerButton onClick={onDecPlayers} label="Decrease players">
              –
            </PlayerButton>
            <span className="min-w-[14px] text-center text-base font-bold">{players}</span>
            <PlayerButton onClick={onIncPlayers} label="Increase players">
              +
            </PlayerButton>
          </span>
        </div>
        <div className="flex items-center justify-between py-[13px]">
          <span className="text-sm text-[#9d9da6]">{view.rateLabel}</span>
          <span className="text-[15px] font-bold">Rs {view.startRate}/hr</span>
        </div>
      </div>

      <div className="my-2 mb-[22px] flex items-baseline justify-between border-t-[1.5px] border-white/[0.14] pt-[18px]">
        <span className="font-mono text-xs tracking-[0.14em] text-[#9d9da6]">Total</span>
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
        {view.valid ? "Confirm booking" : "Select a table"}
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

      <div className="mt-3.5 text-center font-mono text-[10.5px] tracking-[0.08em] text-[#6b6b74]">
        Held 10 min · pay by bank transfer · confirmed on WhatsApp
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

function PlayerButton({
  onClick,
  label,
  children,
}: {
  onClick: () => void;
  label: string;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      className="h-7 w-7 rounded-lg border border-white/[0.14] bg-white/[0.06] text-base leading-none text-[var(--text)] transition-colors hover:bg-white/[0.12]"
    >
      {children}
    </button>
  );
}

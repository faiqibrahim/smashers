import type { ReactNode } from "react";
import { fromTimeInput, toTimeInput } from "@/lib/time";

/**
 * Start-time + duration steppers with 1h/2h/3h quick-sets. Matches the design's
 * paired −/value/+ controls. The start value itself is a time field: tap it and
 * type any time (e.g. 6:06 PM); ± jumps to the previous / next half-hour.
 * `startNote` explains when a typed time had to be adjusted.
 */
export function TimeControls({
  startMin,
  durLabel,
  startNote,
  onStartSet,
  onStartStep,
  onDurStep,
  onDurSet,
}: {
  /** Current start, day-minutes. */
  startMin: number;
  durLabel: string;
  /** Why a typed start was changed (outside hours / taken / closed); "" = nothing to say. */
  startNote: string;
  /** Set an exact start (day-minutes; past midnight > 1440). */
  onStartSet: (min: number) => void;
  onStartStep: (delta: number) => void;
  onDurStep: (delta: number) => void;
  /** Set duration in slots (1h = 2, 2h = 4, 3h = 6). */
  onDurSet: (slots: number) => void;
}) {
  return (
    <div className="mb-6 grid grid-cols-2 gap-2.5 sm:flex sm:flex-wrap sm:gap-3.5">
      <div className="min-w-0 sm:min-w-[170px] sm:flex-1">
        {/* Same height as the Duration label row (it holds the 1h/2h/3h buttons), so both boxes line up. */}
        <div className="mb-2 flex items-center font-mono text-[11px] uppercase tracking-[0.16em] text-[#9d9da6] sm:mb-2.5 sm:min-h-[28px]">
          Start time
        </div>
        <Stepper onDec={() => onStartStep(-1)} onInc={() => onStartStep(1)} label="start time">
          <input
            type="time"
            step={60}
            data-testid="start-time-input"
            // Chrome may tag time inputs with an inline caret style before hydration.
            suppressHydrationWarning
            aria-label="Start time — type any time"
            title="Type any start time, e.g. 6:06 PM"
            value={toTimeInput(startMin)}
            onChange={(e) => {
              const min = fromTimeInput(e.target.value);
              if (min != null) onStartSet(min);
            }}
            className="w-full min-w-0 cursor-text bg-transparent text-center text-[13px] font-bold max-sm:tracking-[-0.03em] min-[400px]:text-[14px] max-sm:[&::-webkit-calendar-picker-indicator]:hidden sm:text-[15px] text-[var(--text)] outline-none [color-scheme:dark] focus:text-[var(--orange-2)]"
          />
        </Stepper>
        {startNote && (
          <div role="status" data-testid="start-note" className="mt-2 text-[12px] leading-snug text-[#ffb38a]">
            {startNote}
          </div>
        )}
      </div>
      <div className="min-w-0 sm:min-w-[210px] sm:flex-1">
        <div className="mb-2 flex items-center justify-between sm:mb-2.5 sm:min-h-[28px]">
          <div className="font-mono text-[11px] uppercase tracking-[0.16em] text-[#9d9da6]">
            Duration
          </div>
          <div className="flex gap-1.5 max-sm:hidden">
            {[
              { label: "1h", slots: 2 },
              { label: "2h", slots: 4 },
              { label: "3h", slots: 6 },
            ].map((q) => (
              <button
                key={q.label}
                type="button"
                onClick={() => onDurSet(q.slots)}
                className="min-h-[40px] min-w-[46px] rounded-lg border border-white/10 bg-white/[0.04] px-2.5 font-mono text-[12px] text-[#c8c8cf] sm:h-7 sm:min-h-0 sm:text-[11px] transition-colors hover:border-[var(--orange-2)] hover:text-[var(--orange-2)]"
              >
                {q.label}
              </button>
            ))}
          </div>
        </div>
        <Stepper onDec={() => onDurStep(-1)} onInc={() => onDurStep(1)} label="duration">
          <div className="text-center text-[14px] font-bold sm:text-[15px]">{durLabel}</div>
        </Stepper>
      </div>
    </div>
  );
}

function Stepper({
  children,
  onDec,
  onInc,
  label,
}: {
  children: ReactNode;
  onDec: () => void;
  onInc: () => void;
  label: string;
}) {
  return (
    <div className="flex items-center overflow-hidden rounded-[11px] border border-white/[0.12] bg-white/[0.03]">
      <button
        type="button"
        onClick={onDec}
        aria-label={`Decrease ${label}`}
        className="h-[46px] w-[34px] shrink-0 text-xl sm:w-[46px] leading-none text-[var(--text)] transition-colors hover:bg-white/[0.06]"
      >
        −
      </button>
      <div className="min-w-0 flex-1">{children}</div>
      <button
        type="button"
        onClick={onInc}
        aria-label={`Increase ${label}`}
        className="h-[46px] w-[34px] shrink-0 text-xl sm:w-[46px] leading-none text-[var(--text)] transition-colors hover:bg-white/[0.06]"
      >
        +
      </button>
    </div>
  );
}

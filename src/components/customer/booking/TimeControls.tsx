/**
 * Start-time + duration steppers with 1h/2h/3h quick-sets. Matches the design's
 * paired −/value/+ controls (distinct from the generic `ui/Stepper`).
 */
export function TimeControls({
  startLabel,
  durLabel,
  onStartStep,
  onDurStep,
  onDurSet,
}: {
  startLabel: string;
  durLabel: string;
  onStartStep: (delta: number) => void;
  onDurStep: (delta: number) => void;
  /** Set duration in slots (1h = 2, 2h = 4, 3h = 6). */
  onDurSet: (slots: number) => void;
}) {
  return (
    <div className="mb-6 flex flex-wrap gap-3.5">
      <div className="min-w-[170px] flex-1">
        <div className="mb-2.5 font-mono text-[11px] uppercase tracking-[0.16em] text-[#9d9da6]">
          Start time
        </div>
        <Stepper value={startLabel} onDec={() => onStartStep(-1)} onInc={() => onStartStep(1)} label="start time" />
      </div>
      <div className="min-w-[210px] flex-1">
        <div className="mb-2.5 flex items-center justify-between">
          <div className="font-mono text-[11px] uppercase tracking-[0.16em] text-[#9d9da6]">
            Duration
          </div>
          <div className="flex gap-1.5">
            {[
              { label: "1h", slots: 2 },
              { label: "2h", slots: 4 },
              { label: "3h", slots: 6 },
            ].map((q) => (
              <button
                key={q.label}
                type="button"
                onClick={() => onDurSet(q.slots)}
                className="rounded-md border border-white/10 bg-white/[0.04] px-2.5 py-1 font-mono text-[10px] text-[#c8c8cf] transition-colors hover:border-[var(--orange-2)] hover:text-[var(--orange-2)]"
              >
                {q.label}
              </button>
            ))}
          </div>
        </div>
        <Stepper value={durLabel} onDec={() => onDurStep(-1)} onInc={() => onDurStep(1)} label="duration" />
      </div>
    </div>
  );
}

function Stepper({
  value,
  onDec,
  onInc,
  label,
}: {
  value: string;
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
        className="h-[46px] w-[46px] text-xl leading-none text-[var(--text)] transition-colors hover:bg-white/[0.06]"
      >
        −
      </button>
      <div className="flex-1 text-center text-[15px] font-bold">{value}</div>
      <button
        type="button"
        onClick={onInc}
        aria-label={`Increase ${label}`}
        className="h-[46px] w-[46px] text-xl leading-none text-[var(--text)] transition-colors hover:bg-white/[0.06]"
      >
        +
      </button>
    </div>
  );
}

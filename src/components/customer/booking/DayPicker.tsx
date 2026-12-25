export interface DayOption {
  iso: string;
  dowLabel: string; // "TODAY" | "MON" ...
  num: number | null; // null until the client clock is known
}

/** 7-day selector starting today. Selected day is orange-filled. */
export function DayPicker({
  days,
  activeIndex,
  onSelect,
}: {
  days: DayOption[];
  activeIndex: number;
  onSelect: (index: number) => void;
}) {
  return (
    <div>
      <div className="mb-3.5 font-mono text-[11px] uppercase tracking-[0.16em] text-[#9d9da6]">
        Select a day
      </div>
      {/* Phones: 7 equal chips in one row (no lonely last chip); bigger screens: a wrapping row. */}
      <div className="mb-[26px] grid grid-cols-7 gap-1.5 sm:flex sm:flex-wrap sm:gap-2.5">
        {days.map((d, i) => {
          const on = i === activeIndex;
          return (
            <button
              key={d.iso}
              type="button"
              data-testid={`day-${i}`}
              onClick={() => onSelect(i)}
              aria-pressed={on}
              className={`min-w-0 rounded-xl border-[1.5px] py-[10px] text-center transition-all sm:min-w-[60px] sm:py-[11px] ${
                on
                  ? "border-[var(--orange)] bg-[var(--orange)] text-[#0a0a0c]"
                  : "border-white/10 bg-white/[0.03] text-[#c8c8cf] hover:border-white/25"
              }`}
            >
              <div className="font-mono text-[9.5px] tracking-[0.06em] opacity-70 sm:text-[10px] sm:tracking-[0.1em]">
                {d.dowLabel}
              </div>
              <div className="mt-[3px] text-[17px] font-bold sm:text-[19px]">{d.num ?? "\u00a0"}</div>
            </button>
          );
        })}
      </div>
    </div>
  );
}

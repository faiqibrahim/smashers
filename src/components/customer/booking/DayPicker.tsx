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
      <div className="mb-[26px] flex flex-wrap gap-2.5">
        {days.map((d, i) => {
          const on = i === activeIndex;
          return (
            <button
              key={d.iso}
              type="button"
              data-testid={`day-${i}`}
              onClick={() => onSelect(i)}
              aria-pressed={on}
              className={`min-w-[60px] rounded-xl border-[1.5px] py-[11px] text-center transition-all ${
                on
                  ? "border-[var(--orange)] bg-[var(--orange)] text-[#0a0a0c]"
                  : "border-white/10 bg-white/[0.03] text-[#c8c8cf] hover:border-white/25"
              }`}
            >
              <div className="font-mono text-[10px] tracking-[0.1em] opacity-70">
                {d.dowLabel}
              </div>
              <div className="mt-[3px] text-[19px] font-bold">{d.num ?? "\u00a0"}</div>
            </button>
          );
        })}
      </div>
    </div>
  );
}

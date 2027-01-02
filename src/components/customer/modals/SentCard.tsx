import type { ReactNode } from "react";

/**
 * "Request sent" screen after a payment screenshot is sent (client, 2026-12-28):
 * a big animated ✓, three steps (the last one — the club's check — still
 * running) and, for bookings, a countdown to the automatic confirmation.
 */
export function SentCard({
  title,
  steps,
  children,
  secsLeft,
  testId,
}: {
  title: string;
  /** Step labels; all but the last are done. */
  steps: string[];
  children: ReactNode;
  /** Seconds until it confirms by itself (bookings); omit when it doesn't. */
  secsLeft?: number | null;
  testId?: string;
}) {
  const mmss = (s: number) => `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
  return (
    <div data-testid={testId} className="mb-4 animate-[sm-appear_0.3s_ease-out] text-center motion-reduce:animate-none">
      <div className="relative mx-auto mb-4 mt-1 h-[76px] w-[76px]">
        <span aria-hidden className="absolute inset-0 animate-[sm-ripple_2.2s_ease-out_infinite] rounded-full bg-[rgba(198,255,0,0.16)] motion-reduce:animate-none" />
        <span className="relative flex h-full w-full items-center justify-center rounded-full border border-[rgba(198,255,0,0.45)] bg-[rgba(198,255,0,0.1)] shadow-[0_0_40px_rgba(198,255,0,0.18)]">
          <svg width="34" height="34" viewBox="0 0 24 24" fill="none" stroke="var(--acid)" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
            <path d="M5 12.5l4.5 4.5L19 7.5" className="animate-[sm-draw_0.5s_0.15s_ease-out_both] [stroke-dasharray:24] motion-reduce:animate-none" />
          </svg>
        </span>
      </div>
      <div className="font-display text-[26px] uppercase leading-none">{title}</div>

      <ol className="mx-auto mt-5 flex max-w-[340px] items-start">
        {steps.map((s, i) => {
          const last = i === steps.length - 1;
          return (
            <li key={s} className="relative flex flex-1 flex-col items-center gap-1.5">
              {i > 0 && (
                <span aria-hidden className={`absolute right-1/2 top-[11px] h-[2px] w-full ${last ? "bg-[linear-gradient(90deg,var(--acid),rgba(255,255,255,0.15))]" : "bg-[var(--acid)]"}`} />
              )}
              <span
                className={`relative z-[1] flex h-6 w-6 items-center justify-center rounded-full text-[12px] font-bold ${
                  last ? "border-2 border-[var(--orange-2)] bg-[#141418]" : "bg-[var(--acid)] text-[#0a0a0c]"
                }`}
              >
                {last ? <span className="h-2 w-2 animate-pulse rounded-full bg-[var(--orange-2)]" /> : "✓"}
              </span>
              <span className={`text-[11.5px] leading-tight ${last ? "font-semibold text-[var(--orange-2)]" : "text-[#c8c8cf]"}`}>{s}</span>
            </li>
          );
        })}
      </ol>

      <p className="mx-auto mt-5 max-w-[360px] text-[14px] leading-[1.55] text-[#c8c8cf]">{children}</p>

      {secsLeft != null && secsLeft > 0 && (
        <div className="mx-auto mt-4 inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/[0.04] px-4 py-2 text-[12.5px] text-[#c8c8cf]">
          <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-[var(--orange-2)]" />
          Confirmed automatically in <b className="font-mono text-[13px] text-white">{mmss(secsLeft)}</b> if not sooner
        </div>
      )}
    </div>
  );
}

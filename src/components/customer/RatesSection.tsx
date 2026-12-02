import type { Config } from "@/types";
import { money } from "@/lib/format";
import { slotPrice } from "@/lib/pricing";

/**
 * `#rates`: one card per session type (Singles / Doubles / Mix) with its hourly
 * and half-hour price per table, then the tables with their court sizes. All
 * values come from config (the sheet's Rates + Tables tabs).
 */
export function RatesSection({ config }: { config: Config }) {
  const { sessions } = config.pricing;

  return (
    <section id="rates" className="relative z-[2] mx-auto max-w-[1280px] scroll-mt-24 px-5 py-[110px] sm:px-10">
      <div className="mb-[54px] flex flex-wrap items-end justify-between gap-6">
        <div>
          <div className="mb-3.5 font-mono text-xs uppercase tracking-[0.2em] text-[var(--orange)]">
            01 / Rates
          </div>
          <h2 className="font-display text-[clamp(34px,5vw,64px)] uppercase leading-[0.96] tracking-[-0.01em]">
            Pick your session.
            <br />
            Pay by the half hour.
          </h2>
        </div>
        <p className="max-w-[330px] text-[15px] leading-[1.6] text-[#9d9da6]">
          Prices are per table. Book in 30-minute steps and pay at the arena.
        </p>
      </div>

      <div
        className={`grid grid-cols-1 gap-[18px] min-[560px]:grid-cols-2 ${
          sessions.length >= 3 ? "min-[760px]:grid-cols-3" : ""
        }`}
      >
        {sessions.map((s) => (
          <RateCard
            key={s.id}
            eyebrow={s.label}
            price={money(s.price)}
            unit="/hr"
            half={`${money(slotPrice(s.price, 1))} / 30 min`}
          />
        ))}
      </div>

      {config.tableList.length > 0 && (
        <div className="mt-14">
          <div className="mb-5 font-mono text-xs uppercase tracking-[0.2em] text-[#9d9da6]">
            Our tables
          </div>
          <div className="grid grid-cols-1 gap-[18px] min-[560px]:grid-cols-2">
            {config.tableList.map((t) => (
              <div
                key={t.number}
                data-testid={`table-card-${t.number}`}
                className="flex items-center justify-between gap-4 rounded-2xl border border-white/[0.08] bg-[#141418] px-6 py-5"
              >
                <div>
                  <div className="font-mono text-[11px] uppercase tracking-[0.16em] text-[var(--orange-2)]">
                    Table {String(t.number).padStart(2, "0")}
                  </div>
                  <div className="mt-1.5 font-display text-[28px] uppercase leading-none text-[var(--text)]">
                    {t.name}
                  </div>
                </div>
                {t.size && (
                  <div className="text-right">
                    <div className="font-mono text-[10px] uppercase tracking-[0.16em] text-[#9d9da6]">
                      Court size
                    </div>
                    <div className="mt-1 text-[15px] font-bold text-[#e8e8ec]">{t.size}</div>
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}

function RateCard({
  eyebrow,
  price,
  unit,
  half,
}: {
  eyebrow: string;
  price: string;
  unit: string;
  half: string;
}) {
  return (
    <div className="rounded-2xl border border-white/[0.08] bg-[#141418] p-7 transition-[transform,border-color,box-shadow] duration-200 hover:-translate-y-1.5 hover:border-[rgba(255,94,26,0.4)] hover:shadow-[0_20px_50px_rgba(0,0,0,.4)]">
      {/* Two lines reserved so prices align when a long name wraps. */}
      <div className="font-mono text-xs uppercase leading-[1.4] tracking-[0.16em] text-[#9d9da6] min-[760px]:min-h-[2.8em]">
        {eyebrow}
      </div>
      <div className="my-[22px] mb-1.5 font-display text-[46px] text-[var(--text)]">
        {price}
        <span className="font-sans text-[18px] text-[#9d9da6]">{unit}</span>
      </div>
      <div className="text-[13px] text-[#9d9da6]">Per table · {half}</div>
    </div>
  );
}

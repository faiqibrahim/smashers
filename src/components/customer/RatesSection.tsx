import Image from "next/image";
import type { Config } from "@/types";
import { money } from "@/lib/format";
import { slotPrice } from "@/lib/pricing";
import { SectionTitle } from "./SectionTitle";
import { Skeleton } from "./Skeleton";
import { SwipeRow } from "./SwipeRow";

/**
 * `#rates`: one card per session type (Singles / Doubles / Mix) with its hourly
 * and half-hour price per table, then the tables with their court sizes. All
 * values come from config (the sheet's Rates + Tables tabs).
 */
export function RatesSection({ config, loading = false }: { config: Config; loading?: boolean }) {
  const { sessions } = config.pricing;

  return (
    <section id="rates" className="relative z-[2] mx-auto max-w-[1280px] scroll-mt-24 px-5 sm:px-10 py-[36px] sm:py-[52px]">
      <div className="mb-8 flex flex-wrap items-end justify-between gap-6 sm:mb-[54px]">
        <SectionTitle label="Rates" sub="Prices per table. Book in half hours — half an hour is half the price.">
          Pick your <em>session</em>
        </SectionTitle>
      </div>

      {/* Phones (client, 2026-12-28): one card listing every session's price. */}
      <div className="sm:hidden" data-testid="rates-list">
        {loading ? (
          <Skeleton className="h-[200px] rounded-2xl" />
        ) : (
          <div className="rounded-2xl border border-white/[0.08] bg-[#141418] px-5">
            {sessions.map((s) => (
              <div key={s.id} className="flex items-center justify-between gap-4 border-b border-white/[0.06] py-4 last:border-b-0">
                <div className="min-w-0">
                  <div className="text-[15px] font-bold text-[var(--text)]">{s.label}</div>
                  <div className="mt-0.5 text-[12.5px] text-[#9d9da6]">{money(slotPrice(s.price, 1))} / 30 min</div>
                </div>
                <div className="shrink-0 text-right font-display text-[28px] leading-none text-[var(--text)]">
                  {money(s.price)}
                  <span className="font-sans text-[13px] text-[#9d9da6]">/hr</span>
                </div>
              </div>
            ))}
          </div>
        )}
        <div className="mt-2.5 px-1 text-[12px] text-[#6b6b74]">Prices are per table.</div>
      </div>

      <div
        className={`grid grid-cols-1 gap-[18px] max-sm:hidden min-[560px]:grid-cols-2 ${
          sessions.length >= 3 ? "min-[760px]:grid-cols-3" : ""
        }`}
      >
        {loading && [0, 1, 2].map((i) => <Skeleton key={i} className="h-[150px] rounded-2xl sm:h-[178px]" />)}
        {!loading && sessions.map((s) => (
          <RateCard
            key={s.id}
            eyebrow={s.label}
            price={money(s.price)}
            unit="/hr"
            half={`${money(slotPrice(s.price, 1))} / 30 min`}
          />
        ))}
      </div>

      {loading && (
        <div className="mt-10 grid grid-cols-1 gap-[18px] min-[560px]:grid-cols-2 sm:mt-14">
          {[0, 1].map((i) => <Skeleton key={i} className="h-[300px] rounded-2xl" />)}
        </div>
      )}
      {!loading && config.tableList.length > 0 && (
        <div className="mt-9 sm:mt-14">
          <div className="mb-4 font-mono sm:mb-5 text-xs uppercase tracking-[0.2em] text-[#9d9da6]">
            Our tables
          </div>
          <SwipeRow className="-mx-5 flex snap-x snap-mandatory gap-3 overflow-x-auto px-5 pb-1 [scrollbar-width:none] min-[560px]:mx-0 min-[560px]:grid min-[560px]:grid-cols-2 min-[560px]:gap-[18px] min-[560px]:overflow-visible min-[560px]:px-0 min-[560px]:pb-0 [&::-webkit-scrollbar]:hidden">
            {config.tableList.map((t) => (
              <div
                key={t.number}
                data-testid={`table-card-${t.number}`}
                className={`group flex shrink-0 snap-start flex-col overflow-hidden rounded-2xl border border-white/[0.08] bg-[#141418] transition-[transform,border-color,box-shadow] duration-300 hover:-translate-y-1 hover:border-[rgba(255,94,26,0.4)] hover:shadow-[0_18px_44px_rgba(0,0,0,.45),0_0_0_1px_rgba(255,94,26,0.12)] max-[559px]:scroll-ml-5 ${config.tableList.length > 1 ? "max-[559px]:w-[84%]" : "max-[559px]:w-full"}`}
              >
                {/* Optional photo (Tables `image`); a table without one shows a neat drawn tile, so every card matches. */}
                {t.image ? (
                  <div className="relative aspect-[16/10] w-full overflow-hidden bg-[#0d0d11]">
                    <Image
                      src={t.image}
                      alt={`${t.name} table`}
                      fill
                      sizes="(min-width: 1280px) 600px, (min-width: 560px) 50vw, 100vw"
                      className="object-cover transition-transform duration-500 group-hover:scale-[1.04]"
                      data-testid={`table-photo-${t.number}`}
                    />
                  </div>
                ) : (
                  <TableTile name={t.name} number={t.number} />
                )}
                <div className="flex items-center justify-between gap-4 px-5 py-5 sm:px-6">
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
              </div>
            ))}
          </SwipeRow>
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
    <div className="rounded-2xl border border-white/[0.08] bg-[#141418] p-5 transition-[transform,border-color,box-shadow] duration-200 sm:p-7 hover:-translate-y-1.5 hover:border-[rgba(255,94,26,0.4)] hover:shadow-[0_20px_50px_rgba(0,0,0,.4)]">
      {/* Two lines reserved so prices align when a long name wraps. */}
      <div className="font-mono text-xs uppercase leading-[1.4] tracking-[0.16em] text-[#9d9da6] min-[760px]:min-h-[2.8em]">
        {eyebrow}
      </div>
      <div className="mb-1 mt-2.5 font-display text-[40px] leading-none text-[var(--text)] sm:my-[22px] sm:mb-1.5 sm:text-[46px] sm:leading-normal">
        {price}
        <span className="font-sans text-[18px] text-[#9d9da6]">{unit}</span>
      </div>
      <div className="text-[13px] text-[#9d9da6]">Per table · {half}</div>
    </div>
  );
}

/** Stand-in for a table without a photo: a drawn table + its name. */
function TableTile({ name, number }: { name: string; number: number }) {
  return (
    <div
      data-testid={`table-tile-${number}`}
      className="relative flex aspect-[16/10] w-full flex-col items-center justify-center gap-4 overflow-hidden bg-[radial-gradient(90%_70%_at_50%_0%,rgba(255,94,26,.16),transparent_65%),linear-gradient(180deg,#17171c,#0f0f13)]"
    >
      <svg aria-hidden viewBox="0 0 200 110" className="w-[46%] max-w-[230px] text-white/25">
        <path d="M30 30h140l20 50H10z" fill="rgba(47,134,216,.16)" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" />
        <path d="M100 30v50M20 55h160" stroke="currentColor" strokeWidth="1.5" strokeDasharray="4 4" />
        <path d="M100 22v8" stroke="currentColor" strokeWidth="2" />
        <path d="M24 80v22M176 80v22M50 80v14M150 80v14" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
      </svg>
      <div className="font-display text-[clamp(22px,3vw,30px)] uppercase leading-none text-white/30">{name}</div>
    </div>
  );
}

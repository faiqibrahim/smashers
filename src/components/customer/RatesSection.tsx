import type { Config } from "@/types";
import { money, moneyShort } from "@/lib/format";
import { minLabel } from "@/lib/time";

/**
 * `#rates` — four marketing rate cards. Off-peak = `pricing.defaultRate`, Peak =
 * the first price-rule's price + its start time, Membership/Coaching = their
 * config fields. The Peak card is a simplified view of the rules engine
 * (docs/11-observations.md).
 */
export function RatesSection({ config }: { config: Config }) {
  const { pricing } = config;
  const rule0 = pricing.rules[0];
  const peakFromLabel = rule0 ? minLabel(rule0.from) : "5 PM";
  const peakPrice = rule0 ? rule0.price : pricing.defaultRate;

  return (
    <section id="rates" className="relative z-[2] mx-auto max-w-[1280px] scroll-mt-24 px-5 py-[110px] sm:px-10">
      <div className="mb-[54px] flex flex-wrap items-end justify-between gap-6">
        <div>
          <div className="mb-3.5 font-mono text-xs uppercase tracking-[0.2em] text-[var(--orange)]">
            01 / Rates
          </div>
          <h2 className="font-display text-[clamp(34px,5vw,64px)] uppercase leading-[0.96] tracking-[-0.01em]">
            Pay by the hour.
            <br />
            Or own the table.
          </h2>
        </div>
        <p className="max-w-[330px] text-[15px] leading-[1.6] text-[#9d9da6]">
          Bats, balls and bottled water included on every table. Members skip the
          queue and play off-peak free.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-[18px] min-[560px]:grid-cols-2 min-[920px]:grid-cols-4">
        <RateCard
          eyebrow="Off-peak"
          eyebrowClass="text-[#9d9da6]"
          price={money(pricing.defaultRate)}
          unit="/hr"
          sub={`Per table · before ${peakFromLabel}`}
          perks={["Up to 4 players", "Free bats & balls", "Walk-ins welcome"]}
          hoverBorder="hover:border-[rgba(255,94,26,0.4)]"
        />
        <RateCard
          featured
          eyebrow="Peak"
          eyebrowClass="text-[var(--orange-2)]"
          price={money(peakPrice)}
          unit="/hr"
          sub={`Per table · ${peakFromLabel} – close`}
          perks={["Up to 4 players", "Free bats & balls", "Scoreboard & lighting"]}
        />
        <RateCard
          eyebrow="Membership"
          eyebrowClass="text-[var(--acid)]"
          price={moneyShort(pricing.membership)}
          unit="/mo"
          sub="Unlimited off-peak play"
          perks={["Free off-peak hours", "25% off peak & coaching", "Priority booking"]}
          hoverBorder="hover:border-[rgba(198,255,0,0.4)]"
        />
        <RateCard
          eyebrow="Coaching"
          eyebrowClass="text-[#9d9da6]"
          price={moneyShort(pricing.coaching)}
          unit="/hr"
          sub="1-on-1 certified coach"
          perks={["National-level coaches", "All ages & levels", "Match-play drills"]}
          hoverBorder="hover:border-[rgba(255,94,26,0.4)]"
        />
      </div>
    </section>
  );
}

function RateCard({
  eyebrow,
  eyebrowClass,
  price,
  unit,
  sub,
  perks,
  featured = false,
  hoverBorder = "",
}: {
  eyebrow: string;
  eyebrowClass: string;
  price: string;
  unit: string;
  sub: string;
  perks: string[];
  featured?: boolean;
  hoverBorder?: string;
}) {
  if (featured) {
    return (
      <div className="relative rounded-2xl border-[1.5px] border-[rgba(255,94,26,0.55)] bg-[linear-gradient(180deg,rgba(255,94,26,.14),rgba(255,94,26,.03))] p-7 shadow-[0_24px_60px_rgba(255,94,26,.16)] transition-transform duration-200 hover:-translate-y-1.5">
        <div className="absolute -top-[11px] right-5 rounded-md bg-[var(--orange)] px-2.5 py-[5px] font-mono text-[10px] font-bold uppercase tracking-[0.16em] text-[#0a0a0c]">
          Prime time
        </div>
        <div className={`font-mono text-xs uppercase tracking-[0.16em] ${eyebrowClass}`}>
          {eyebrow}
        </div>
        <div className="my-[22px] mb-1.5 font-display text-[46px] text-white">
          {price}
          <span className="font-sans text-[18px] text-[#c8c8cf]">{unit}</span>
        </div>
        <div className="mb-[22px] text-[13px] text-[#c8c8cf]">{sub}</div>
        <div className="flex flex-col gap-[11px] text-sm text-[#e8e8ec]">
          {perks.map((p) => (
            <span key={p}>↳ {p}</span>
          ))}
        </div>
      </div>
    );
  }

  return (
    <div
      className={`rounded-2xl border border-white/[0.08] bg-[#141418] p-7 transition-[transform,border-color,box-shadow] duration-200 hover:-translate-y-1.5 hover:shadow-[0_20px_50px_rgba(0,0,0,.4)] ${hoverBorder}`}
    >
      <div className={`font-mono text-xs uppercase tracking-[0.16em] ${eyebrowClass}`}>
        {eyebrow}
      </div>
      <div className="my-[22px] mb-1.5 font-display text-[46px] text-[var(--text)]">
        {price}
        <span className="font-sans text-[18px] text-[#9d9da6]">{unit}</span>
      </div>
      <div className="mb-[22px] text-[13px] text-[#9d9da6]">{sub}</div>
      <div className="flex flex-col gap-[11px] text-sm text-[#c8c8cf]">
        {perks.map((p) => (
          <span key={p}>↳ {p}</span>
        ))}
      </div>
    </div>
  );
}

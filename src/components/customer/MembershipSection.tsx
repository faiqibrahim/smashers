import type { Plan } from "@/types";
import { money } from "@/lib/format";

/**
 * `#membership`: the active plans from the sheet's Plans tab. Hidden while no
 * plan is active (the club has no membership today) — adding a row with
 * `active = TRUE` makes it appear, no code change needed. Joining happens at
 * the arena: staff set the customer's `plan` / `planUntil` in the Customers tab,
 * and the plan's discounts then apply to their online bookings.
 */
export function MembershipSection({ plans }: { plans: Plan[] }) {
  const active = plans.filter((p) => p.active);
  if (!active.length) return null;

  return (
    <section
      id="membership"
      data-testid="membership"
      className="relative z-[2] mx-auto max-w-[1280px] scroll-mt-24 px-5 pb-[110px] sm:px-10"
    >
      <div className="mb-[46px]">
        <div className="mb-3.5 font-mono text-xs uppercase tracking-[0.2em] text-[var(--orange)]">
          Membership
        </div>
        <h2 className="font-display text-[clamp(34px,5vw,64px)] uppercase leading-[0.96] tracking-[-0.01em]">
          Play more.
          <br />
          Pay less.
        </h2>
      </div>
      <div className="grid grid-cols-1 gap-[18px] min-[560px]:grid-cols-2 min-[900px]:grid-cols-3">
        {active.map((p) => (
          <div
            key={p.id}
            data-testid={`plan-${p.id}`}
            className="flex flex-col rounded-2xl border border-white/[0.08] bg-[#141418] p-6"
          >
            <div className="font-mono text-[11px] uppercase tracking-[0.16em] text-[var(--orange-2)]">{p.name}</div>
            <div className="mt-3 font-display text-[40px] leading-none">
              {money(p.price)}
              <span className="ml-1 font-sans text-sm text-[#9d9da6]">/ {p.period}</span>
            </div>
            {p.desc && <p className="mt-3 text-sm leading-[1.6] text-[#c8c8cf]">{p.desc}</p>}
            <ul className="mt-4 flex flex-col gap-1.5 text-[13.5px] text-[#c8c8cf]">
              {p.discount > 0 && <li>· {p.discount}% off table bookings</li>}
              {p.eventDiscount > 0 && <li>· {p.eventDiscount}% off leagues &amp; training</li>}
            </ul>
            <div className="mt-auto pt-5 font-mono text-[10.5px] tracking-[0.08em] text-[#6b6b74]">
              JOIN AT THE ARENA
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}

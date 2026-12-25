import { Poster } from "../Poster";
import type { EventCardVM } from "@/lib/events";

/**
 * One catalog card: colour-tinted banner (or the event's poster, from the
 * Images tab / Drive, 4:5 and never cropped) with the date badge + invite tag,
 * then title / blurb / time / price and the register button. The button's
 * appearance follows `vm.state` (register → registered → sold-out → teams);
 * `onRegister` fires only when `vm.canRegister`.
 */
export function EventCard({ vm, onRegister }: { vm: EventCardVM; onRegister: () => void }) {
  const btnClass =
    vm.state === "register"
      ? "cursor-pointer bg-[var(--orange)] text-[#0a0a0c] hover:-translate-y-px"
      : vm.state === "registered"
        ? "cursor-default border border-[rgba(198,255,0,0.3)] bg-[rgba(198,255,0,0.14)] text-[var(--acid)]"
        : "cursor-default border border-white/[0.12] bg-white/[0.05] text-[#9d9da6]";

  return (
    <div className="overflow-hidden rounded-2xl border border-white/[0.08] bg-[#141418] transition-[transform,border-color] duration-200 hover:-translate-y-1.5 hover:border-[rgba(255,94,26,0.35)]">
      {/* Banner: the event's poster (4:5, shown whole) or, without a photo, the colour banner. */}
      <div
        className={`relative flex items-end overflow-hidden p-3.5 ${vm.image ? "aspect-[4/5]" : "h-[130px]"}`}
        style={{ background: `linear-gradient(140deg, ${vm.color}, #0c0c0f)` }}
        data-testid={`event-banner-${vm.id}`}
      >
        {vm.image && (
          <Poster
            src={vm.image}
            alt={vm.title}
            sizes="(min-width: 920px) 320px, (min-width: 560px) 50vw, 100vw"
            className="!absolute inset-0 h-full"
            testId={`event-image-${vm.id}`}
          />
        )}
        <div className="absolute left-[13px] top-[13px] rounded-[10px] bg-[rgba(10,10,12,0.78)] px-[11px] py-2 text-center leading-none backdrop-blur-[6px]">
          <div className="font-display text-[22px] text-white">{vm.day}</div>
          <div className="mt-0.5 font-mono text-[9px] tracking-[0.1em] text-[#c8c8cf]">{vm.month}</div>
        </div>
        <span
          className="relative rounded-md bg-[rgba(10,10,12,0.78)] px-[9px] py-[5px] font-mono text-[9px] tracking-[0.12em] backdrop-blur-[6px]"
          style={{ color: vm.tagPublic ? "var(--acid)" : "var(--orange-2)" }}
        >
          {vm.tag}
        </span>
      </div>

      <div className="p-[18px]">
        <h3 className="mb-2 text-[18px] font-bold leading-[1.2]">{vm.title}</h3>
        <p className="mb-3.5 text-[13px] leading-[1.5] text-[#9d9da6]">{vm.desc}</p>
        <div className="mb-3.5 flex items-center justify-between">
          <span className="font-mono text-xs text-[#c8c8cf]">{vm.time}</span>
          <span className="text-[13px] font-semibold text-[var(--orange-2)]">{vm.price}</span>
        </div>
        <button
          type="button"
          data-testid={`event-register-${vm.id}`}
          onClick={vm.canRegister ? onRegister : undefined}
          aria-disabled={!vm.canRegister}
          className={`w-full rounded-[10px] p-[11px] text-[13px] font-bold transition-transform ${btnClass}`}
        >
          {vm.btnLabel}
        </button>
        <div className="mt-[9px] text-center font-mono text-[9px] tracking-[0.1em] text-[#6b6b74]">
          {vm.regNote}
        </div>
      </div>
    </div>
  );
}

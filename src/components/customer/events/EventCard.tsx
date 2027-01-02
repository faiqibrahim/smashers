import type { EventCardVM } from "@/lib/events";
import { Poster } from "../Poster";

/**
 * One compact catalog card, the same shape for every event: a small 4:5
 * poster on the left (shown whole; tap → the full poster), details beside it —
 * day + tag chips, title, short blurb, time + price — and the register button.
 * No photo = a small colour tile with the event's initials. `onRegister` fires
 * only when `vm.canRegister`.
 */
export function EventCard({ vm, onRegister }: { vm: EventCardVM; onRegister: () => void }) {
  const btnClass =
    vm.state === "register"
      ? "cursor-pointer bg-[var(--orange)] text-[#0a0a0c] hover:-translate-y-px"
      : vm.state === "registered"
        ? "cursor-default border border-[rgba(198,255,0,0.3)] bg-[rgba(198,255,0,0.14)] text-[var(--acid)]"
        : "cursor-default border border-white/[0.12] bg-white/[0.05] text-[#9d9da6]";

  const thumb = "w-[96px] shrink-0 self-start overflow-hidden rounded-xl border border-white/[0.08] min-[400px]:w-[108px] sm:w-[120px]";

  return (
    <div className="flex h-full gap-3.5 rounded-2xl border border-white/[0.08] bg-[#141418] p-3 transition-[transform,border-color,box-shadow] duration-300 hover:-translate-y-1 hover:border-[rgba(255,94,26,0.4)] hover:shadow-[0_18px_44px_rgba(0,0,0,.45),0_0_0_1px_rgba(255,94,26,0.12)] sm:gap-4 sm:p-3.5">
      {vm.image ? (
        <a
          href={vm.image}
          target="_blank"
          rel="noopener noreferrer"
          aria-label={`${vm.title} — full poster`}
          className={thumb}
          data-testid={`event-banner-${vm.id}`}
        >
          <Poster src={vm.image} alt={vm.title} sizes="120px" fit="fill" testId={`event-image-${vm.id}`} />
        </a>
      ) : (
        <div
          className={`${thumb} relative flex aspect-[4/5] items-end p-2.5`}
          data-testid={`event-banner-${vm.id}`}
          style={{ background: `radial-gradient(120% 80% at 80% 0%, ${vm.color}cc, transparent 60%), linear-gradient(160deg, ${vm.color}55, #0c0c0f 75%)` }}
        >
          <span className="font-display text-[26px] uppercase leading-none text-white">
            {vm.title.split(/\s+/).slice(0, 2).map((w) => w[0]).join("")}
          </span>
        </div>
      )}

      <div className="flex min-w-0 flex-1 flex-col">
        <div className="mb-1.5 flex flex-wrap items-center gap-1">
          {vm.when && (
            <span className="rounded-md bg-white/[0.07] px-1.5 py-[3px] font-mono text-[9.5px] tracking-[0.08em] text-[#e8e8ec]">
              {vm.when}
            </span>
          )}
          <span
            className="rounded-md px-1.5 py-[3px] font-mono text-[9.5px] tracking-[0.08em]"
            style={{
              color: vm.tagPublic ? "var(--acid)" : "var(--orange-2)",
              background: vm.tagPublic ? "rgba(198,255,0,0.08)" : "rgba(255,94,26,0.1)",
            }}
          >
            {vm.tag}
          </span>
        </div>
        <h3 className="text-[15.5px] font-bold leading-[1.25] sm:text-[16.5px]">{vm.title}</h3>
        {vm.desc && <p className="mt-0.5 line-clamp-2 text-[12.5px] leading-[1.45] text-[#9d9da6]">{vm.desc}</p>}
        <div className="mt-auto pt-2">
          <div className="mb-2 flex flex-wrap items-baseline justify-between gap-x-2">
            <span className="font-mono text-[11px] text-[#c8c8cf]">{vm.time}</span>
            <span className="text-[13px] font-semibold text-[var(--orange-2)]">{vm.price}</span>
          </div>
          <div className="flex gap-2">
            <button
              type="button"
              data-testid={`event-register-${vm.id}`}
              onClick={vm.canRegister ? onRegister : undefined}
              aria-disabled={!vm.canRegister}
              className={`min-h-[40px] min-w-0 flex-1 rounded-[9px] px-3 py-2 text-[13.5px] font-bold transition-transform ${btnClass}`}
            >
              {vm.btnLabel}
            </button>
            <button
              type="button"
              data-testid={`event-share-${vm.id}`}
              aria-label={`Share ${vm.title}`}
              title="Share"
              onClick={() => shareEvent(vm)}
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[9px] border border-white/[0.14] bg-white/[0.04] text-[#c8c8cf] transition-colors hover:border-[var(--orange-2)] hover:text-[var(--orange-2)]"
            >
              <ShareIcon />
            </button>
          </div>
          {vm.regNote && (
            <div className="mt-1.5 text-center font-mono text-[9.5px] tracking-[0.08em] text-[#85858d]">{vm.regNote}</div>
          )}
        </div>
      </div>
    </div>
  );
}

/**
 * Share an event (client, 2027-01-02): the phone's share sheet (WhatsApp, Instagram…)
 * where there is one, else WhatsApp in a new tab. The link opens the events section.
 */
function shareEvent(vm: EventCardVM) {
  const url = `${window.location.origin}/#events`;
  const when = [vm.when, vm.time].filter(Boolean).join(" · ");
  const text = `${vm.title}${when ? ` — ${when}` : ""} at Smashers. Register here:`;
  if (typeof navigator.share === "function") {
    navigator.share({ title: vm.title, text, url }).catch(() => {}); // cancelled = fine
    return;
  }
  window.open(`https://wa.me/?text=${encodeURIComponent(`${text} ${url}`)}`, "_blank", "noopener,noreferrer");
}

function ShareIcon() {
  return (
    <svg aria-hidden viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <circle cx="18" cy="5" r="3" />
      <circle cx="6" cy="12" r="3" />
      <circle cx="18" cy="19" r="3" />
      <path d="M8.6 13.5l6.8 4M15.4 6.5l-6.8 4" />
    </svg>
  );
}

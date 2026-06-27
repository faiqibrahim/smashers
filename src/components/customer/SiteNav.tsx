import Image from "next/image";
import type { Session } from "@/types";

export interface SiteNavProps {
  /** Whether the arena is currently open (drives the status pill). */
  openNow: boolean;
  /** Current session, or null when logged out. */
  session: Session | null;
  /** Open the auth modal (logged-out CTA). Wired in the booking checkpoint. */
  onLogin?: () => void;
  /** Open the account modal (logged-in CTA). */
  onAccount?: () => void;
}

const NAV_LINKS = [
  { href: "#rates", label: "Rates" },
  { href: "#booking", label: "Booking" },
  { href: "#events", label: "Events" },
  { href: "#visit", label: "Visit" },
];

/**
 * Sticky translucent nav: logo, anchor links, live open/closed status pill, and
 * a context-aware right side (Log in + CTA when logged out; account + CTA when
 * logged in). Links collapse under 820px (design `navLinks`).
 */
export function SiteNav({ openNow, session, onLogin, onAccount }: SiteNavProps) {
  const statusColor = openNow ? "var(--acid)" : "var(--orange)";
  const statusText = openNow ? "OPEN NOW" : "CLOSED";
  const isUser = !!session;

  return (
    <nav className="fixed inset-x-0 top-0 z-[90] flex items-center justify-between border-b border-white/[0.07] bg-[rgba(10,10,12,0.72)] px-5 py-4 backdrop-blur-[16px] sm:px-10">
      <a href="#top" className="flex items-center gap-3 no-underline">
        <Image
          src="/assets/smashers-logo.webp"
          alt="Smashers Table Tennis Arena"
          width={44}
          height={44}
          priority
        />
      </a>

      <div className="hidden items-center gap-[34px] font-mono text-xs uppercase tracking-[0.14em] min-[820px]:flex">
        {NAV_LINKS.map((l) => (
          <a
            key={l.href}
            href={l.href}
            className="text-[#c8c8cf] no-underline transition-colors hover:text-[var(--orange-2)]"
          >
            {l.label}
          </a>
        ))}
      </div>

      <div className="flex items-center gap-[18px]">
        <span
          className="flex items-center gap-2 font-mono text-[11px] tracking-[0.16em]"
          style={{ color: statusColor }}
        >
          <span
            className="h-2 w-2 animate-[sm-pulse_1.6s_ease-in-out_infinite] rounded-full motion-reduce:animate-none"
            style={{ background: statusColor, boxShadow: `0 0 10px ${statusColor}` }}
          />
          {statusText}
        </span>

        {isUser ? (
          <button
            type="button"
            onClick={onAccount}
            className="flex items-center gap-2 whitespace-nowrap rounded-lg border border-white/[0.14] bg-white/[0.05] px-4 py-[9px] text-[13px] font-semibold text-[var(--text)] transition-colors hover:border-white/30"
          >
            <span className="h-[7px] w-[7px] rounded-full bg-[var(--acid)]" />
            <span className="hidden min-[760px]:inline">{session?.firstName} · </span>
            My bookings
          </button>
        ) : (
          <button
            type="button"
            onClick={onLogin}
            className="rounded-lg border border-white/[0.18] bg-transparent px-4 py-2.5 font-mono text-xs uppercase tracking-[0.1em] text-[#c8c8cf] transition-colors hover:border-[var(--orange-2)] hover:text-[var(--orange-2)]"
          >
            Log in
          </button>
        )}

        <a
          href="#booking"
          className="rounded-lg bg-[var(--orange)] px-5 py-[11px] text-sm font-bold tracking-[0.02em] text-[#0a0a0c] shadow-[0_6px_24px_rgba(255,94,26,.35)] transition-[transform,box-shadow] duration-150 hover:-translate-y-0.5 hover:shadow-[0_10px_30px_rgba(255,94,26,.5)]"
        >
          Book a table
        </a>
      </div>
    </nav>
  );
}

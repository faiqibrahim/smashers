import Link from "next/link";
import type { Session } from "@/types";
import { Logo } from "./Logo";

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

// Full paths so the links also work from the Leagues page ("/#rates" scrolls in place on the home page).
const NAV_LINKS = [
  { href: "/#rates", label: "Rates" },
  { href: "/#booking", label: "Booking" },
  { href: "/#events", label: "Events" },
  { href: "/leagues", label: "Rankings" },
  { href: "/#visit", label: "Visit" },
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
    <nav className="fixed inset-x-0 top-0 z-[90] flex items-center justify-between gap-2 border-b border-white/[0.07] bg-[rgba(10,10,12,0.72)] px-4 py-3 backdrop-blur-[16px] sm:px-10">
      <Link href="/#top" aria-label="Smashers Table Tennis Club — home" className="flex shrink-0 items-center no-underline">
        <Logo priority className="h-[40px] w-[108px] min-[400px]:h-[44px] min-[400px]:w-[119px] sm:h-[58px] sm:w-[157px]" />
      </Link>

      <div className="hidden items-center gap-[26px] font-mono min-[1100px]:gap-[34px] text-xs uppercase tracking-[0.14em] min-[820px]:flex">
        {NAV_LINKS.map((l) => (
          <Link
            key={l.href}
            href={l.href}
            className="text-[#c8c8cf] no-underline transition-colors hover:text-[var(--orange-2)]"
          >
            {l.label}
          </Link>
        ))}
      </div>

      <div className="flex shrink-0 items-center gap-2.5 sm:gap-[18px]">
        <span
          className="flex items-center gap-2 font-mono text-[11px] tracking-[0.16em]"
          style={{ color: statusColor }}
          title={statusText}
        >
          <span
            className="h-2 w-2 animate-[sm-pulse_1.6s_ease-in-out_infinite] rounded-full motion-reduce:animate-none"
            style={{ background: statusColor, boxShadow: `0 0 10px ${statusColor}` }}
          />
          {/* Phones show just the dot (text for screen readers). */}
          <span className="text-[10px] min-[560px]:text-[11px]">{openNow ? "OPEN" : "CLOSED"}<span className="hidden min-[560px]:inline">{openNow ? " NOW" : ""}</span></span>
        </span>

        {isUser ? (
          <button
            type="button"
            onClick={onAccount}
            aria-label="My bookings"
            data-testid="nav-account"
            className="flex items-center gap-2 whitespace-nowrap rounded-lg border border-white/[0.14] bg-white/[0.05] px-3 py-[9px] text-[13px] font-semibold text-[var(--text)] transition-colors hover:border-white/30 sm:px-4"
          >
            <span className="h-[7px] w-[7px] rounded-full bg-[var(--acid)]" />
            <span className="hidden min-[760px]:inline">{session?.firstName} · </span>
            <span className="hidden min-[480px]:inline">My bookings</span>
            <UserIcon className="min-[480px]:hidden" />
          </button>
        ) : (
          <button
            type="button"
            onClick={onLogin}
            aria-label="Log in"
            data-testid="nav-login"
            className="flex items-center gap-2 whitespace-nowrap rounded-lg border border-white/[0.18] bg-transparent px-3 py-2.5 font-mono text-xs uppercase tracking-[0.1em] text-[#c8c8cf] transition-colors hover:border-[var(--orange-2)] hover:text-[var(--orange-2)] sm:px-4"
          >
            <UserIcon className="min-[480px]:hidden" />
            <span className="hidden min-[480px]:inline">Log in</span>
          </button>
        )}

        <Link
          href="/#booking"
          className="whitespace-nowrap rounded-lg bg-[var(--orange)] px-3.5 py-[11px] text-sm font-bold tracking-[0.02em] text-[#0a0a0c] shadow-[0_6px_24px_rgba(255,94,26,.35)] transition-[transform,box-shadow] duration-150 hover:-translate-y-0.5 hover:shadow-[0_10px_30px_rgba(255,94,26,.5)] sm:px-5"
        >
          Book<span className="hidden min-[400px]:inline"> a table</span>
        </Link>
      </div>
    </nav>
  );
}

function UserIcon({ className = "" }: { className?: string }) {
  return (
    <svg
      aria-hidden
      viewBox="0 0 24 24"
      width="16"
      height="16"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      className={className}
    >
      <circle cx="12" cy="8" r="4" />
      <path d="M4 21c1.5-4 4.5-6 8-6s6.5 2 8 6" />
    </svg>
  );
}

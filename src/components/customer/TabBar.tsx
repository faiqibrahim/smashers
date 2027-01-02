"use client";

import Link from "next/link";
import { useText } from "./SiteText";
import { useEffect, useState, type ReactNode } from "react";

/**
 * Phones only (client, 2026-12-28): an app-style tab bar fixed at the bottom —
 * Home · Book · Rankings · Me. Home / Book glide to their sections (the
 * CustomerSurface click handler), Rankings opens /leagues, Me opens My bookings
 * (or Log in). Its height is `--tabbar-h` (globals.css), which the page,
 * the booking bar and the round buttons keep clear of.
 */
export function TabBar({
  page,
  auth,
  meOpen,
  onMe,
}: {
  page: "home" | "leagues";
  /** Logged in / out, or still checking (the label waits, invisible). */
  auth: "in" | "out" | "unknown";
  meOpen: boolean;
  onMe: () => void;
}) {
  const t = useText();
  const [inBooking, setInBooking] = useState(false);
  useEffect(() => {
    if (page !== "home") return;
    const booking = document.getElementById("booking");
    if (!booking) return;
    // "In booking" = the section crosses the middle of the screen.
    const io = new IntersectionObserver(([e]) => setInBooking(e.isIntersecting), { rootMargin: "-45% 0px -45% 0px" });
    io.observe(booking);
    return () => io.disconnect();
  }, [page]);

  const active = meOpen ? "me" : page === "leagues" ? "rankings" : inBooking ? "book" : "home";
  return (
    <nav
      aria-label="App tabs"
      data-testid="tab-bar"
      className="fixed inset-x-0 bottom-0 z-[60] grid h-[var(--tabbar-h)] grid-cols-4 border-t border-white/[0.08] bg-[rgba(12,12,15,0.92)] pb-[env(safe-area-inset-bottom)] backdrop-blur-[14px] sm:hidden"
    >
      <Tab href="/#top" label={t("tabs.home")} on={active === "home"} testId="tab-home" icon={<HomeIcon />} />
      <Tab href="/#booking" label={t("tabs.book")} on={active === "book"} testId="tab-book" icon={<CalendarIcon />} />
      <Tab href="/leagues" label={t("tabs.rankings")} on={active === "rankings"} testId="tab-rankings" icon={<TrophyIcon />} />
      <button
        type="button"
        onClick={onMe}
        data-testid="tab-me"
        aria-current={active === "me" ? "page" : undefined}
        className={tabClass(active === "me")}
      >
        <TabInner on={active === "me"} icon={<UserIcon />} label={auth === "unknown" ? "\u00a0" : t(auth === "in" ? "tabs.me" : "tabs.login")} />
      </button>
    </nav>
  );
}

const tabClass = (on: boolean) =>
  `flex flex-col items-center justify-center gap-1 no-underline transition-colors duration-200 ${on ? "text-[var(--orange-2)]" : "text-[#a3a3ad]"}`;

function Tab({ href, label, on, icon, testId }: { href: string; label: string; on: boolean; icon: ReactNode; testId: string }) {
  return (
    <Link href={href} data-testid={testId} aria-current={on ? "page" : undefined} className={tabClass(on)}>
      <TabInner on={on} icon={icon} label={label} />
    </Link>
  );
}

function TabInner({ on, icon, label }: { on: boolean; icon: ReactNode; label: string }) {
  return (
    <>
      <span
        className={`flex h-7 w-12 items-center justify-center rounded-full transition-[background-color,transform] duration-200 ${
          on ? "scale-100 bg-[rgba(255,94,26,0.16)]" : "scale-95 bg-transparent"
        }`}
      >
        {icon}
      </span>
      <span className="text-[11px] font-semibold tracking-[0.01em]">{label}</span>
    </>
  );
}

const svg = { width: 22, height: 22, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 1.9, strokeLinecap: "round", strokeLinejoin: "round", "aria-hidden": true } as const;
function HomeIcon() {
  return (
    <svg {...svg}>
      <path d="M3 10.5 12 3l9 7.5" />
      <path d="M5 9.5V20h5v-6h4v6h5V9.5" />
    </svg>
  );
}
function CalendarIcon() {
  return (
    <svg {...svg}>
      <rect x="3.5" y="5" width="17" height="15.5" rx="2.5" />
      <path d="M3.5 10h17M8 3v4M16 3v4" />
    </svg>
  );
}
function TrophyIcon() {
  return (
    <svg {...svg}>
      <path d="M8 4h8v5a4 4 0 0 1-8 0V4Z" />
      <path d="M8 6H4.5a3 3 0 0 0 3.5 4M16 6h3.5a3 3 0 0 1-3.5 4M12 13v4M8.5 20.5h7M10 17h4" />
    </svg>
  );
}
function UserIcon() {
  return (
    <svg {...svg}>
      <circle cx="12" cy="8.5" r="3.8" />
      <path d="M4.5 20.5a7.5 7.5 0 0 1 15 0" />
    </svg>
  );
}

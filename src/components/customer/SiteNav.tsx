"use client";

import { useText } from "./SiteText";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { Logo } from "./Logo";
import { InstallAppButton } from "./InstallApp";
import { glideTo } from "@/lib/smoothScroll";

export interface SiteNavProps {
  /** Whether the arena is currently open (drives the status pill). */
  openNow: boolean;
  /** Logged in / out, or still checking (the button waits, invisible). */
  auth: "in" | "out" | "unknown";
  /** The customer's first name (from the session or the phone's last answer). */
  firstName: string;
  /** False until the browser's clock is known (the open / closed pill waits). */
  statusReady?: boolean;
  /** Open the auth modal (logged-out CTA). Wired in the booking checkpoint. */
  onLogin?: () => void;
  /** Open the account modal (logged-in CTA). */
  onAccount?: () => void;
}

// Full paths so the links also work from the Leagues page ("/#rates" scrolls in place on the home page).
// Labels come from the sheet's Texts tab (`nav.<key>`, `menu.<key>` + `.hint`).
const NAV_LINKS = [
  { href: "/#rates", key: "rates" },
  { href: "/#booking", key: "booking" },
  { href: "/#events", key: "events" },
  { href: "/leagues", key: "rankings" },
  { href: "/#visit", key: "visit" },
] as const;

/**
 * Phones / tablets (< 820 px): the three-bar menu lists every section and page
 * (client, 2026-12-26), so nobody has to scroll the whole site to find one.
 */
const MENU_LINKS = [
  { href: "/#top", key: "home" },
  { href: "/#offers", key: "offers" },
  { href: "/#rates", key: "rates" },
  { href: "/#live", key: "live" },
  { href: "/#booking", key: "booking" },
  { href: "/#events", key: "events" },
  { href: "/leagues", key: "rankings" },
  { href: "/#moments", key: "gallery" },
  { href: "/#visit", key: "visit" },
] as const;

/**
 * Sticky translucent nav: logo, anchor links, live open/closed status pill, and
 * a context-aware right side (Log in + CTA when logged out; account + CTA when
 * logged in). Links collapse under 820px (design `navLinks`).
 */
export function SiteNav({ openNow, auth, firstName, statusReady = true, onLogin, onAccount }: SiteNavProps) {
  const statusColor = openNow ? "var(--acid)" : "var(--orange)";
  const isUser = auth === "in";
  const authWait = auth === "unknown" ? "invisible" : "animate-[sm-fade-in_0.2s_ease-out]";
  const t = useText();
  const statusText = t(openNow ? "status.open" : "status.closed").toUpperCase();
  const [bookFirst, ...bookRest] = t("nav.book").split(/\s+/);
  const [menuOpen, setMenuOpen] = useState(false);
  const [menuTop, setMenuTop] = useState(64);
  const navRef = useRef<HTMLElement>(null);
  const pathname = usePathname();
  // Computers: the menu link of the section on screen is underlined in orange (client, 2026-12-28).
  const [section, setSection] = useState<string | null>(null);
  useEffect(() => {
    if (pathname !== "/") return;
    const els = NAV_LINKS.map((l) => l.href.split("#")[1]).flatMap((id) => {
      const el = id ? document.getElementById(id) : null;
      return el ? [el] : [];
    });
    const seen = new Map<string, boolean>();
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) seen.set(e.target.id, e.isIntersecting);
        setSection(els.find((el) => seen.get(el.id))?.id ?? null);
      },
      { rootMargin: "-40% 0px -55% 0px" },
    );
    els.forEach((el) => io.observe(el));
    return () => io.disconnect();
  }, [pathname]);
  const isActive = (href: string) => (href.startsWith("/#") ? pathname === "/" && section === href.slice(2) : pathname === href);

  // While the menu is open: Esc closes it, the page behind doesn't scroll, and
  // widening past the breakpoint (rotating a tablet) closes it.
  useEffect(() => {
    if (!menuOpen) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setMenuOpen(false);
    const wide = window.matchMedia("(min-width: 820px)");
    const onWide = () => wide.matches && setMenuOpen(false);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    window.addEventListener("keydown", onKey);
    wide.addEventListener("change", onWide);
    return () => {
      document.body.style.overflow = prev;
      window.removeEventListener("keydown", onKey);
      wide.removeEventListener("change", onWide);
    };
  }, [menuOpen]);
  const close = () => setMenuOpen(false);
  const toggle = () => {
    // The panel sits right under the bar, whatever its height on this screen.
    if (navRef.current) setMenuTop(Math.round(navRef.current.getBoundingClientRect().bottom));
    setMenuOpen((o) => !o);
  };
  /**
   * A menu link: on the home page, close first (the page is locked while the
   * menu is open) and then scroll to the section; other pages navigate.
   */
  const go = (href: string) => (e: React.MouseEvent) => {
    const hash = href.startsWith("/#") ? href.slice(2) : null;
    if (!hash || pathname !== "/") return close();
    const target = document.getElementById(hash);
    if (!target) return close();
    e.preventDefault();
    close();
    requestAnimationFrame(() => {
      glideTo(target);
      history.replaceState(null, "", `#${hash}`);
    });
  };

  return (
    <>
    <nav ref={navRef} className="fixed inset-x-0 top-0 z-[90] flex items-center justify-between gap-2 border-b border-white/[0.07] bg-[rgba(10,10,12,0.72)] px-4 py-3 backdrop-blur-[16px] sm:px-10">
      <Link href="/#top" aria-label="Smashers Table Tennis Club — home" className="flex shrink-0 items-center no-underline">
        <Logo priority className="h-[40px] w-[108px] min-[400px]:h-[44px] min-[400px]:w-[119px] sm:h-[58px] sm:w-[157px]" />
      </Link>

      <div className="hidden items-center gap-[26px] font-mono min-[1100px]:gap-[34px] text-xs uppercase tracking-[0.14em] min-[820px]:flex">
        {NAV_LINKS.map((l) => (
          <Link
            key={l.href}
            href={l.href}
            aria-current={isActive(l.href) ? "true" : undefined}
            className={`relative py-1.5 no-underline transition-colors hover:text-[var(--orange-2)] after:absolute after:inset-x-0 after:-bottom-0.5 after:h-[2px] after:origin-left after:rounded-full after:bg-[var(--orange)] after:transition-transform after:duration-300 ${
              isActive(l.href) ? "text-white after:scale-x-100" : "text-[#c8c8cf] after:scale-x-0"
            }`}
          >
            {t(`nav.${l.key}`)}
          </Link>
        ))}
      </div>

      <div className="flex shrink-0 items-center gap-2.5 sm:gap-[18px]">
        <span
          className={`flex items-center gap-2 font-mono text-[11px] tracking-[0.16em] ${statusReady ? "animate-[sm-fade-in_0.3s_ease-out]" : "invisible"}`}
          style={{ color: statusColor }}
          title={statusText}
        >
          <span
            className="h-2 w-2 animate-[sm-pulse_1.6s_ease-in-out_infinite] rounded-full motion-reduce:animate-none"
            style={{ background: statusColor, boxShadow: `0 0 10px ${statusColor}` }}
          />
          {/* The smallest phones show just the dot (the menu says open / closed). */}
          <span className="hidden text-[10px] min-[460px]:inline min-[560px]:text-[11px]">{statusText.split(/\s+/)[0]}<span className="hidden min-[560px]:inline">{statusText.includes(" ") ? " " + statusText.split(/\s+/).slice(1).join(" ") : ""}</span></span>
        </span>

        {isUser ? (
          <button
            type="button"
            onClick={onAccount}
            aria-label={t("nav.account")}
            data-testid="nav-account"
            className={`${authWait} flex items-center gap-2 whitespace-nowrap rounded-lg border border-white/[0.14] bg-white/[0.05] px-3 py-[9px] text-[13px] font-semibold text-[var(--text)] transition-colors hover:border-white/30 sm:px-4`}
          >
            <span className="h-[7px] w-[7px] rounded-full bg-[var(--acid)]" />
            {firstName && <span className="hidden min-[760px]:inline">{firstName} · </span>}
            <span className="hidden min-[480px]:inline">{t("nav.account")}</span>
            <UserIcon className="min-[480px]:hidden" />
          </button>
        ) : (
          <button
            type="button"
            onClick={onLogin}
            aria-label={t("nav.login")}
            data-testid="nav-login"
            className={`${authWait} flex items-center gap-2 whitespace-nowrap rounded-lg border border-white/[0.18] bg-transparent px-3 py-2.5 font-mono text-xs uppercase tracking-[0.1em] text-[#c8c8cf] transition-colors hover:border-[var(--orange-2)] hover:text-[var(--orange-2)] sm:px-4`}
          >
            <UserIcon className="min-[480px]:hidden" />
            <span className="hidden min-[480px]:inline">{t("nav.login")}</span>
          </button>
        )}

        <Link
          href="/#booking"
          className="whitespace-nowrap rounded-xl bg-[var(--orange)] px-3.5 py-[11px] text-sm font-bold tracking-[0.02em] text-[#0a0a0c] shadow-[0_6px_24px_rgba(255,94,26,.35)] transition-[transform,box-shadow] duration-150 hover:-translate-y-0.5 hover:shadow-[0_10px_30px_rgba(255,94,26,.5)] sm:px-5"
        >
          {bookFirst}
          {bookRest.length > 0 && <span className="hidden min-[520px]:inline"> {bookRest.join(" ")}</span>}
        </Link>

        <button
          type="button"
          onClick={toggle}
          aria-label={menuOpen ? "Close menu" : "Open menu"}
          aria-expanded={menuOpen}
          aria-controls="site-menu"
          data-testid="nav-menu"
          className="flex h-[42px] w-[42px] shrink-0 items-center justify-center rounded-lg border border-white/[0.14] bg-white/[0.05] text-[var(--text)] transition-colors hover:border-white/30 min-[820px]:hidden"
        >
          <MenuIcon open={menuOpen} />
        </button>
      </div>
    </nav>

    {menuOpen && (
      <div className="fixed inset-0 z-[89] min-[820px]:hidden" data-testid="site-menu-layer">
        <button type="button" aria-label="Close menu" onClick={close} className="absolute inset-0 animate-[sm-fade-in_0.2s_ease-out] bg-black/60 backdrop-blur-[2px] motion-reduce:animate-none" />
        <div
          id="site-menu"
          role="dialog"
          aria-label="Site menu"
          data-testid="site-menu"
          style={{ top: menuTop, maxHeight: `calc(100dvh - ${menuTop}px)` }}
          className="absolute inset-x-0 animate-[sm-appear_0.26s_cubic-bezier(0.22,0.8,0.3,1)] overflow-y-auto overscroll-contain border-b border-white/[0.08] bg-[#0d0d10] px-4 pb-6 pt-2 shadow-[0_24px_60px_rgba(0,0,0,.6)] motion-reduce:animate-none sm:px-10"
        >
          <div className="mb-1 flex items-center gap-2 py-2 font-mono text-[11px] uppercase tracking-[0.16em]" style={{ color: statusColor }}>
            <span className="h-2 w-2 rounded-full" style={{ background: statusColor, boxShadow: `0 0 10px ${statusColor}` }} />
            {statusText}
          </div>
          <ul className="flex flex-col">
            {MENU_LINKS.map((l, i) => (
              <li
                key={l.href}
                className="animate-[sm-appear_0.32s_ease-out_both] border-b border-white/[0.06] last:border-b-0 motion-reduce:animate-none"
                style={{ animationDelay: `${40 + i * 28}ms` }}
              >
                <Link
                  href={l.href}
                  onClick={go(l.href)}
                  data-testid={`menu-${l.href.replace(/[^a-z]/g, "")}`}
                  className="flex min-h-[54px] items-center justify-between gap-3 py-2.5 no-underline"
                >
                  <span>
                    <span className="block text-[16px] font-semibold text-[var(--text)]">{t(`menu.${l.key}`)}</span>
                    {t(`menu.${l.key}.hint`) && <span className="block text-[12.5px] text-[#9d9da6]">{t(`menu.${l.key}.hint`)}</span>}
                  </span>
                  <span aria-hidden className="text-[18px] text-[var(--orange-2)]">→</span>
                </Link>
              </li>
            ))}
          </ul>
          <button
            type="button"
            onClick={() => {
              close();
              (isUser ? onAccount : onLogin)?.();
            }}
            className="mt-4 w-full rounded-xl border border-white/[0.16] bg-white/[0.04] p-3.5 text-[15px] font-semibold text-[var(--text)]"
          >
            {isUser ? `${t("menu.account")}${firstName ? ` · ${firstName}` : ""}` : t("menu.login")}
          </button>
          <InstallAppButton
            onDone={close}
            className="mt-2.5 w-full rounded-xl border border-[rgba(255,94,26,0.4)] bg-[rgba(255,94,26,0.08)] p-3.5 text-[15px] font-semibold text-[var(--orange-2)]"
          />
        </div>
      </div>
    )}
    </>
  );
}

function MenuIcon({ open }: { open: boolean }) {
  return (
    <svg aria-hidden viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
      {open ? (
        <path d="M6 6l12 12M18 6L6 18" />
      ) : (
        <path d="M4 7h16M4 12h16M4 17h16" />
      )}
    </svg>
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

import Image from "next/image";
import Link from "next/link";
import type { Config } from "@/types";

/**
 * `#visit` footer: logo + blurb, social links, address/contact, hours + status
 * pill, explore links, and the staff-portal link. Mirrors the design footer.
 */
export function SiteFooter({
  config,
  openNow,
}: {
  config: Config;
  openNow: boolean;
}) {
  const statusColor = openNow ? "var(--acid)" : "var(--orange)";
  const statusText = openNow ? "OPEN NOW" : "CLOSED";

  const socials: { label: string; href: string }[] = [
    { label: "IG", href: config.social.ig },
    { label: "FB", href: config.social.fb },
    { label: "WA", href: config.social.wa },
  ];

  return (
    <footer
      id="visit"
      className="relative z-[2] border-t border-white/[0.07] bg-[#0d0d10] px-5 pb-9 pt-[70px] sm:px-10"
    >
      <div className="mx-auto grid max-w-[1280px] grid-cols-1 gap-10 min-[560px]:grid-cols-2 min-[860px]:grid-cols-[1.6fr_1fr_1fr_1fr]">
        <div>
          <Image
            src="/assets/smashers-logo.webp"
            alt="Smashers"
            width={56}
            height={56}
            className="mb-[18px]"
          />
          <p className="max-w-[280px] text-sm leading-[1.6] text-[#9d9da6]">
            {config.footerBlurb}
          </p>
          <div className="mt-5 flex gap-2.5">
            {socials.map((s) => (
              <a
                key={s.label}
                href={s.href}
                className="flex h-[38px] w-[38px] items-center justify-center rounded-[10px] border border-white/10 bg-white/[0.05] font-mono text-xs text-[#c8c8cf] no-underline transition-colors hover:bg-[var(--orange)] hover:text-[#0a0a0c]"
              >
                {s.label}
              </a>
            ))}
          </div>
        </div>

        <div>
          <div className="mb-[18px] font-mono text-[11px] uppercase tracking-[0.16em] text-[var(--orange-2)]">
            Visit
          </div>
          <p className="whitespace-pre-line text-sm leading-[1.7] text-[#c8c8cf]">
            {config.address}
          </p>
          <p className="mt-3 text-sm leading-[1.7] text-[#9d9da6]">
            {config.contactEmail}
            <br />
            {config.contactPhone}
          </p>
        </div>

        <div>
          <div className="mb-[18px] font-mono text-[11px] uppercase tracking-[0.16em] text-[var(--orange-2)]">
            Hours
          </div>
          <div className="flex justify-between text-sm leading-[2] text-[#c8c8cf]">
            <span>Mon – Fri</span>
            <span>{config.hoursWeekday}</span>
          </div>
          <div className="flex justify-between text-sm leading-[2] text-[#c8c8cf]">
            <span>Sat – Sun</span>
            <span>{config.hoursWeekend}</span>
          </div>
          <div
            className="mt-2.5 flex items-center gap-2 font-mono text-[11px] tracking-[0.1em]"
            style={{ color: statusColor }}
          >
            <span
              className="h-[7px] w-[7px] rounded-full"
              style={{ background: statusColor, boxShadow: `0 0 8px ${statusColor}` }}
            />
            {statusText}
          </div>
        </div>

        <div>
          <div className="mb-[18px] font-mono text-[11px] uppercase tracking-[0.16em] text-[var(--orange-2)]">
            Explore
          </div>
          <div className="flex flex-col gap-[11px] text-sm">
            {[
              { href: "#rates", label: "Rates" },
              { href: "#booking", label: "Book a table" },
              { href: "#events", label: "Events" },
              { href: "#rates", label: "Membership" },
            ].map((l, i) => (
              <a
                key={i}
                href={l.href}
                className="text-[#c8c8cf] no-underline transition-colors hover:text-[var(--orange-2)]"
              >
                {l.label}
              </a>
            ))}
          </div>
        </div>
      </div>

      <div className="mx-auto mt-[46px] flex max-w-[1280px] flex-wrap justify-between gap-3 border-t border-white/[0.07] pt-6 font-mono text-[11px] tracking-[0.1em] text-[#6b6b74]">
        <span>© 2026 SMASHERS TABLE TENNIS ARENA</span>
        <span>
          LAHORE · PAKISTAN ·{" "}
          <Link
            href="/staff"
            className="border-b border-white/[0.12] text-[#6b6b74] no-underline"
          >
            Staff
          </Link>
        </span>
      </div>
    </footer>
  );
}

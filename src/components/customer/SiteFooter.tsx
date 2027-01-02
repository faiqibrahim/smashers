import type { CSSProperties } from "react";
import type { Config } from "@/types";
import { weeklyHours } from "@/lib/hours";
import { isLink, socialLinks, telHref } from "@/lib/contact";
import { Logo } from "./Logo";
import { SocialIcon } from "./SocialIcon";
import { InstallAppButton } from "./InstallApp";
import { FooterFold } from "./FooterFold";
import { useText } from "./SiteText";

/** Brand colours, used as the hover background of each social button. */
const BRAND = { ig: "#E4405F", fb: "#0866FF", yt: "#FF0000", wa: "#25D366" } as const;

/**
 * Footer: logo + blurb, social links (IG / FB / YT / WA; blank ones hidden),
 * address (→ Google Maps) + "Get directions", phone / WhatsApp / email, hours +
 * status pill (weekly hours from config), and explore links.
 */
export function SiteFooter({
  config,
  openNow,
  staffView = false,
  onStaff,
}: {
  config: Config;
  openNow: boolean;
  /** Staff view unlocked on this device. */
  staffView?: boolean;
  /** Open the staff passcode prompt (or lock, when unlocked). */
  onStaff?: () => void;
}) {
  const statusColor = openNow ? "var(--acid)" : "var(--orange)";
  const t = useText();
  const statusText = t(openNow ? "status.open" : "status.closed").toUpperCase();

  const socials = socialLinks(config);
  const ext = { target: "_blank", rel: "noopener noreferrer" } as const;

  return (
    <footer
      className="relative z-[2] border-t border-white/[0.07] bg-[#0d0d10] px-5 pb-9 pt-12 sm:px-10 sm:pt-[70px]"
    >
      <div className="mx-auto grid max-w-[1280px] grid-cols-1 gap-10 max-[559px]:gap-0 min-[560px]:grid-cols-2 min-[860px]:grid-cols-[1.6fr_1fr_1fr_1fr]">
        <div className="max-[559px]:pb-8">
          <Logo height={70} className="-ml-1 mb-[18px]" />
          <p className="max-w-[280px] text-sm leading-[1.6] text-[#9d9da6]">
            {config.footerBlurb}
          </p>
          <div className="mt-5 flex gap-2.5">
            {socials.map((s) => (
              <a
                key={s.key}
                href={s.href}
                {...ext}
                aria-label={s.name}
                title={s.name}
                data-testid={`social-${s.key}`}
                className="flex h-11 w-11 items-center justify-center rounded-[10px] border sm:h-10 sm:w-10 border-white/10 bg-white/[0.05] text-[#e6e6ea] no-underline transition-colors hover:border-transparent hover:bg-[var(--brand)] hover:text-white"
                style={{ "--brand": BRAND[s.key] } as CSSProperties}
              >
                <SocialIcon name={s.key} size={19} />
              </a>
            ))}
          </div>
        </div>

        <div className="max-[559px]:border-b max-[559px]:border-white/[0.07] max-[559px]:pb-6">
          <div className="mb-[18px] font-mono text-[11px] uppercase tracking-[0.16em] text-[var(--orange-2)]">
            Visit
          </div>
          <p data-testid="footer-address" className="whitespace-pre-line text-sm leading-[1.7] text-[#c8c8cf]">{config.address}</p>
          {isLink(config.mapsUrl) && (
            <a
              href={config.mapsUrl}
              {...ext}
              className="mt-3 inline-block rounded-lg border border-[var(--orange)] px-3.5 py-2 font-mono text-[11px] uppercase tracking-[0.12em] text-[var(--orange-2)] no-underline transition-colors hover:bg-[var(--orange)] hover:text-[#0a0a0c]"
            >
              Get directions →
            </a>
          )}
          <div className="mt-3 flex flex-col text-sm leading-[1.8] text-[#9d9da6]">
            {config.contactPhone && (
              <a href={telHref(config.contactPhone)} className="no-underline hover:text-[var(--orange-2)] max-sm:inline-block max-sm:py-2">
                {config.contactPhone}
              </a>
            )}
            {config.contactEmail && (
              <a href={`mailto:${config.contactEmail}`} className="no-underline hover:text-[var(--orange-2)] max-sm:inline-block max-sm:py-2">
                {config.contactEmail}
              </a>
            )}
          </div>
        </div>

        <FooterFold
          title="Hours"
          testId="footer-hours"
          aside={
            <span className="font-mono text-[11px] tracking-[0.1em]" style={{ color: statusColor }}>
              {statusText}
            </span>
          }
        >
          {weeklyHours(config).map((line) => (
            <div key={line.days} className="flex justify-between gap-4 text-sm leading-[2] text-[#c8c8cf]">
              <span>{line.days}</span>
              <span>{line.range}</span>
            </div>
          ))}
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
        </FooterFold>

        <FooterFold title="Explore" testId="footer-explore">
          <div className="flex flex-col gap-[11px] text-sm max-sm:gap-0">
            {(
              [
                { href: "/#rates", key: "menu.rates" },
                { href: "/#booking", key: "menu.booking" },
                { href: "/#live", key: "menu.live" },
                { href: "/#events", key: "menu.events" },
                { href: "/leagues", key: "menu.rankings" },
                { href: "/#visit", key: "menu.visit" },
              ] as const
            ).map((l, i) => (
              <a
                key={i}
                href={l.href}
                className="text-[#c8c8cf] no-underline transition-colors hover:text-[var(--orange-2)] max-sm:py-2.5 max-sm:text-[15px]"
              >
                {t(l.key)}
              </a>
            ))}
          </div>
        </FooterFold>
      </div>

      <div className="mx-auto mt-8 max-w-[1280px] sm:mt-[40px]">
        <InstallAppButton className="rounded-xl border border-white/[0.16] bg-white/[0.04] px-5 py-3 text-[14px] font-semibold text-[var(--text)] transition-colors hover:border-[var(--orange-2)] hover:text-[var(--orange-2)]" />
      </div>

      <div className="mx-auto mt-6 flex max-w-[1280px] flex-wrap justify-between gap-3 border-t border-white/[0.07] pt-6 font-mono text-[11px] tracking-[0.1em] text-[#85858d]">
        <span>© 2026 {config.arena.toUpperCase()}</span>
        <span className="flex items-center gap-4">
          {t("footer.bottom") && <span>{t("footer.bottom")}</span>}
          {onStaff && (
            <button
              type="button"
              data-testid="staff-link"
              onClick={onStaff}
              className="border-l border-white/10 pl-4 uppercase tracking-[0.1em] text-[#7d7d86] transition-colors hover:text-[var(--orange-2)]"
            >
              {staffView ? "Staff view · lock" : "Staff"}
            </button>
          )}
        </span>
      </div>
    </footer>
  );
}

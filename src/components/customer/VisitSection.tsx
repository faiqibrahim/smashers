import type { Config } from "@/types";
import { isLink, mapsEmbedSrc, ratingLine, reviewsHref, telHref } from "@/lib/contact";
import { SectionTitle } from "./SectionTitle";
import { useText } from "./SiteText";

/**
 * `#visit` — where to find the club: a keyless Google Maps embed (Google's own
 * place card, with its live star rating + review count), the address, and
 * buttons for directions, Google reviews, a call and WhatsApp. The embed query
 * is the Settings key `mapsEmbedQuery` (blank hides the map).
 */
export function VisitSection({ config }: { config: Config }) {
  const embed = mapsEmbedSrc(config.mapsEmbedQuery);
  const rating = ratingLine(config);
  const t = useText();
  const directions = t("visit.directions");

  return (
    <section id="visit" className="relative z-[2] mx-auto max-w-[1280px] scroll-mt-24 px-5 sm:px-10 py-[36px] sm:py-[52px]">
      <div className="mb-6 sm:mb-[34px]">
        <SectionTitle texts="visit" />
      </div>

      <div className={`grid grid-cols-1 items-stretch gap-3 sm:gap-[22px] ${embed ? "min-[900px]:grid-cols-[1.5fr_1fr]" : ""}`}>
        {embed && (
          <div className="relative overflow-hidden rounded-[20px] border border-white/[0.1] bg-[#111115] bg-[radial-gradient(circle_at_50%_45%,rgba(255,94,26,.18),transparent_55%),repeating-linear-gradient(0deg,transparent,transparent_39px,rgba(255,255,255,.04)_39px,rgba(255,255,255,.04)_40px),repeating-linear-gradient(90deg,transparent,transparent_39px,rgba(255,255,255,.04)_39px,rgba(255,255,255,.04)_40px)]">
            {/* Shown while the map loads (or if it can't). */}
            <div aria-hidden className="absolute inset-0 flex flex-col items-center justify-center gap-2 font-mono text-[11px] uppercase tracking-[0.16em] text-[#9d9da6]">
              <span className="text-[28px] leading-none text-[var(--orange)]">●</span>
              Loading map…
            </div>
            <iframe
              title={`Map — ${config.arena}`}
              src={embed}
              loading="lazy"
              referrerPolicy="no-referrer-when-downgrade"
              allowFullScreen
              data-testid="visit-map"
              className="relative block h-[210px] w-full border-0 sm:h-[360px] min-[900px]:h-[420px]"
            />
          </div>
        )}

        <div className="flex flex-col justify-between gap-5 rounded-[20px] border border-white/[0.08] bg-[#111115] p-5 sm:gap-6 sm:p-[26px]">
          <div>
            <div className="mb-2 font-display text-[clamp(22px,6.5vw,26px)] uppercase leading-[1.05] [text-wrap:balance]">{config.arena}</div>
            {isLink(config.mapsUrl) ? (
              <a
                href={config.mapsUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="whitespace-pre-line text-[15px] leading-[1.6] text-[#c8c8cf] underline decoration-white/20 underline-offset-4 hover:text-white"
              >
                {config.address}
              </a>
            ) : (
              <p className="whitespace-pre-line text-[15px] leading-[1.6] text-[#c8c8cf]">{config.address}</p>
            )}
            <div className="mt-4 flex flex-col gap-1.5 text-sm">
              {config.contactPhone && (
                <a href={telHref(config.contactPhone)} className="text-[#c8c8cf] no-underline hover:text-[var(--orange-2)] max-sm:hidden">
                  Call {config.contactPhone}
                </a>
              )}
              {config.contactEmail && (
                <a href={`mailto:${config.contactEmail}`} className="text-[#c8c8cf] no-underline hover:text-[var(--orange-2)]">
                  {config.contactEmail}
                </a>
              )}
            </div>
          </div>

          {/* Phones (client, 2026-12-28): Directions | Call side by side, reviews under them. */}
          <div className="grid grid-cols-2 gap-2.5 sm:flex sm:flex-col">
            {isLink(config.mapsUrl) && (
              <a
                href={config.mapsUrl}
                target="_blank"
                rel="noopener noreferrer"
                data-testid="visit-directions"
                className={`${config.contactPhone ? "" : "col-span-2 "}rounded-xl bg-[var(--orange)] px-5 py-3.5 text-center text-[15px] font-bold text-[#0a0a0c] no-underline shadow-[0_10px_30px_rgba(255,94,26,.35)] transition-transform hover:-translate-y-0.5`}
              >
                <span className="sm:hidden">{directions.replace(/^get\s+/i, "").replace(/\s*→\s*$/, "").replace(/^./, (c) => c.toUpperCase())}</span>
                <span className="max-sm:hidden">{directions}</span>
              </a>
            )}
            {config.contactPhone && (
              <a
                href={telHref(config.contactPhone)}
                data-testid="visit-call"
                className={`rounded-xl border border-white/[0.16] bg-white/[0.04] px-5 py-3.5 text-center text-[15px] font-semibold text-[var(--text)] no-underline sm:hidden ${isLink(config.mapsUrl) ? "" : "col-span-2"}`}
              >
                Call
              </a>
            )}
            {isLink(reviewsHref(config)) && (
              <a
                href={reviewsHref(config)}
                target="_blank"
                rel="noopener noreferrer"
                data-testid="visit-reviews"
                className="col-span-2 rounded-xl border border-white/[0.16] bg-white/[0.04] px-5 py-3.5 text-center text-[15px] font-semibold text-[var(--text)] no-underline transition-colors hover:border-white/30"
              >
                {rating ? (
                  <>
                    <span className="text-[var(--acid)]">★ {rating.rating}</span> · {rating.reviews === "on Google" ? t("visit.reviews") : `Read our ${rating.reviews}`}
                  </>
                ) : (
                  t("visit.reviews")
                )}
              </a>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}

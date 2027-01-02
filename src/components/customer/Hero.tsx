import type { Config } from "@/types";
import { minLabel } from "@/lib/time";
import { ratingLine, reviewsHref } from "@/lib/contact";
import { Em } from "./SiteText";

/**
 * Hero: eyebrow, the club's name as the headline (Anton, orange/white
 * gradients), the design's "Where Lahore comes to smash." tagline, sub-paragraph,
 * CTAs, an address + directions line, and the stat strip. Table count and hours
 * come from config; the Google rating shows only when the owner has entered it
 * (Settings `googleRating` / `googleReviews`) — no made-up numbers.
 */
export function Hero({
  config: sheet,
  openNow = true,
  statusReady = true,
  loading = false,
}: {
  config: Config;
  openNow?: boolean;
  /** False until the browser's clock is known (open / closed waits, invisible). */
  statusReady?: boolean;
  loading?: boolean;
}) {
  // Until the sheet answers, the lines the owner can switch off stay hidden —
  // the defaults would flash and then vanish on every refresh. They fade in once known.
  const config: Config = loading
    ? { ...sheet, heroEyebrow: "", heroTagline: "", heroSub: "", heroButton2: "" }
    : sheet;
  const tablesLabel = (config.tables < 10 ? "0" : "") + config.tables;
  // Earliest opening and latest closing across the regular week.
  const regular = config.hours.filter((h) => h.dateISO == null && !h.closed);
  const opens = regular.length ? Math.min(...regular.map((h) => h.openMin)) : null;
  const closes = regular.length ? Math.max(...regular.map((h) => h.closeMin)) : null;
  const short = (min: number) => minLabel(min).replace(" ", "");
  const rating = ratingLine(config);
  // "Smashers Table Tennis Club" → orange "Smashers" + white rest.
  const [first, ...rest] = config.arena.trim().split(/\s+/);
  // Tagline from the sheet (Texts hero.tagline): *word* is orange, else the last word.
  const tagWords = config.heroTagline.trim().split(/\s+/);
  const tagLast = tagWords.pop() ?? "";

  return (
    <header
      id="top"
      className="relative flex flex-col overflow-hidden px-5 pb-14 pt-[124px] sm:min-h-screen sm:justify-center sm:px-10 sm:pb-[60px] sm:pt-[140px]"
      style={{
        background:
          "radial-gradient(1000px 680px at 82% 6%,rgba(255,94,26,.22),transparent 58%),radial-gradient(700px 500px at 8% 92%,rgba(40,90,180,.16),transparent 60%),#0a0a0c",
      }}
    >
      {/* Vertical pinstripe field */}
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 max-sm:hidden"
        style={{
          backgroundImage:
            "repeating-linear-gradient(90deg,transparent,transparent 119px,rgba(255,255,255,.035) 119px,rgba(255,255,255,.035) 120px)",
        }}
      />
      {/* Phones: a soft orange light behind the title. */}
      <div
        aria-hidden
        className="pointer-events-none absolute -left-24 top-[70px] h-[380px] w-[520px] rounded-full bg-[radial-gradient(closest-side,rgba(255,94,26,0.20),transparent)] sm:hidden"
      />
      {/* The ball + its streak */}
      <div
        aria-hidden
        className="absolute -right-6 top-[88px] h-[76px] w-[76px] sm:right-[9%] sm:top-[18%] sm:h-40 sm:w-40 animate-[sm-bounce_3.4s_ease-in-out_infinite] rounded-full shadow-[0_0_70px_rgba(255,94,26,.6),inset_-8px_-10px_26px_rgba(120,30,0,.5)] motion-reduce:animate-none"
        style={{
          background:
            "radial-gradient(circle at 34% 30%,#ffd9a8,#ff7a33 38%,#ff5e1a 64%,#c9410d 100%)",
        }}
      />
      <div
        aria-hidden
        className="absolute right-[6%] top-[100px] h-1.5 w-80 max-sm:hidden sm:top-[10%] animate-[sm-streak_5s_linear_infinite] opacity-60 blur-[2px] motion-reduce:animate-none"
        style={{
          background: "linear-gradient(90deg,transparent,rgba(255,94,26,.55))",
        }}
      />
      <div
        aria-hidden
        className="absolute -bottom-[90px] -left-[60px] h-[420px] w-[420px] rounded-full border-2 border-white/5 max-sm:hidden"
      />

      <div className="relative z-[2] max-w-[1180px]">
        {config.heroEyebrow && (
        <div className="mb-6 flex animate-[sm-appear_.35s_ease-out] items-center gap-3.5 pr-14 max-sm:hidden font-mono text-[11px] uppercase leading-[1.6] tracking-[0.18em] text-[#9d9da6] [text-wrap:balance] sm:mb-[30px] sm:pr-0 sm:text-xs sm:tracking-[0.22em]">
          <span className="h-px w-[30px] shrink-0 bg-[var(--orange)]" />
          {config.heroEyebrow}
        </div>
        )}
        <h1 data-testid="hero-title" className="font-display font-normal uppercase leading-[0.88] tracking-[-0.01em]">
          <span className="block bg-[linear-gradient(176deg,#ff8a3d,#ff5e1a)] bg-clip-text text-[clamp(64px,13vw,190px)] max-sm:text-[clamp(60px,18.5vw,76px)] text-transparent [text-shadow:0_0_50px_rgba(255,94,26,.35)]">
            {first}
          </span>
          {rest.length > 0 && (
            <span className="mt-2 block bg-[linear-gradient(176deg,#ffffff,#9d9da6)] sm:mt-1 bg-clip-text text-[clamp(32px,6.6vw,96px)] text-transparent max-sm:text-[clamp(30px,9.4vw,40px)]">
              {rest.join(" ")}
            </span>
          )}
        </h1>
        {tagLast && (
          <p className="mt-5 animate-[sm-appear_.35s_ease-out] font-display text-[clamp(22px,2.6vw,36px)] uppercase leading-none tracking-[0.01em] text-[#c8c8cf]">
            {config.heroTagline.includes("*") ? (
              <span className="[&_em]:not-italic [&_em]:text-[var(--orange-2)]">
                <Em text={config.heroTagline.trim()} />
              </span>
            ) : (
              <>
                {tagWords.join(" ")} <span className="text-[var(--orange-2)]">{tagLast}</span>
              </>
            )}
          </p>
        )}
        {config.heroSub && (
          <p className="mt-4 max-w-[560px] animate-[sm-appear_.35s_ease-out] text-[17px] max-sm:hidden sm:mt-6 leading-[1.6] text-[#b6b6bd] sm:text-[18px]">
            {config.heroSub}
          </p>
        )}
        {/* Phones (client, 2026-12-28): one glassy info card instead of the big numbers. */}
        <div
          data-testid="hero-info"
          className="mt-8 grid grid-cols-3 divide-x divide-white/[0.08] rounded-2xl border border-white/[0.1] bg-[linear-gradient(180deg,rgba(255,255,255,0.07),rgba(255,255,255,0.02))] py-4 text-center shadow-[0_16px_40px_rgba(0,0,0,0.35)] backdrop-blur-[10px] sm:hidden"
        >
          <div className="px-2">
            <div className={`flex items-center justify-center gap-1.5 font-display text-[19px] uppercase leading-none ${openNow ? "text-[var(--acid)]" : "text-[var(--orange-2)]"} ${statusReady ? "animate-[sm-fade-in_0.3s_ease-out]" : "invisible"}`}>
              <span className="h-[7px] w-[7px] rounded-full bg-current" />
              {openNow ? "Open" : "Closed"}
            </div>
            <div className="mt-1.5 font-mono text-[9.5px] uppercase tracking-[0.12em] text-[#9d9da6]">Right now</div>
          </div>
          <div className="px-2">
            <div className="font-display text-[19px] leading-none text-[var(--orange-2)]">{tablesLabel}</div>
            <div className="mt-1.5 font-mono text-[9.5px] uppercase tracking-[0.12em] text-[#9d9da6]">{config.heroStatTables || "Tables"}</div>
          </div>
          <div className="px-2">
            <div className="whitespace-nowrap font-display text-[19px] leading-none text-[var(--text)]">
              {opens != null && closes != null ? `${short(opens)}–${short(closes)}` : "—"}
            </div>
            <div className="mt-1.5 font-mono text-[9.5px] uppercase tracking-[0.12em] text-[#9d9da6]">{config.heroStatHours || "Hours"}</div>
          </div>
        </div>

        <div className="mt-9 flex items-center gap-6 sm:mt-9 sm:flex-wrap sm:gap-4">
          <a
            href="#booking"
            className="whitespace-nowrap rounded-xl bg-[var(--orange)] px-7 py-3.5 text-center text-[16px] font-bold max-sm:shadow-[0_6px_22px_rgba(255,94,26,.28)] sm:px-4 sm:py-4 sm:text-base sm:px-[30px] text-[#0a0a0c] shadow-[0_10px_36px_rgba(255,94,26,.4)] transition-transform duration-150 hover:-translate-y-[3px] hover:shadow-[0_16px_44px_rgba(255,94,26,.55)]"
          >
            {config.heroButton}
          </a>
          {config.heroButton2 && (
          <a
            href="#rates"
            className="max-sm:hidden whitespace-nowrap rounded-xl border border-white/[0.16] bg-white/[0.04] px-4 py-3 text-center text-base font-semibold sm:py-4 sm:px-[30px] text-[var(--text)] transition-colors hover:border-white/30 hover:bg-white/[0.08]"
          >
            {config.heroButton2}
          </a>
          )}
          {config.heroButton2 && (
            <a href="#rates" className="-my-3 px-1 py-3 font-semibold text-[15px] text-[var(--orange-2)] no-underline sm:hidden">
              {config.heroButton2.replace(/\s*→\s*$/, "")} →
            </a>
          )}
        </div>

        <div className="mt-6 flex flex-wrap items-center gap-x-5 gap-y-2.5 text-[12.5px] leading-[1.5] text-[#9d9da6] sm:mt-7 sm:text-[14px] sm:text-[#c8c8cf]">
          {config.address && (
            <span className="flex items-start gap-2">
              <PinIcon />
              <span>{config.address.replace(/\n/g, ", ")}</span>
            </span>
          )}
        </div>
        {rating && (
          <a
            href={reviewsHref(config)}
            target="_blank"
            rel="noopener noreferrer"
            data-testid="hero-rating"
            className="mt-3 inline-flex items-center gap-2 text-[14px] text-[#c8c8cf] no-underline hover:text-white"
          >
            <span className="text-[var(--acid)]">★ {rating.rating}</span>
            <span>· {rating.reviews}</span>
          </a>
        )}

        <div className="mt-7 flex flex-wrap gap-y-6 max-sm:hidden sm:mt-12">
          <HeroStat value={tablesLabel} label={config.heroStatTables} valueClass="text-[var(--orange-2)]" className="border-r border-white/10 pr-5 sm:pr-10" />
          {opens != null && closes != null && (
            <HeroStat
              value={
                <>
                  {short(opens).replace(/(AM|PM)$/, "")}
                  <span className="text-[22px] text-[#9d9da6]">{short(opens).slice(-2)}</span>
                  <span className="px-1 text-[22px] text-[#9d9da6]">–</span>
                  {short(closes).replace(/(AM|PM)$/, "")}
                  <span className="text-[22px] text-[#9d9da6]">{short(closes).slice(-2)}</span>
                </>
              }
              label={config.heroStatHours}
              className={`px-5 sm:px-10 ${rating ? "border-r border-white/10" : ""}`}
            />
          )}
          {rating && (
            <HeroStat
              value={
                <>
                  {rating.rating}
                  <span className="text-[22px] text-[#9d9da6]">★</span>
                </>
              }
              label="Google rating"
              valueClass="text-[var(--acid)]"
              className="px-5 sm:px-10"
            />
          )}
        </div>
      </div>
    </header>
  );
}

function HeroStat({
  value,
  label,
  valueClass = "text-[var(--text)]",
  className = "",
}: {
  value: React.ReactNode;
  label: string;
  valueClass?: string;
  className?: string;
}) {
  return (
    <div className={className}>
      <div className={`font-display text-[42px] leading-none ${valueClass}`}>{value}</div>
      <div className="mt-1 font-mono text-[11px] uppercase tracking-[0.16em] text-[#9d9da6]">
        {label}
      </div>
    </div>
  );
}

function PinIcon() {
  return (
    <svg aria-hidden viewBox="0 0 24 24" width="16" height="16" className="mt-[2px] shrink-0 text-[var(--orange-2)]" fill="currentColor">
      <path d="M12 2a7 7 0 0 0-7 7c0 5.2 7 13 7 13s7-7.8 7-13a7 7 0 0 0-7-7Zm0 9.5A2.5 2.5 0 1 1 12 6.5a2.5 2.5 0 0 1 0 5Z" />
    </svg>
  );
}

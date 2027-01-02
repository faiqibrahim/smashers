import { useText } from "./SiteText";

/**
 * Closing call-to-action band above the footer (design: "Your table is one tap
 * away."). Anchors back to the booking section.
 */
export function CTABand() {
  const t = useText();
  return (
    <section className="relative z-[2] px-5 py-[40px] sm:px-10 sm:py-[90px]">
      <div className="relative mx-auto max-w-[1280px] overflow-hidden rounded-[24px] border border-[rgba(255,94,26,0.25)] bg-[radial-gradient(700px_400px_at_80%_20%,rgba(255,94,26,.3),transparent_60%),linear-gradient(120deg,#1a1a20,#0e0e11)] px-6 py-10 sm:px-[50px] sm:py-16">
        <div className="absolute -right-5 -top-6 h-[64px] w-[64px] sm:-top-10 sm:right-10 sm:h-[120px] sm:w-[120px] animate-[sm-bounce_3.4s_ease-in-out_infinite] rounded-full bg-[radial-gradient(circle_at_34%_30%,#ffd9a8,#ff7a33_40%,#ff5e1a_66%)] shadow-[0_0_60px_rgba(255,94,26,.5)] motion-reduce:animate-none" />
        {t("cta.label") && (
          <div className="mb-[18px] font-mono text-xs uppercase tracking-[0.2em] text-[var(--orange-2)]">{t("cta.label")}</div>
        )}
        <h2 className="max-w-[900px] font-display [text-wrap:balance] text-[clamp(30px,5.5vw,72px)] uppercase leading-[0.92] tracking-[-0.01em]">
          {t("cta.title")}
        </h2>
        <a
          href="#booking"
          className="mt-7 inline-block whitespace-nowrap rounded-xl bg-[var(--orange)] px-7 py-3.5 text-center text-[16px] sm:mt-[34px] sm:px-9 sm:py-[17px] sm:text-[17px] font-bold text-[#0a0a0c] shadow-[0_6px_22px_rgba(255,94,26,.28)] sm:shadow-[0_12px_40px_rgba(255,94,26,.45)] transition-transform duration-150 hover:-translate-y-[3px]"
        >
          {t("cta.button")}
        </a>
      </div>
    </section>
  );
}

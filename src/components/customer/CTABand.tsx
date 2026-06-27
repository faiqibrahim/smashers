/**
 * Closing call-to-action band above the footer (design: "Your table is one tap
 * away."). Anchors back to the booking section.
 */
export function CTABand() {
  return (
    <section className="relative z-[2] px-5 py-[90px] sm:px-10">
      <div className="relative mx-auto max-w-[1280px] overflow-hidden rounded-[24px] border border-[rgba(255,94,26,0.25)] bg-[radial-gradient(700px_400px_at_80%_20%,rgba(255,94,26,.3),transparent_60%),linear-gradient(120deg,#1a1a20,#0e0e11)] px-[50px] py-16">
        <div className="absolute -top-10 right-10 h-[120px] w-[120px] animate-[sm-bounce_3.4s_ease-in-out_infinite] rounded-full bg-[radial-gradient(circle_at_34%_30%,#ffd9a8,#ff7a33_40%,#ff5e1a_66%)] shadow-[0_0_60px_rgba(255,94,26,.5)] motion-reduce:animate-none" />
        <div className="mb-[18px] font-mono text-xs uppercase tracking-[0.2em] text-[var(--orange-2)]">
          Ready when you are
        </div>
        <h2 className="max-w-[760px] font-display text-[clamp(34px,5.5vw,72px)] uppercase leading-[0.92] tracking-[-0.01em]">
          Your table is one tap away.
        </h2>
        <a
          href="#booking"
          className="mt-[34px] inline-block rounded-[11px] bg-[var(--orange)] px-9 py-[17px] text-[17px] font-bold text-[#0a0a0c] shadow-[0_12px_40px_rgba(255,94,26,.45)] transition-transform duration-150 hover:-translate-y-[3px]"
        >
          Book a table now →
        </a>
      </div>
    </section>
  );
}

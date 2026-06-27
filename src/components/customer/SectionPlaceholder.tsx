/**
 * Temporary stand-in for a customer section still being ported. Keeps the page
 * anchors (`#booking`, `#events`) resolvable and the scroll rhythm intact until
 * the real grid (checkpoint 2) and events/modals (checkpoint 3) land.
 */
export function SectionPlaceholder({
  id,
  index,
  eyebrow,
  title,
}: {
  id: string;
  index: string;
  eyebrow: string;
  title: string;
}) {
  return (
    <section id={id} className="relative z-[2] mx-auto max-w-[1280px] scroll-mt-24 px-5 py-[110px] sm:px-10">
      <div className="mb-3.5 font-mono text-xs uppercase tracking-[0.2em] text-[var(--orange)]">
        {index} / {eyebrow}
      </div>
      <h2 className="font-display text-[clamp(34px,5vw,64px)] uppercase leading-[0.96] tracking-[-0.01em]">
        {title}
      </h2>
      <div className="mt-8 rounded-2xl border border-dashed border-white/15 bg-white/[0.02] px-6 py-16 text-center">
        <p className="font-mono text-xs uppercase tracking-[0.18em] text-[var(--text-faint)]">
          Coming next in the port
        </p>
      </div>
    </section>
  );
}

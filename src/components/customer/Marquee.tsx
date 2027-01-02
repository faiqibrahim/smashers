import { useText } from "./SiteText";

/**
 * Scrolling orange tag band under the hero (design: `sm-marquee`). The list is
 * doubled so the -50% keyframe loops seamlessly.
 */
const BAND = ["band.1", "band.2", "band.3", "band.4", "band.5", "band.6"] as const;

/** The words come from the sheet's Texts tab (`band.1`…`band.6`; blank = left out). */
export function Marquee() {
  const t = useText();
  const TAGS = BAND.map((k) => t(k)).filter(Boolean);
  if (!TAGS.length) return null;
  // Two identical halves: animating to translateX(-50%) lands exactly on the seam.
  const half = TAGS.flatMap((tag) => [tag, "●"]);
  const items = [...half, ...half];

  return (
    <div className="relative z-[2] overflow-hidden border-y border-black/15 bg-[var(--orange)] text-[#0a0a0c]">
      <div className="flex w-max animate-[sm-marquee_26s_linear_infinite] py-2.5 font-display text-[20px] uppercase sm:py-3.5 sm:text-[26px] tracking-[0.04em] motion-reduce:animate-none">
        {items.map((item, i) => (
          <span key={i} className="px-[26px]">
            {item}
          </span>
        ))}
      </div>
    </div>
  );
}

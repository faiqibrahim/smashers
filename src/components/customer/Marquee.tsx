/**
 * Scrolling orange tag band under the hero (design: `sm-marquee`). The list is
 * doubled so the -50% keyframe loops seamlessly.
 */
const TAGS = [
  "Live Booking",
  "Ranking League",
  "Group Training",
  "Singles · Doubles · Mix",
];

export function Marquee() {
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

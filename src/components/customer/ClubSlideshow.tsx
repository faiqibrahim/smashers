import { Poster } from "./Poster";
import type { SiteImage } from "@/lib/images";

/**
 * "Offers & updates" — offer / announcement banners from the sheet's Images
 * tab (group = slideshow, in `order`; optional `url` makes a banner clickable),
 * on a slightly tilted strip (like the orange marquee band; client pick
 * 2026-12-26) that flows right-to-left without stopping (`sm-marquee`: the
 * strip is doubled and slides -50%, so it loops seamlessly). `seconds` = how
 * long each banner takes to pass (Settings slideshowSeconds). Hovering an ad
 * gives it an orange edge; "reduce motion" = a still strip you can scroll
 * sideways. Banners are 4:5 posters that fill their frame; the same photo
 * listed twice shows once. Hidden when empty.
 */
export function ClubSlideshow({ images: listed, seconds }: { images: SiteImage[]; seconds: number }) {
  const images = uniqueBySrc(listed);
  const count = images.length;
  if (!count) return null;
  // Repeat the banners so one half of the strip is wider than any screen (≥ 5 banners).
  const reps = Math.max(1, Math.ceil(5 / count));
  const half = Array.from({ length: reps }, () => images).flat();
  const duration = Math.max(2, seconds) * half.length;

  return (
    <section id="offers" className="relative z-[2] scroll-mt-24 pt-[64px] sm:pt-[90px]">
      <div className="mx-auto mb-[34px] max-w-[1280px] px-5 sm:px-10">
        <div className="mb-3.5 font-mono text-xs uppercase tracking-[0.2em] text-[var(--orange)]">
          01 / What&apos;s new
        </div>
        <h2 className="font-display text-[clamp(34px,5vw,64px)] uppercase leading-[0.96] tracking-[-0.01em]">
          Offers &amp; updates.
        </h2>
      </div>

      <div
        data-testid="slideshow"
        role="region"
        aria-label="Offers and updates"
        className="relative overflow-hidden py-12 motion-reduce:overflow-x-auto"
      >
        {/* Soft fade at both screen edges. */}
        <div aria-hidden className="pointer-events-none absolute inset-y-0 left-0 z-[1] w-8 bg-[linear-gradient(90deg,#0a0a0c,transparent)] sm:w-20" />
        <div aria-hidden className="pointer-events-none absolute inset-y-0 right-0 z-[1] w-8 bg-[linear-gradient(270deg,#0a0a0c,transparent)] sm:w-20" />
        <div className="-mx-[4%] w-[108%] -rotate-[3deg]">
          <div
            data-testid="slideshow-track"
            className="flex w-max animate-[sm-marquee_linear_infinite] motion-reduce:animate-none"
            style={{ animationDuration: `${duration}s` }}
          >
            {[0, 1].map((copy) =>
              half.map((img, i) => {
                // Only the first set is read out / tabbable; the rest are visual repeats.
                const primary = copy === 0 && i < count;
                return <Banner key={`${copy}-${i}`} img={img} primary={primary} index={i} />;
              }),
            )}
          </div>
        </div>
      </div>
    </section>
  );
}

/** The same Drive photo listed in two Images rows shows once. */
function uniqueBySrc(images: SiteImage[]): SiteImage[] {
  const seen = new Set<string>();
  return images.filter((i) => (seen.has(i.src) ? false : (seen.add(i.src), true)));
}

function Banner({ img, primary, index }: { img: SiteImage; primary: boolean; index: number }) {
  const picture = (
    <Poster
      src={img.src}
      alt={primary ? img.title || "Smashers offer" : ""}
      sizes="(min-width: 1024px) 320px, (min-width: 640px) 280px, 62vw"
      eager
      className="h-full"
      imgClassName="transition-transform duration-500 group-hover/banner:scale-[1.04]"
      fit="fill"
    />
  );
  const external = img.url?.startsWith("http");
  return (
    <div
      data-testid={primary ? `slide-${index}` : undefined}
      aria-hidden={primary ? undefined : true}
      className="group/banner relative mr-[18px] aspect-[4/5] w-[62vw] max-w-[320px] shrink-0 overflow-hidden rounded-2xl border border-white/[0.08] bg-[#141418] transition-[border-color] duration-300 hover:border-[rgba(255,94,26,0.5)] sm:w-[280px] lg:w-[320px]"
    >
      {img.url ? (
        <a
          href={img.url}
          tabIndex={primary ? 0 : -1}
          data-testid={primary ? `slide-link-${index}` : undefined}
          aria-label={img.title || "Offer"}
          {...(external ? { target: "_blank", rel: "noopener noreferrer" } : {})}
          className="absolute inset-0 block outline-none focus-visible:ring-2 focus-visible:ring-[var(--orange)]"
        >
          {picture}
        </a>
      ) : (
        picture
      )}
    </div>
  );
}

"use client";

import { useEffect, useRef } from "react";
import { Poster } from "./Poster";
import type { SiteImage } from "@/lib/images";
import { SectionTitle } from "./SectionTitle";
import { Skeleton } from "./Skeleton";

/**
 * "Offers & updates" — offer / announcement banners from the sheet's Images
 * tab (group = slideshow, in `order`; optional `url` makes a banner clickable)
 * on a straight strip that flows right-to-left without stopping (`sm-marquee`:
 * the strip is doubled and slides -50%); the banner passing the middle of the
 * screen grows to full size and the others shrink and dim ("spotlight",
 * client pick 2026-12-27). `seconds` = Settings slideshowSeconds (time per
 * banner). Hover pauses it; "reduce motion" = a still strip you can scroll.
 * Banners are 4:5 posters; the same photo listed twice shows once. Hidden when empty.
 */
export function ClubSlideshow({ images: listed, seconds, loading = false }: { images: SiteImage[]; seconds: number; loading?: boolean }) {
  const images = uniqueBySrc(listed);
  if (!images.length && !loading) return null;

  return (
    <section id="offers" className="relative z-[2] scroll-mt-24 pt-[52px] sm:pt-[90px]">
      <div className="mx-auto mb-[34px] max-w-[1280px] px-5 sm:px-10">
        <SectionTitle label="What's new" sub="Deals, leagues and news from the club.">
          Offers &amp; <em>updates</em>
        </SectionTitle>
      </div>
      <div data-testid="slideshow" role="region" aria-label="Offers and updates" className="relative overflow-hidden motion-reduce:overflow-x-auto">
        {loading ? (
          <div className="flex justify-center gap-3 py-8">
            {[0, 1, 2, 3, 4].map((i) => (
              <Skeleton key={i} className={`aspect-[4/5] w-[54vw] max-w-[320px] shrink-0 rounded-2xl sm:w-[280px] lg:w-[320px] ${i === 2 ? "" : "scale-[0.8] opacity-60"}`} />
            ))}
          </div>
        ) : (
          <Strip images={images} secs={Math.max(2, seconds)} />
        )}
      </div>
    </section>
  );
}

/** Repeat the banners to at least `min` (so strips / rings are full). */
function fill(images: SiteImage[], min: number): SiteImage[] {
  const reps = Math.max(1, Math.ceil(min / images.length));
  return Array.from({ length: reps }, () => images).flat();
}

const EdgeFades = () => (
  <>
    <div aria-hidden className="pointer-events-none absolute inset-y-0 left-0 z-[3] w-8 bg-[linear-gradient(90deg,#0a0a0c,transparent)] sm:w-20" />
    <div aria-hidden className="pointer-events-none absolute inset-y-0 right-0 z-[3] w-8 bg-[linear-gradient(270deg,#0a0a0c,transparent)] sm:w-20" />
  </>
);

// ── the endless strip, the middle banner in the spotlight ──
function Strip({ images, secs }: { images: SiteImage[]; secs: number }) {
  const count = images.length;
  const half = fill(images, 5);
  const track = useRef<HTMLDivElement>(null);

  // Scale / dim each banner by its distance from the middle of the screen.
  useEffect(() => {
    if (!track.current || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const cards = [...track.current.querySelectorAll<HTMLElement>("[data-card]")];
    let raf = 0;
    const tick = () => {
      const mid = window.innerWidth / 2;
      for (const c of cards) {
        const r = c.getBoundingClientRect();
        const d = Math.min(1, Math.abs(r.left + r.width / 2 - mid) / (window.innerWidth * 0.55));
        const inner = c.firstElementChild as HTMLElement;
        inner.style.transform = `scale(${1 - 0.2 * d})`;
        inner.style.opacity = String(1 - 0.55 * d);
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [half.length]);

  return (
    <div className="py-10 sm:py-8">
      <EdgeFades />
      <div>
        <div
          ref={track}
          data-testid="slideshow-track"
          className={`flex w-max animate-[sm-marquee_linear_infinite] motion-reduce:animate-none hover:[animation-play-state:paused]`}
          style={{ animationDuration: `${secs * half.length}s` }}
        >
          {[0, 1].map((copy) =>
            half.map((img, i) => {
              const primary = copy === 0 && i < count;
              return (
                <div key={`${copy}-${i}`} data-card className="mr-[6px] sm:mr-3">
                  <div className="will-change-transform">
                    <Banner img={img} primary={primary} index={i} className="w-[54vw] max-w-[320px] sm:w-[280px] lg:w-[320px]" />
                  </div>
                </div>
              );
            }),
          )}
        </div>
      </div>
    </div>
  );
}

/** The same Drive photo listed in two Images rows shows once. */
function uniqueBySrc(images: SiteImage[]): SiteImage[] {
  const seen = new Set<string>();
  return images.filter((i) => (seen.has(i.src) ? false : (seen.add(i.src), true)));
}

function Banner({ img, primary, index, className = "" }: { img: SiteImage; primary: boolean; index: number; className?: string }) {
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
      className={`group/banner relative aspect-[4/5] shrink-0 overflow-hidden rounded-2xl border border-white/[0.08] bg-[#141418] transition-[border-color] duration-300 hover:border-[rgba(255,94,26,0.5)] ${className}`}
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

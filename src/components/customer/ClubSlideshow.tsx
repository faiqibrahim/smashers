"use client";

import { useSyncExternalStore } from "react";
import { Poster } from "./Poster";
import type { SiteImage } from "@/lib/images";

/** Moving styles to compare (client, 2026-12-26): add `?offers=<style>` to the address. */
export const OFFER_STYLES = ["flow", "ltr", "rows", "tilt", "wave"] as const;
type OfferStyle = (typeof OFFER_STYLES)[number];

/**
 * "Offers & updates" — offer / announcement banners from the sheet's Images
 * tab (group = slideshow, in `order`; optional `url` makes a banner clickable),
 * moving without stopping. The strip is doubled and slides -50% (`sm-marquee`),
 * so it loops seamlessly; `seconds` = how long each banner takes to pass
 * (Settings slideshowSeconds). Styles (preview with `?offers=`):
 * - flow (default): one row, right → left
 * - ltr: one row, left → right
 * - rows: two rows of smaller posters going opposite ways
 * - tilt: one row, slightly tilted like the orange marquee band
 * - wave: left → right, each ad softly rising and dipping (`sm-float`)
 * Hovering an ad gives it an orange edge; "reduce motion" = a still strip you
 * can scroll sideways. Banners are 4:5 posters that fill their frame; the same
 * photo listed twice shows once. Hidden when empty.
 */
export function ClubSlideshow({ images: listed, seconds }: { images: SiteImage[]; seconds: number }) {
  const style = useOfferStyle();
  const images = uniqueBySrc(listed);
  if (!images.length) return null;
  const per = Math.max(2, seconds);

  return (
    <section id="offers" className="relative z-[2] scroll-mt-24 pt-[64px] sm:pt-[90px]" data-style={style}>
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
        className={`relative overflow-hidden motion-reduce:overflow-x-auto ${style === "tilt" ? "py-12" : style === "wave" ? "py-5" : "py-1"}`}
      >
        {/* Soft fade at both screen edges. */}
        <div aria-hidden className="pointer-events-none absolute inset-y-0 left-0 z-[1] w-8 bg-[linear-gradient(90deg,#0a0a0c,transparent)] sm:w-20" />
        <div aria-hidden className="pointer-events-none absolute inset-y-0 right-0 z-[1] w-8 bg-[linear-gradient(270deg,#0a0a0c,transparent)] sm:w-20" />

        {style === "rows" ? (
          <div className="flex flex-col gap-3.5">
            <Strip images={images} per={per} size="small" primary />
            <Strip images={[...images].reverse()} per={per} size="small" reverse />
          </div>
        ) : style === "tilt" ? (
          <div className="-mx-[4%] w-[108%] -rotate-[3deg]">
            <Strip images={images} per={per} size="big" primary />
          </div>
        ) : (
          <Strip images={images} per={per} size="big" reverse={style === "ltr" || style === "wave"} wave={style === "wave"} primary />
        )}
      </div>
    </section>
  );
}

/** `?offers=` from the address (default "flow"). */
function useOfferStyle(): OfferStyle {
  const search = useSyncExternalStore(
    () => () => {},
    () => window.location.search,
    () => "",
  );
  const v = new URLSearchParams(search).get("offers") as OfferStyle | null;
  return v && OFFER_STYLES.includes(v) ? v : "flow";
}

/** One endless row: the banners repeated to fill any screen, doubled, sliding -50%. */
function Strip({
  images,
  per,
  size,
  reverse,
  wave,
  primary,
}: {
  images: SiteImage[];
  per: number;
  size: "big" | "small";
  reverse?: boolean;
  wave?: boolean;
  primary?: boolean; // the one strip that is read out / tabbable
}) {
  const count = images.length;
  const reps = Math.max(1, Math.ceil((size === "small" ? 7 : 5) / count));
  const half = Array.from({ length: reps }, () => images).flat();
  return (
    <div
      data-testid={primary ? "slideshow-track" : undefined}
      aria-hidden={primary ? undefined : true}
      className="flex w-max animate-[sm-marquee_linear_infinite] motion-reduce:animate-none"
      style={{ animationDuration: `${per * half.length}s`, animationDirection: reverse ? "reverse" : "normal" }}
    >
      {[0, 1].map((copy) =>
        half.map((img, i) => (
          <Banner
            key={`${copy}-${i}`}
            img={img}
            primary={!!primary && copy === 0 && i < count}
            index={i}
            size={size}
            wave={wave ? i / half.length : undefined}
          />
        )),
      )}
    </div>
  );
}

/** The same Drive photo listed in two Images rows shows once. */
function uniqueBySrc(images: SiteImage[]): SiteImage[] {
  const seen = new Set<string>();
  return images.filter((i) => (seen.has(i.src) ? false : (seen.add(i.src), true)));
}

function Banner({
  img,
  primary,
  index,
  size,
  wave,
}: {
  img: SiteImage;
  primary: boolean;
  index: number;
  size: "big" | "small";
  wave?: number; // 0–1: place along one wave (one wave per copy, so the loop is seamless)
}) {
  const small = size === "small";
  const picture = (
    <Poster
      src={img.src}
      alt={primary ? img.title || "Smashers offer" : ""}
      sizes={small ? "(min-width: 1024px) 230px, (min-width: 640px) 200px, 44vw" : "(min-width: 1024px) 320px, (min-width: 640px) 280px, 62vw"}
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
      style={wave != null ? { animationDelay: `${-wave * 6}s` } : undefined}
      className={`group/banner relative aspect-[4/5] shrink-0 overflow-hidden rounded-2xl border border-white/[0.08] bg-[#141418] transition-[border-color] duration-300 hover:border-[rgba(255,94,26,0.5)] ${
        small ? "mr-3.5 w-[44vw] max-w-[230px] sm:w-[200px] lg:w-[230px]" : "mr-[18px] w-[62vw] max-w-[320px] sm:w-[280px] lg:w-[320px]"
      } ${wave != null ? "animate-[sm-float_6s_ease-in-out_infinite] motion-reduce:animate-none" : ""}`}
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

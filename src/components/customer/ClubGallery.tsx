"use client";

import Image from "next/image";
import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Poster } from "./Poster";
import type { SiteImage } from "@/lib/images";
import { SectionTitle } from "./SectionTitle";
import { Skeleton } from "./Skeleton";
import { SwipeRow } from "./SwipeRow";

/** Photos before "View all": one big + four (a full block on every screen). */
const INITIAL = 5;

/**
 * "Smash moments" — the club's own photos (Images tab, group = club, in
 * `order`; `title` = caption). A tidy photo wall (client, 2026-12-26): the
 * first photo big, the next four beside it (phones: big on top, a 2 × 2 grid
 * below), all filling their frames; fewer than five = an even row. The same
 * Drive file listed twice shows once. "View all" adds the rest; tapping a
 * photo opens it whole, full screen (‹ › / arrow keys / swipe, Esc / ✕ /
 * backdrop to close). Hidden when there are no club photos.
 */
export function ClubGallery({ images: listed, loading = false }: { images: SiteImage[]; loading?: boolean }) {
  const images = uniqueBySrc(listed);
  const count = images.length;
  const [showAll, setShowAll] = useState(false);
  const [open, setOpen] = useState<number | null>(null);
  const tiles = useRef<(HTMLButtonElement | null)[]>([]);

  const close = useCallback(() => {
    setOpen((i) => {
      if (i != null) requestAnimationFrame(() => tiles.current[i]?.focus());
      return null;
    });
  }, [setOpen]);

  if (loading) {
    return (
      <section id="moments" className="relative z-[2] mx-auto max-w-[1280px] scroll-mt-24 px-5 py-[36px] sm:px-10 sm:py-[52px]">
        <Skeleton className="mb-8 h-[70px] w-[260px] sm:mb-[42px]" />
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <Skeleton className="col-span-2 aspect-[4/3] rounded-2xl lg:row-span-2" />
          {[0, 1, 2, 3].map((i) => <Skeleton key={i} className="aspect-[4/3] rounded-2xl" />)}
        </div>
      </section>
    );
  }
  if (!count) return null;
  const shown = showAll ? images : images.slice(0, INITIAL);
  const wall = count >= INITIAL; // big + four; fewer photos = an even row
  const cols = wall
    ? "grid-cols-2 lg:grid-cols-4"
    : count === 1
      ? "grid-cols-1 max-w-[760px]"
      : count === 2
        ? "grid-cols-2 max-w-[1000px]"
        : count === 3
          ? "grid-cols-2 sm:grid-cols-3"
          : "grid-cols-2 lg:grid-cols-4";

  return (
    <section id="moments" className="relative z-[2] mx-auto max-w-[1280px] scroll-mt-24 px-5 sm:px-10 py-[36px] sm:py-[52px]">
      <div className="mb-6 flex flex-col gap-3 sm:mb-[42px] sm:flex-row sm:items-end sm:justify-between sm:gap-5">
        <SectionTitle label="Gallery" sub="Life at Smashers Table Tennis Club.">
          Smash <em>moments</em>
        </SectionTitle>
        <div className="font-mono text-xs uppercase tracking-[0.16em] text-[#9d9da6] max-sm:hidden">
          {count} {count === 1 ? "photo" : "photos"} · tap to view
        </div>
      </div>

      <PhoneStrip images={images} onOpen={setOpen} />

      <div
        data-testid="gallery"
        className={`grid gap-2 max-sm:hidden sm:gap-3 ${cols}`}
      >
        {shown.map((img, i) => {
          const big = wall && i === 0;
          return (
            <button
              key={img.id}
              type="button"
              ref={(el) => {
                tiles.current[i] = el;
              }}
              data-testid={`gallery-tile-${i}`}
              onClick={() => setOpen(i)}
              className={`group relative overflow-hidden rounded-2xl border border-white/[0.08] bg-[#141418] outline-none focus-visible:border-[var(--orange)] focus-visible:ring-2 focus-visible:ring-[var(--orange)] ${
                big ? "col-span-2 lg:row-span-2" : ""
              }`}
            >
              {/* The button's name comes from its text (screen readers): "Open photo 1 of 5" + the caption. */}
              <span className="sr-only">{`Open photo ${i + 1} of ${count}${img.title ? ":" : ""}`}</span>
              <Poster
                src={img.src}
                alt=""
                sizes={big ? "(min-width: 1024px) 50vw, 100vw" : "(min-width: 1024px) 25vw, 50vw"}
                className={big ? "!aspect-[4/3] lg:!aspect-auto lg:h-full" : "!aspect-[4/3]"}
                imgClassName="transition-transform duration-500 group-hover:scale-[1.04]"
                fit="fill"
              />
              <span aria-hidden className="pointer-events-none absolute inset-0 rounded-2xl bg-[linear-gradient(180deg,transparent_55%,rgba(10,10,12,0.55))] opacity-0 transition-opacity duration-200 group-hover:opacity-100" />
              {img.title && (
                <span className="absolute inset-x-0 bottom-0 px-3.5 pb-3 text-left text-[13px] font-semibold text-white opacity-0 transition-opacity duration-200 group-hover:opacity-100 group-focus-visible:opacity-100 max-sm:hidden">
                  {img.title}
                </span>
              )}
              {big && (
                <span className="absolute bottom-3 right-3 rounded-full bg-[rgba(10,10,12,0.7)] px-3 py-1.5 font-mono text-[10.5px] uppercase tracking-[0.14em] text-white backdrop-blur-[6px]">
                  {count} photos ⤢
                </span>
              )}
            </button>
          );
        })}
      </div>

      {count > INITIAL && (
        <div className="mt-6 flex justify-center max-sm:hidden">
          <button
            type="button"
            data-testid="gallery-more"
            onClick={() => setShowAll((v) => !v)}
            className="rounded-xl border border-white/[0.16] bg-white/[0.04] px-6 py-3 text-sm font-semibold text-[var(--text)] transition-colors hover:border-white/30 hover:bg-white/[0.08]"
          >
            {showAll ? "Show fewer" : `View all ${count} photos`}
          </button>
        </div>
      )}

      {/* Portalled to <body> so it sits above the sticky site header (sections are their own stacking contexts). */}
      {open != null &&
        createPortal(<Lightbox images={images} index={open} onIndex={setOpen} onClose={close} />, document.body)}
    </section>
  );
}

/** The same Drive photo listed in two Images rows shows once. */
function uniqueBySrc(images: SiteImage[]): SiteImage[] {
  const seen = new Set<string>();
  return images.filter((i) => (seen.has(i.src) ? false : (seen.add(i.src), true)));
}

function Lightbox({
  images,
  index,
  onIndex,
  onClose,
}: {
  images: SiteImage[];
  index: number;
  onIndex: (i: number) => void;
  onClose: () => void;
}) {
  const count = images.length;
  const img = images[index];
  const closeBtn = useRef<HTMLButtonElement>(null);
  const touchX = useRef<number | null>(null);
  const go = useCallback((i: number) => onIndex((i + count) % count), [count, onIndex]);

  useEffect(() => {
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    closeBtn.current?.focus();
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
      else if (e.key === "ArrowLeft") go(index - 1);
      else if (e.key === "ArrowRight") go(index + 1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [index, go, onClose]);

  const multi = count > 1;
  // Neighbours are loaded hidden so the next tap is instant.
  const neighbours = multi ? [...new Set([(index + 1) % count, (index - 1 + count) % count])].filter((i) => i !== index) : [];

  return (
    <div
      data-testid="lightbox"
      role="dialog"
      aria-modal="true"
      aria-label={`Photo ${index + 1} of ${count}`}
      className="fixed inset-0 z-[100] flex animate-[sm-fade-in_0.2s_ease-out] flex-col bg-[rgba(6,6,8,0.96)] backdrop-blur-[4px] motion-reduce:animate-none"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      onTouchStart={(e) => {
        touchX.current = e.touches[0].clientX;
      }}
      onTouchEnd={(e) => {
        const start = touchX.current;
        touchX.current = null;
        if (start == null || !multi) return;
        const dx = e.changedTouches[0].clientX - start;
        if (Math.abs(dx) > 40) go(index + (dx < 0 ? 1 : -1));
      }}
    >
      <div className="flex items-center justify-between px-4 py-3 sm:px-6 sm:py-4">
        <div className="font-mono text-xs tracking-[0.16em] text-[#9d9da6]">
          <span className="text-white">{String(index + 1).padStart(2, "0")}</span> / {String(count).padStart(2, "0")}
        </div>
        <button
          ref={closeBtn}
          type="button"
          data-testid="lightbox-close"
          aria-label="Close"
          onClick={onClose}
          className="flex h-10 w-10 items-center justify-center rounded-full border border-white/20 bg-white/[0.06] text-white transition-colors hover:border-[var(--orange)] hover:bg-[var(--orange)] hover:text-[#0a0a0c]"
        >
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden>
            <path d="M6 6l12 12M18 6L6 18" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" />
          </svg>
        </button>
      </div>

      <div
        className="relative min-h-0 flex-1"
        onClick={(e) => {
          if (e.target === e.currentTarget) onClose();
        }}
      >
        <Image
          key={img.id}
          data-testid="lightbox-img"
          src={img.src}
          alt={img.title || "Smashers Table Tennis Club"}
          fill
          sizes="100vw"
          className="object-contain px-2 sm:px-20"
        />
        {neighbours.map((i) => (
          <Image key={images[i].id} src={images[i].src} alt="" fill sizes="100vw" className="pointer-events-none opacity-0" aria-hidden />
        ))}
        {multi && (
          <>
            <NavButton dir="prev" onClick={() => go(index - 1)} />
            <NavButton dir="next" onClick={() => go(index + 1)} />
          </>
        )}
      </div>

      <div className="min-h-[56px] px-5 py-4 text-center text-[15px] font-semibold text-[#e8e8ec]">{img.title}</div>
    </div>
  );
}

function NavButton({ dir, onClick }: { dir: "prev" | "next"; onClick: () => void }) {
  const prev = dir === "prev";
  return (
    <button
      type="button"
      data-testid={`lightbox-${dir}`}
      aria-label={prev ? "Previous photo" : "Next photo"}
      onClick={onClick}
      className={`absolute top-1/2 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full border border-white/25 bg-[rgba(0,0,0,0.6)] text-white backdrop-blur-[6px] transition-[background-color,border-color] duration-150 hover:border-[var(--orange)] hover:bg-[var(--orange)] hover:text-[#0a0a0c] ${
        prev ? "left-2 sm:left-5" : "right-2 sm:right-5"
      }`}
    >
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden>
        <path
          d={prev ? "M15 5l-7 7 7 7" : "M9 5l7 7-7 7"}
          stroke="currentColor"
          strokeWidth="2.4"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    </button>
  );
}

/**
 * Phones (client, 2026-12-28): every photo in one swipeable row (a peek of the
 * next), dots underneath, tap = full screen. Bigger screens keep the photo wall.
 */
function PhoneStrip({ images, onOpen }: { images: SiteImage[]; onOpen: (i: number) => void }) {
  const [at, setAt] = useState(0);
  const onScroll = (e: React.UIEvent<HTMLDivElement>) => {
    const el = e.currentTarget;
    const first = el?.firstElementChild as HTMLElement | null;
    if (!el || !first) return;
    setAt(Math.min(images.length - 1, Math.round(el.scrollLeft / (first.offsetWidth + 10))));
  };
  return (
    <div className="sm:hidden" data-testid="gallery-strip">
      <SwipeRow
        onScroll={onScroll}
        className="-mx-5 flex snap-x snap-mandatory gap-2.5 overflow-x-auto px-5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      >
        {images.map((img, i) => (
          <button
            key={img.id}
            type="button"
            onClick={() => onOpen(i)}
            className={`relative shrink-0 snap-start scroll-ml-5 overflow-hidden rounded-2xl border border-white/[0.08] bg-[#141418] ${images.length > 1 ? "w-[86%]" : "w-full"}`}
          >
            <span className="sr-only">{`Open photo ${i + 1} of ${images.length}${img.title ? `: ${img.title}` : ""}`}</span>
            <Poster src={img.src} alt="" sizes="86vw" className="!aspect-[4/3]" fit="fill" />
            <span aria-hidden className="absolute bottom-2.5 right-2.5 rounded-full bg-[rgba(10,10,12,0.7)] px-2.5 py-1 font-mono text-[10px] tracking-[0.1em] text-white backdrop-blur-[6px]">
              {i + 1} / {images.length}
            </span>
          </button>
        ))}
      </SwipeRow>
      {images.length > 1 && (
        <div className="mt-3.5 flex justify-center gap-1.5" aria-hidden>
          {images.map((img, i) => (
            <span key={img.id} className={`h-1.5 rounded-full transition-all duration-300 ${i === at ? "w-5 bg-[var(--orange)]" : "w-1.5 bg-white/25"}`} />
          ))}
        </div>
      )}
    </div>
  );
}

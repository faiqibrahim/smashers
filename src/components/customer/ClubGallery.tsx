"use client";

import Image from "next/image";
import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type { SiteImage } from "@/lib/images";

/** Photos on the wall before "View all". */
const INITIAL = 5;

/**
 * "Smash moments" — the club's own photos (Images tab, group = club, in
 * `order`; `title` = caption). A photo wall: the first photo big, then four
 * small ones; "View all" shows the rest. Tapping a photo opens it full screen
 * (‹ › / arrow keys / swipe to move, Esc / ✕ / backdrop to close). Hidden when
 * there are no club photos.
 */
export function ClubGallery({ images }: { images: SiteImage[] }) {
  const count = images.length;
  const [showAll, setShowAll] = useState(false);
  const [open, setOpen] = useState<number | null>(null);
  const tiles = useRef<(HTMLButtonElement | null)[]>([]);

  const close = useCallback(() => {
    setOpen((i) => {
      if (i != null) requestAnimationFrame(() => tiles.current[i]?.focus());
      return null;
    });
  }, []);

  if (!count) return null;
  const shown = showAll ? images : images.slice(0, INITIAL);
  // 5+ photos: one big + four small; fewer: an even row.
  const feature = shown.length >= INITIAL;
  const evenCols = count === 1 ? "sm:grid-cols-1" : count === 2 ? "sm:grid-cols-2" : "sm:grid-cols-3";
  const n = shown.length;

  return (
    <section id="moments" className="relative z-[2] mx-auto max-w-[1280px] scroll-mt-24 px-5 pt-[100px] sm:px-10">
      <div className="mb-[42px] flex flex-wrap items-end justify-between gap-5">
        <div>
          <div className="mb-3.5 font-mono text-xs uppercase tracking-[0.2em] text-[var(--orange)]">
            06 / Gallery
          </div>
          <h2 className="font-display text-[clamp(34px,5vw,64px)] uppercase leading-[0.96] tracking-[-0.01em]">
            Smash moments.
          </h2>
        </div>
        <div className="font-mono text-xs uppercase tracking-[0.16em] text-[#9d9da6]">
          {count} {count === 1 ? "photo" : "photos"}
        </div>
      </div>

      <div
        data-testid="gallery"
        className={`grid grid-cols-2 gap-2.5 sm:gap-3.5 ${feature ? "sm:grid-cols-4" : evenCols}`}
      >
        {shown.map((img, i) => {
          const big = feature && i === 0;
          return (
            <button
              key={img.id}
              type="button"
              ref={(el) => {
                tiles.current[i] = el;
              }}
              data-testid={`gallery-tile-${i}`}
              onClick={() => setOpen(i)}
              aria-label={`Open photo ${i + 1} of ${count}${img.title ? `: ${img.title}` : ""}`}
              className={`group relative overflow-hidden rounded-2xl border border-white/[0.08] bg-[#141418] outline-none focus-visible:border-[var(--orange)] focus-visible:ring-2 focus-visible:ring-[var(--orange)] ${
                feature
                  ? featureTile(i, n)
                  : count === 1
                    ? "col-span-2 aspect-[16/9] sm:col-span-1"
                    : "aspect-[4/3]"
              } ${!feature && count === 3 && i === 0 ? "col-span-2 sm:col-span-1" : ""}`}
            >
              <Image
                src={img.src}
                alt={img.title || "Smashers Table Tennis Club"}
                fill
                sizes={big ? "(min-width: 640px) 50vw, 100vw" : "(min-width: 640px) 25vw, 50vw"}
                className="object-cover transition-transform duration-500 group-hover:scale-[1.04]"
              />
              {img.title && (
                <span className="absolute inset-x-0 bottom-0 bg-[linear-gradient(180deg,transparent,rgba(10,10,12,0.85))] px-3.5 pb-3 pt-10 text-left text-[13px] font-semibold text-white opacity-0 transition-opacity duration-200 group-hover:opacity-100 group-focus-visible:opacity-100 max-sm:hidden">
                  {img.title}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {count > INITIAL && (
        <div className="mt-6 flex justify-center">
          <button
            type="button"
            data-testid="gallery-more"
            onClick={() => setShowAll((v) => !v)}
            className="rounded-[10px] border border-white/[0.16] bg-white/[0.04] px-6 py-3 text-sm font-semibold text-[var(--text)] transition-colors hover:border-white/30 hover:bg-white/[0.08]"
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

/**
 * Tile shape on the photo wall (n ≥ 5 shown): photo 0 big (2×2 on computers,
 * full width on phones), the rest squares in rows of 4 (computers) / 2 (phones).
 * A short last row is stretched to the full width so it never leaves empty cells.
 */
function featureTile(i: number, n: number): string {
  if (i === 0) return "col-span-2 aspect-[4/3] sm:row-span-2 sm:aspect-auto";
  const cls = ["aspect-square"];
  // Phones: an odd photo at the end takes the whole row.
  if ((n - 1) % 2 === 1 && i === n - 1) cls.push("max-sm:col-span-2 max-sm:aspect-[2/1]");
  // Computers: photos after the first block of 5 go in rows of 4.
  const left = (n - 5) % 4;
  const lastStart = n - left;
  if (i >= 5 && left > 0 && i >= lastStart) {
    if (left === 1) cls.push("sm:col-span-4 sm:aspect-[4/1]");
    else if (left === 2) cls.push("sm:col-span-2 sm:aspect-[2/1]");
    else if (i === lastStart) cls.push("sm:col-span-2 sm:aspect-[2/1]");
  }
  return cls.join(" ");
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
      className="fixed inset-0 z-[100] flex flex-col bg-[rgba(6,6,8,0.96)] backdrop-blur-[4px]"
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

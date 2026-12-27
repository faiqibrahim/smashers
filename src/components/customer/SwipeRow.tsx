"use client";

import { useEffect, useRef, type ReactNode, type UIEvent } from "react";

/**
 * A sideways-swipe row (phones). The first time it scrolls into view it nudges
 * a little to the side and back (client, 2026-12-28), so people see they can
 * swipe — only on touch screens, only when there is more to swipe to, and not
 * with "reduce motion". Bigger screens: `className` usually turns it into a grid.
 */
export function SwipeRow({
  className,
  children,
  testId,
  onScroll,
}: {
  className?: string;
  children: ReactNode;
  testId?: string;
  onScroll?: (e: UIEvent<HTMLDivElement>) => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (!window.matchMedia("(pointer: coarse)").matches || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let timer = 0;
    const io = new IntersectionObserver(
      ([e]) => {
        if (!e.isIntersecting) return;
        io.disconnect();
        if (el.scrollWidth <= el.clientWidth + 8 || el.scrollLeft > 0) return;
        timer = window.setTimeout(() => {
          el.scrollTo({ left: 56, behavior: "smooth" });
          timer = window.setTimeout(() => el.scrollTo({ left: 0, behavior: "smooth" }), 520);
        }, 350);
      },
      { threshold: 0.6 },
    );
    io.observe(el);
    return () => {
      io.disconnect();
      window.clearTimeout(timer);
    };
  }, []);
  return (
    <div ref={ref} className={className} data-testid={testId} onScroll={onScroll}>
      {children}
    </div>
  );
}

"use client";

import { useEffect, useState } from "react";
import { glideTo } from "@/lib/smoothScroll";

/**
 * Phones (client, 2026-12-28): a small "↑" at the bottom left once the page is
 * scrolled well down; glides back to the top. Hidden while the booking section
 * is on screen (its Book bar sits at the bottom there).
 */
export function BackToTop() {
  const [far, setFar] = useState(false);
  const [inBooking, setInBooking] = useState(false);
  useEffect(() => {
    const onScroll = () => setFar(window.scrollY > window.innerHeight * 1.6);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    const booking = document.getElementById("booking");
    const io = booking ? new IntersectionObserver(([e]) => setInBooking(e.isIntersecting)) : null;
    if (booking && io) io.observe(booking);
    return () => {
      window.removeEventListener("scroll", onScroll);
      io?.disconnect();
    };
  }, []);
  const show = far && !inBooking;
  return (
    <button
      type="button"
      aria-label="Back to top"
      data-testid="back-to-top"
      tabIndex={show ? 0 : -1}
      onClick={() => {
        const top = document.getElementById("top");
        if (top) glideTo(top);
        else window.scrollTo({ top: 0 });
      }}
      className={`fixed bottom-[calc(var(--tabbar-h)+14px)] left-4 z-[40] flex h-11 w-11 items-center justify-center rounded-full border border-white/15 bg-[rgba(20,20,24,0.85)] text-[18px] text-white shadow-[0_8px_24px_rgba(0,0,0,0.45)] backdrop-blur-[8px] transition-[opacity,transform] duration-300 sm:hidden ${
        show ? "opacity-100" : "pointer-events-none translate-y-3 opacity-0"
      }`}
    >
      ↑
    </button>
  );
}

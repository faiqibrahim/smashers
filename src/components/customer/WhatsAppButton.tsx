"use client";

import { useEffect, useState } from "react";
import { SocialIcon } from "./SocialIcon";

/**
 * Round WhatsApp button in the bottom-right corner on every page (client,
 * 2026-12-26): most customers message rather than call. Uses Settings `wa`
 * (hidden when blank). On phones it steps aside while the booking section is
 * on screen, so it never covers the booking bar there.
 */
export function WhatsAppButton({ href }: { href: string }) {
  const [hide, setHide] = useState(false);

  useEffect(() => {
    const booking = document.getElementById("booking");
    if (!booking || typeof IntersectionObserver === "undefined") return;
    const phone = window.matchMedia("(max-width: 899px)");
    let inView = false;
    const update = () => setHide(inView && phone.matches);
    const io = new IntersectionObserver(([e]) => {
      inView = e.isIntersecting;
      update();
    });
    io.observe(booking);
    phone.addEventListener("change", update);
    return () => {
      io.disconnect();
      phone.removeEventListener("change", update);
    };
  }, []);

  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      aria-label="Chat with us on WhatsApp"
      data-testid="whatsapp-fab"
      className={`group fixed bottom-[calc(var(--tabbar-h)+14px)] right-4 z-[40] flex h-14 w-14 items-center justify-center rounded-full bg-[#25D366] text-white shadow-[0_10px_30px_rgba(0,0,0,.45)] transition-[transform,opacity] duration-300 hover:scale-105 sm:bottom-7 sm:right-7 ${
        hide ? "pointer-events-none translate-y-4 opacity-0" : ""
      }`}
    >
      <SocialIcon name="wa" size={28} />
      <span className="pointer-events-none absolute right-[64px] hidden whitespace-nowrap rounded-[9px] bg-[#141418] px-3 py-2 text-[13px] font-semibold text-white opacity-0 shadow-lg transition-opacity group-hover:opacity-100 sm:block">
        Chat with us
      </span>
    </a>
  );
}

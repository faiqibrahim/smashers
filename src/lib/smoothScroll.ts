/**
 * Glide the page to a section (client, 2026-12-28): an ease-in-out move of
 * ~0.6–0.9 s (longer for longer distances) instead of a jump. Stops under the
 * fixed header via the target's `scroll-margin-top`; "reduce motion" jumps.
 */
export function glideTo(target: HTMLElement): void {
  const margin = parseFloat(getComputedStyle(target).scrollMarginTop) || 0;
  const to = Math.max(0, target.getBoundingClientRect().top + window.scrollY - margin);
  const from = window.scrollY;
  const dist = to - from;
  if (Math.abs(dist) < 2) return;
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
    window.scrollTo({ top: to, behavior: "instant" as ScrollBehavior });
    return;
  }
  const duration = Math.min(900, Math.max(550, Math.abs(dist) * 0.25));
  const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
  const start = performance.now();
  // The page's CSS smooth scrolling would fight each step: switch it off while gliding.
  const html = document.documentElement;
  const prev = html.style.scrollBehavior;
  html.style.scrollBehavior = "auto";
  let cancelled = false;
  const cancel = () => (cancelled = true);
  window.addEventListener("wheel", cancel, { passive: true, once: true });
  window.addEventListener("touchstart", cancel, { passive: true, once: true });
  const step = (now: number) => {
    const t = Math.min(1, (now - start) / duration);
    if (!cancelled) window.scrollTo(0, from + dist * ease(t));
    if (t < 1 && !cancelled) requestAnimationFrame(step);
    else {
      html.style.scrollBehavior = prev;
      window.removeEventListener("wheel", cancel);
      window.removeEventListener("touchstart", cancel);
    }
  };
  requestAnimationFrame(step);
}

/** The section id a link points at on this page ("#rates", "/#rates" on "/"), else null. */
export function samePageHash(href: string, pathname: string): string | null {
  if (href.startsWith("#")) return href.slice(1) || null;
  if (href.startsWith("/#") && pathname === "/") return href.slice(2) || null;
  return null;
}

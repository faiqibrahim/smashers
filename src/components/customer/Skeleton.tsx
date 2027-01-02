/**
 * Grey loading placeholder (client, 2026-12-28): shown where sheet data is
 * still on its way (~1 s), so the page doesn't jump or show wrong values.
 * Size it with `className`; "reduce motion" = no pulse.
 */
export function Skeleton({ className = "" }: { className?: string }) {
  return <div aria-hidden className={`animate-pulse rounded-xl bg-white/[0.06] motion-reduce:animate-none ${className}`} />;
}

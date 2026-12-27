import Link from "next/link";
import Image from "next/image";

export const metadata = { title: "Page not found — Smashers Table Tennis Club" };

/**
 * Any wrong link (client, 2026-12-28): a dark Smashers page with the ball and a
 * way back home, instead of the plain default error page.
 */
export default function NotFound() {
  return (
    <main className="theme-customer relative flex min-h-[100dvh] flex-col items-center justify-center overflow-hidden bg-[#0a0a0c] px-6 py-16 text-center text-[#f4f4f2]">
      <div
        aria-hidden
        className="pointer-events-none absolute left-1/2 top-[38%] h-[520px] w-[520px] -translate-x-1/2 -translate-y-1/2 rounded-full bg-[radial-gradient(closest-side,rgba(255,94,26,0.22),transparent)]"
      />
      <Link href="/" aria-label="Smashers — home" className="relative mb-10">
        <Image src="/assets/smashers-logo.webp" alt="Smashers" width={180} height={180} className="h-auto w-[150px]" priority />
      </Link>
      <div className="relative flex items-center justify-center gap-3 font-display text-[clamp(96px,22vw,190px)] leading-none text-white">
        <span>4</span>
        <span
          aria-hidden
          className="inline-block h-[0.66em] w-[0.66em] animate-[sm-bounce_3.4s_ease-in-out_infinite] rounded-full shadow-[0_0_70px_rgba(255,94,26,.6),inset_-8px_-10px_26px_rgba(120,30,0,.5)] motion-reduce:animate-none"
          style={{ background: "radial-gradient(circle at 34% 30%,#ffd9a8,#ff7a33 38%,#ff5e1a 64%,#c9410d 100%)" }}
        />
        <span>4</span>
      </div>
      <h1 className="relative mt-6 font-display text-[clamp(26px,4vw,40px)] uppercase leading-tight">
        Out of the <span className="text-[var(--orange-2)]">table</span>
      </h1>
      <p className="relative mt-3 max-w-[420px] text-[15px] leading-[1.6] text-[#b2b2bb]">
        This page doesn&apos;t exist or has moved. Let&apos;s get you back in the game.
      </p>
      <div className="relative mt-9 flex flex-wrap items-center justify-center gap-4">
        <Link
          href="/"
          className="rounded-xl bg-[var(--orange)] px-7 py-3.5 text-[16px] font-bold text-[#0a0a0c] no-underline shadow-[0_8px_26px_rgba(255,94,26,.35)] transition-transform duration-150 hover:-translate-y-0.5"
        >
          Back to home →
        </Link>
        <Link href="/#booking" className="rounded-xl border border-white/15 px-6 py-3.5 text-[15px] font-semibold text-[#f4f4f2] no-underline transition-colors hover:border-white/30">
          Book a table
        </Link>
      </div>
    </main>
  );
}

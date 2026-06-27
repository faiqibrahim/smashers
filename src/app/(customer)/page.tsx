import Image from "next/image";
import Link from "next/link";

/**
 * Customer site — placeholder shell. The real sections (Hero, Marquee, Rates,
 * Booking grid, Events, Footer, modals) land in Phase 4 of docs/10-port-plan.md.
 */
export default function CustomerHome() {
  return (
    <main className="mx-auto flex min-h-screen max-w-3xl flex-col items-start justify-center gap-6 px-6">
      <Image
        src="/assets/smashers-logo.webp"
        alt="Smashers"
        width={140}
        height={40}
        priority
      />
      <p className="font-mono text-xs uppercase tracking-[0.22em] text-[var(--orange-2)]">
        Wapda Town · Lahore
      </p>
      <h1 className="font-[family-name:var(--font-display)] text-5xl uppercase leading-[0.95] sm:text-7xl">
        Smashers Arena
      </h1>
      <p className="max-w-prose text-[var(--text-muted)]">
        Frontend scaffold is live. The customer booking experience is being ported
        from the design into React components — see the port plan in{" "}
        <code className="text-[var(--acid)]">docs/10-port-plan.md</code>.
      </p>
      <Link
        href="/staff"
        className="rounded-[var(--radius-control)] bg-[var(--orange)] px-5 py-3 text-sm font-semibold text-black transition hover:-translate-y-0.5"
      >
        Staff portal →
      </Link>
    </main>
  );
}

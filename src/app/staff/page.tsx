import Link from "next/link";

/**
 * Staff portal — placeholder shell. The passcode gate and the seven sections
 * (Dashboard, Bookings, Events, Customers, Rates, Tables, Settings) land in
 * Phase 5 of docs/10-port-plan.md.
 */
export default function StaffHome() {
  return (
    <main className="mx-auto flex min-h-screen max-w-3xl flex-col items-start justify-center gap-6 px-6">
      <p className="font-mono text-xs uppercase tracking-[0.22em] text-[var(--text-muted)]">
        Staff Portal
      </p>
      <h1 className="font-[family-name:var(--font-display)] text-5xl uppercase leading-[0.95]">
        Control Room
      </h1>
      <p className="max-w-prose text-[var(--text-muted)]">
        Frontend scaffold is live. Dashboard, bookings, events, customers, rates,
        tables, and settings are being ported — see{" "}
        <code className="text-[var(--orange)]">docs/10-port-plan.md</code>.
      </p>
      <Link
        href="/"
        className="rounded-[var(--radius-control)] border border-[var(--hairline)] px-5 py-3 text-sm font-semibold transition hover:-translate-y-0.5"
      >
        ← Customer site
      </Link>
    </main>
  );
}

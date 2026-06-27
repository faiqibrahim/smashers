import type { ReactNode } from "react";

/**
 * Customer route group — dark theme. Applies `.theme-customer` so all semantic
 * surface/text tokens resolve to the dark palette (docs/08-design-system.md).
 * The site nav, footer, and noise overlay will live here (CustomerLayout, Phase 4).
 */
export default function CustomerLayout({ children }: { children: ReactNode }) {
  return (
    <div className="theme-customer min-h-screen bg-[var(--bg)] text-[var(--text)]">
      {children}
    </div>
  );
}

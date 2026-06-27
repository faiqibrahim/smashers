import type { ReactNode } from "react";

/**
 * Staff route group — light theme. Applies `.theme-staff` so semantic tokens
 * resolve to the light palette (docs/08-design-system.md). The passcode gate,
 * sidebar, and header will live here (StaffLayout, Phase 5).
 */
export default function StaffLayout({ children }: { children: ReactNode }) {
  return (
    <div className="theme-staff min-h-screen bg-[var(--bg)] text-[var(--text)]">
      {children}
    </div>
  );
}

import { CustomerSurface } from "@/components/customer";

/**
 * Customer site (dark theme). The single scrolling page — nav, hero, marquee,
 * rates, booking, events, CTA, footer, and modals — is composed by
 * `CustomerSurface` (docs/04-customer-app.md). Booking grid + modals land in the
 * later Phase 4 checkpoints.
 */
export default function CustomerHome() {
  return <CustomerSurface />;
}

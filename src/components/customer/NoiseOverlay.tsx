/**
 * Faint fractal-noise film over the whole customer page (design: the fixed
 * `feTurbulence` SVG at z-index 1). Purely decorative; ignores pointer events.
 */
const NOISE_SVG =
  "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='140' height='140'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.85' numOctaves='3'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23n)'/%3E%3C/svg%3E\")";

export function NoiseOverlay() {
  return (
    <div
      aria-hidden
      className="pointer-events-none fixed inset-0 z-[1] opacity-[0.05] mix-blend-overlay"
      style={{ backgroundImage: NOISE_SVG }}
    />
  );
}

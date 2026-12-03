import Image from "next/image";

/**
 * The Smashers wordmark. The source image is a square canvas with lots of empty
 * space around a wide (~2.7:1) wordmark, so it is cropped to that band
 * (`object-cover`) — at the same height it reads far larger than the raw square.
 * Always `loading="eager"`: every copy shares one src, and Next's LCP check
 * warns if any copy of the LCP image (the nav logo) is lazy.
 */
export function Logo({
  height,
  className = "",
  priority = false,
}: {
  /**
   * Rendered height in px (width follows the wordmark's ~2.7:1 shape). Omit to
   * size it with classes instead (e.g. responsive `h-[44px] w-[119px] sm:…`).
   */
  height?: number;
  className?: string;
  priority?: boolean;
}) {
  const width = height ? Math.round(height * 2.7) : undefined;
  return (
    <span
      className={`relative block shrink-0 overflow-hidden ${className}`}
      style={height ? { width, height } : undefined}
    >
      <Image
        src="/assets/smashers-logo.webp"
        alt="Smashers Table Tennis Club"
        fill
        preload={priority}
        loading="eager"
        sizes={`${width ?? 200}px`}
        className="object-cover"
        style={{ objectPosition: "50% 46%" }}
      />
    </span>
  );
}

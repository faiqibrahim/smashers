import Image from "next/image";
import { cn } from "@/lib/cn";

/**
 * A photo shown **whole** in a portrait 4:5 frame (Instagram portrait posts —
 * client, 2026-12-25): the picture is never cropped or stretched; if its shape
 * isn't 4:5, the space around it is filled with a blurred, darkened copy of the
 * same picture instead of empty bars. The parent sets the width; this sets the
 * height (`aspect-[4/5]`) unless `className` overrides it.
 */
export function Poster({
  src,
  alt,
  sizes,
  className,
  imgClassName,
  eager,
  testId,
}: {
  src: string;
  alt: string;
  /** `next/image` sizes for the sharp picture. */
  sizes: string;
  className?: string;
  /** Extra classes for the sharp picture (e.g. a hover zoom). */
  imgClassName?: string;
  eager?: boolean;
  testId?: string;
}) {
  return (
    <div className={cn("relative aspect-[4/5] w-full overflow-hidden bg-[#141418]", className)}>
      {/* Backdrop: the same picture, tiny, blurred — fills the frame around a non-4:5 photo. */}
      <Image
        src={src}
        alt=""
        aria-hidden
        fill
        sizes="64px"
        loading={eager ? "eager" : "lazy"}
        className="scale-110 object-cover opacity-60 blur-xl"
      />
      <Image
        src={src}
        alt={alt}
        fill
        sizes={sizes}
        loading={eager ? "eager" : "lazy"}
        className={cn("object-contain", imgClassName)}
        data-testid={testId}
      />
    </div>
  );
}

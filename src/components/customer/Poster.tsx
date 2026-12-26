"use client";

import Image from "next/image";
import { useState } from "react";
import { cn } from "@/lib/cn";

/**
 * A photo shown **whole** in a portrait 4:5 frame (Instagram portrait posts —
 * client, 2026-12-25): the picture is never cropped or stretched; if its shape
 * isn't 4:5, the space around it is filled with a blurred, darkened copy of the
 * same picture instead of empty bars. The parent sets the width; this sets the
 * height (`aspect-[4/5]`) unless `className` overrides it.
 *
 * `fit="fill"` (small thumbnails / gallery tiles, where a tap opens the whole
 * picture): the photo fills the frame edge to edge — a 4:5 poster is still
 * shown whole, a photo of another shape is trimmed at the edges.
 */
export function Poster({
  src,
  alt,
  sizes,
  className,
  imgClassName,
  eager,
  testId,
  fit = "whole",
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
  fit?: "whole" | "fill";
}) {
  // A photo that can't be loaded (removed from Drive, not shared, …) shows a
  // neat club tile instead of the browser's broken-image icon + alt text.
  const [failed, setFailed] = useState(false);
  if (failed) {
    return (
      <div
        className={cn("relative flex aspect-[4/5] w-full items-center justify-center overflow-hidden bg-[radial-gradient(120%_80%_at_80%_0%,rgba(255,94,26,.18),transparent_60%),#141418]", className)}
        data-testid={testId ? `${testId}-missing` : undefined}
      >
        <span className="font-display text-[22px] uppercase tracking-[0.04em] text-white/15">Smashers</span>
      </div>
    );
  }
  const onError = () => setFailed(true);
  if (fit === "fill") {
    return (
      <div className={cn("relative aspect-[4/5] w-full overflow-hidden bg-[#141418]", className)}>
        <Image
          src={src}
          alt={alt}
          fill
          sizes={sizes}
          loading={eager ? "eager" : "lazy"}
          className={cn("object-cover", imgClassName)}
          data-testid={testId}
          onError={onError}
        />
      </div>
    );
  }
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
        onError={onError}
      />
    </div>
  );
}

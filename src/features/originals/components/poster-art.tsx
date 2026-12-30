"use client";

import { useState } from "react";
import { cn } from "@/lib/utils";

export interface PosterArtProps {
  src: string | null;
  alt: string;
  /** Large words that stand in while there is no picture. */
  words: string;
  /** Load at once. For the picture at the top of a page. */
  eager?: boolean;
  /** Small picture beside the title: the words are only decoration. */
  small?: boolean;
  className?: string;
}

/** A 9:16 cover. Without a picture, or when it does not load, the words make the poster. */
export function PosterArt({ src, alt, words, eager = false, small = false, className }: PosterArtProps) {
  const [failed, setFailed] = useState(false);
  if (src && !failed) {
    return (
      <img
        src={src}
        alt={alt}
        width={540}
        height={960}
        loading={eager ? "eager" : "lazy"}
        fetchPriority={eager ? "high" : undefined}
        decoding="async"
        onError={() => setFailed(true)}
        className={cn("size-full bg-surface-muted object-cover", className)}
      />
    );
  }
  // The size of the words follows the width of the poster, so one design fits a list and a full screen.
  return (
    <div className={cn("@container flex size-full items-end bg-brand-subtle", className)}>
      <span
        aria-hidden={small || undefined}
        className="sticker-caption p-[7cqw] text-[length:19cqw] leading-[0.95] text-balance text-fg"
      >
        {words}
      </span>
    </div>
  );
}

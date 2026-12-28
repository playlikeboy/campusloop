import type * as React from "react";
import { cn } from "@/lib/utils";

/**
 * The app's one tab look: a sticker caption with a brand bar under the open tab.
 * Use it on a button or a link, and put `CaptionTabMark` inside the open one.
 * `Tabs` with `variant="line"` draws the same thing.
 */
export function captionTabClass(active: boolean, className?: string): string {
  return cn(
    "sticker-caption relative flex h-12 shrink-0 cursor-pointer items-center gap-1.5 rounded-sm text-xl whitespace-nowrap transition-ui outline-none select-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring",
    active ? "text-fg" : "text-fg-subtle hover:text-fg",
    className
  );
}

export function CaptionTabMark({ className }: { className?: string }) {
  return (
    <span
      className={cn("absolute inset-x-0 bottom-0.5 h-1 rounded-full bg-brand", className)}
      aria-hidden="true"
    />
  );
}

export function CaptionTabCount({ children }: { children: React.ReactNode }) {
  return (
    <span className="font-body text-sm font-medium tracking-normal tabular-nums text-fg-subtle">{children}</span>
  );
}

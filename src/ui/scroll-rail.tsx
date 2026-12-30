"use client";

import * as React from "react";

import { cn } from "@/lib/utils";

export interface ScrollRailProps extends React.HTMLAttributes<HTMLElement> {
  /** Render as a nav (tab rails) or a plain div (filter rows). */
  as?: "div" | "nav";
}

/**
 * Horizontal pill rail: page-gutter padding on both ends, no scrollbar, and a
 * soft fade on whichever edge still has hidden pills, so a clipped label always
 * reads as "scroll for more" instead of a cut word.
 */
export function ScrollRail({ as = "div", className, children, ...props }: ScrollRailProps) {
  const ref = React.useRef<HTMLElement | null>(null);
  const [edges, setEdges] = React.useState({ start: false, end: false });

  React.useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const update = () => {
      const max = el.scrollWidth - el.clientWidth;
      setEdges({ start: el.scrollLeft > 2, end: el.scrollLeft < max - 2 });
    };
    update();
    el.addEventListener("scroll", update, { passive: true });
    const ro = new ResizeObserver(update);
    ro.observe(el);
    for (const child of Array.from(el.children)) ro.observe(child);
    return () => {
      el.removeEventListener("scroll", update);
      ro.disconnect();
    };
  }, []);

  const mask =
    edges.start && edges.end
      ? "[mask-image:linear-gradient(to_right,transparent,black_1.5rem,black_calc(100%-2.5rem),transparent)]"
      : edges.end
        ? "[mask-image:linear-gradient(to_right,black_calc(100%-2.5rem),transparent)]"
        : edges.start
          ? "[mask-image:linear-gradient(to_right,transparent,black_1.5rem)]"
          : undefined;

  const Comp = as;
  return (
    <Comp
      ref={ref as React.Ref<HTMLDivElement>}
      data-slot="scroll-rail"
      className={cn(
        "no-scrollbar flex items-center gap-2 overflow-x-auto overscroll-x-contain px-4 scroll-px-4",
        mask,
        className
      )}
      {...props}
    >
      {children}
    </Comp>
  );
}

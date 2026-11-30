"use client";

import { cn } from "@/lib/utils";
import { useSeason } from "./season-provider";

/**
 * The season's emblem tucked onto the top-left corner of the logo mark (the
 * hat sits on the logo in winter). Absolutely positioned inside a `relative`
 * wrapper around BrandLogo, so it never moves the layout. Decorative only.
 */
export function SeasonLogoEmblem({ size = "sm" }: { size?: "sm" | "md" }) {
  const season = useSeason();
  if (!season) return null;
  const Emblem = season.emblem;
  return (
    <span
      aria-hidden="true"
      className={cn(
        "pointer-events-none absolute -rotate-12 text-brand-text",
        size === "sm" ? "-left-0.5 -top-1.5 size-4" : "-left-1 -top-2 size-5"
      )}
    >
      <Emblem className="size-full" />
    </span>
  );
}

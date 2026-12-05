"use client";

import { SegmentedControl } from "@/components/ui/segmented-control";
import { getCollegeShortName } from "@/lib/utils";

export type CollegeScope = "campus" | "all";

export interface CollegeScopeControlProps<T extends string = CollegeScope> {
  value: T;
  onChange: (value: T) => void;
  /** Values the two segments stand for, when a page stores scope another way (e.g. CAMPUS / GLOBAL). */
  values?: { campus: T; all: T };
  /** Full or short college name. Falls back to "My college" when missing. */
  collegeName?: string | null;
  size?: "sm" | "md";
  className?: string;
  "aria-label"?: string;
}

/** Short college label for the left segment: "BIT Mesra", or "My college" when unknown. */
export function collegeScopeLabel(collegeName?: string | null): string {
  if (!collegeName || collegeName === "Campus" || collegeName === "Viewer Mode") return "My college";
  return getCollegeShortName({ name: collegeName }) || collegeName.split(",")[0]?.trim() || "My college";
}

/**
 * The one college scope switch used by every feed: `My college` (or the short
 * college name) on the left, `All colleges` on the right, equal halves, long
 * names truncate with an ellipsis.
 */
export function CollegeScopeControl<T extends string = CollegeScope>({
  value,
  onChange,
  values,
  collegeName,
  size = "sm",
  className,
  "aria-label": ariaLabel = "Show posts from",
}: CollegeScopeControlProps<T>) {
  const campus = (values?.campus ?? "campus") as T;
  const all = (values?.all ?? "all") as T;
  return (
    <SegmentedControl
      size={size}
      fullWidth
      value={value}
      onChange={onChange}
      className={className}
      aria-label={ariaLabel}
      options={[
        { value: campus, label: collegeScopeLabel(collegeName) },
        { value: all, label: "All colleges" },
      ]}
    />
  );
}

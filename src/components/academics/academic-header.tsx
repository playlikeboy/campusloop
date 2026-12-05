"use client";

import { Globe, School, Upload } from "lucide-react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { haptics } from "@/lib/haptics";

interface AcademicHeaderProps {
  scope: "campus" | "global";
  onScopeChange: (scope: "campus" | "global") => void;
  campusName?: string;
  totalCount?: number;
}

export function AcademicHeader({ scope, onScopeChange, campusName, totalCount }: AcademicHeaderProps) {
  const shortCampus = campusName?.split(",")[0]?.trim();

  return (
    <header className="space-y-3 pb-3 sm:space-y-4 sm:pt-2">
      <div className="space-y-1">
        <div className="flex items-center justify-between gap-3">
          <h1 className="min-w-0 text-2xl text-fg sm:text-4xl">Study material</h1>

          <Button asChild size="header" className="shrink-0">
            <Link
              href="/academics/study-material/upload"
              onClick={() => {
                haptics.success();
              }}
            >
              <Upload />
              <span className="hidden sm:inline">Upload notes</span>
              <span className="sm:hidden">Upload</span>
            </Link>
          </Button>
        </div>
        <p className="hidden text-sm text-fg-muted sm:block">
          Notes and past papers (PYQs) for your branch and semester.
          {typeof totalCount === "number" && totalCount > 0 && (
            <span className="tabular-nums"> {totalCount.toLocaleString("en-IN")} files.</span>
          )}
        </p>
      </div>

      <SegmentedControl
        aria-label="Whose material to show"
        value={scope}
        onChange={(next) => {
          onScopeChange(next);
        }}
        className="w-full sm:w-auto"
        fullWidth
        options={[
          {
            value: "campus",
            icon: <School />,
            label: <span className="max-w-[7.5rem] truncate sm:max-w-[10rem]">{shortCampus || "My college"}</span>,
          },
          { value: "global", icon: <Globe />, label: "All colleges" },
        ]}
      />
    </header>
  );
}

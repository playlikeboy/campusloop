"use client";

import { Cake, Plus } from "lucide-react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { ageStatus } from "@/lib/age";

interface BirthdayPrivacyCardProps {
  dob?: string | null;
  isPrivate?: boolean;
  isSaving: boolean;
  onToggle: () => void;
}

/** Your own birthday and who can see it. */
export function BirthdayPrivacyCard({ dob, isPrivate, isSaving, onToggle }: BirthdayPrivacyCardProps) {
  const isMinor = ageStatus(dob) === "minor";
  let visibility = "Other students see the day and month, never the year.";
  if (!dob) visibility = "So classmates can wish you on the day.";
  else if (isMinor) visibility = "Hidden from everyone else until you turn 18.";
  else if (isPrivate) visibility = "Hidden. Only you can see it.";

  return (
    <section
      aria-label="Your birthday"
      className="flex flex-wrap items-center gap-3 board-sheet p-4"
    >
      <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-surface-muted text-fg">
        <Cake aria-hidden="true" className="size-5" />
      </span>
      <div className="min-w-0 flex-1">
        <p className="text-sm font-semibold text-fg">{dob ? `Your birthday: ${dob}` : "Add your birthday"}</p>
        <p className="text-sm text-fg-muted">{visibility}</p>
      </div>
      {/* The server leaves members under 18 out of the lists either way, so there is nothing to switch. */}
      {isMinor ? null : dob ? (
        <Button variant="outline" size="row" loading={isSaving} onClick={onToggle} className="shrink-0">
          {isPrivate ? "Show it" : "Hide it"}
        </Button>
      ) : (
        <Button asChild size="row" className="shrink-0">
          <Link href="/profile/edit" aria-label="Add your birthday">
            <Plus aria-hidden="true" className="max-sm:hidden" />
            Add<span className="hidden sm:inline"> birthday</span>
          </Link>
        </Button>
      )}
    </section>
  );
}

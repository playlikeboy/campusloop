"use client";

import { ArrowRight, School, X } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { pickCollege } from "@/app/(app)/(main)/settings/verify/actions";
import { CollegePicker, type PickedCollege } from "@/components/trust/college-picker";
import { Button } from "@/components/ui/button";
import {
  type CollegePromptSubject,
  collegeDisplayName,
  needsCollegePrompt,
  readCollegePromptDismissed,
  rememberCollegePromptDismissed,
} from "@/lib/college-prompt";
import { cn } from "@/lib/utils";

interface CollegePromptCardProps {
  profile: CollegePromptSubject | null | undefined;
  /** Called after the college is saved, so the feed can switch to the campus view. */
  onJoined: () => void | Promise<void>;
  className?: string;
}

/**
 * Home feed card for members without a real college. Picking one moves them
 * onto that campus as an unverified member; it is not verification.
 * "Not in college yet" hides it for 14 days.
 */
export function CollegePromptCard({ profile, onJoined, className }: CollegePromptCardProps) {
  const router = useRouter();
  // Hidden until storage is read, so it never flashes for someone who dismissed it.
  const [dismissed, setDismissed] = useState(true);
  const [college, setCollege] = useState<PickedCollege | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [joined, setJoined] = useState<string | null>(null);

  const needed = needsCollegePrompt(profile);

  useEffect(() => {
    setDismissed(readCollegePromptDismissed());
  }, []);

  async function save() {
    if (!college || saving) return;
    setSaving(true);
    setError(null);
    const res = await pickCollege(college.id).catch(() => ({ ok: false as const, error: "Couldn't save. Try again." }));
    if (!res.ok) {
      setSaving(false);
      setError(res.error);
      return;
    }
    setJoined(collegeDisplayName(res.collegeName));
    setSaving(false);
    await onJoined();
    router.refresh();
  }

  function notInCollege() {
    rememberCollegePromptDismissed();
    setDismissed(true);
  }

  if (joined) {
    return (
      <section
        aria-live="polite"
        className={cn("flex items-start gap-3 border-b border-border bg-brand-subtle px-4 py-3", className)}
      >
        <School className="mt-0.5 size-5 shrink-0 text-brand-text" aria-hidden="true" />
        <div className="min-w-0 flex-1 space-y-1">
          <p className="text-sm font-semibold text-fg">You're in. See what {joined} is talking about.</p>
          <p className="text-sm text-fg-muted">
            Want the verified badge?{" "}
            <Link href="/settings/verify" className="font-semibold text-brand-text underline underline-offset-4">
              Verify your student status
            </Link>
          </p>
        </div>
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          aria-label="Close"
          onClick={() => setJoined(null)}
          className="-my-1 -mr-2 shrink-0"
        >
          <X aria-hidden="true" />
        </Button>
      </section>
    );
  }

  if (!needed || dismissed) return null;

  return (
    <section
      aria-labelledby="college-prompt-title"
      className={cn("space-y-3 border-b border-border bg-surface px-4 py-4", className)}
    >
      <div className="flex items-start gap-3">
        <span className="grid size-10 shrink-0 place-items-center rounded-full bg-brand-subtle text-brand-text">
          <School className="size-5" aria-hidden="true" />
        </span>
        <div className="min-w-0 flex-1">
          <h2 id="college-prompt-title" className="text-base font-semibold text-fg">
            Which college are you at?
          </h2>
          <p className="text-sm text-fg-muted">Pick it to see what your campus is posting.</p>
        </div>
      </div>

      <CollegePicker value={college} onChange={setCollege} label="" hint="" />

      {error && (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      )}

      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <Button type="button" variant="ghost" onClick={notInCollege} className="w-full sm:w-auto">
          Not in college yet
        </Button>
        <Button
          type="button"
          onClick={() => void save()}
          disabled={!college}
          loading={saving}
          className="w-full sm:w-auto"
        >
          Save
          <ArrowRight aria-hidden="true" />
        </Button>
      </div>
    </section>
  );
}

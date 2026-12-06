"use client";

import { ArrowRight, Check, Copy, School, Share2, Sprout, X } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { pickCollege } from "@/app/(app)/(main)/settings/verify/actions";
import { useInviteLink } from "@/components/invite/use-invite-link";
import { CollegePicker, type PickedCollege } from "@/components/trust/college-picker";
import { Button } from "@/components/ui/button";
import { type FoundingStatus, getCollegeHeadcount, getFoundingStatus } from "@/lib/college-headcount";
import {
  type CollegePromptSubject,
  collegeDisplayName,
  FOUNDING_CAMPUS_GOAL,
  foundingProgressLabel,
  isFoundingCampus,
  needsCollegePrompt,
  readCollegePromptDismissed,
  readFoundingPromptDismissed,
  rememberCollegePromptDismissed,
  rememberFoundingPromptDismissed,
  studentsHereLabel,
} from "@/lib/college-prompt";
import { cn } from "@/lib/utils";

interface CollegePromptCardProps {
  profile: CollegePromptSubject | null | undefined;
  /** Called after the college is saved, so the feed can switch to the campus view. */
  onJoined: () => void | Promise<void>;
  className?: string;
}

/**
 * Home feed card about your college.
 * - No real college yet: pick one, with the real member count of the pick.
 *   Picking moves them onto that campus as an unverified member; it is not
 *   verification. "Not in college yet" hides it for 14 days.
 * - College with only 1 or 2 real members: the founding member card, with
 *   progress to 5 and the member's invite link. Hidden for 14 days on close.
 */
export function CollegePromptCard({ profile, onJoined, className }: CollegePromptCardProps) {
  const router = useRouter();
  // Hidden until storage is read, so it never flashes for someone who dismissed it.
  const [dismissed, setDismissed] = useState(true);
  const [college, setCollege] = useState<PickedCollege | null>(null);
  const [pickedCount, setPickedCount] = useState<{ id: string; count: number; name: string } | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [joined, setJoined] = useState<{ name: string; count: number | null } | null>(null);
  const [founding, setFounding] = useState<FoundingStatus | null>(null);

  const needed = needsCollegePrompt(profile);
  const institutionId = profile?.institutionId ?? null;

  useEffect(() => {
    setDismissed(readCollegePromptDismissed());
  }, []);

  // Founding member check for members who already have a real college.
  useEffect(() => {
    if (needed || !institutionId || readFoundingPromptDismissed()) return;
    let live = true;
    getFoundingStatus()
      .then((status) => {
        if (live) setFounding(status);
      })
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [needed, institutionId]);

  // Real member count for the college being picked.
  useEffect(() => {
    if (!college) return;
    let live = true;
    getCollegeHeadcount(college.id)
      .then((res) => {
        if (live) setPickedCount(res ? { id: college.id, ...res } : null);
      })
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [college]);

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
    // Count again now that they are one of them.
    const after = await getCollegeHeadcount(college.id).catch(() => null);
    if (after && isFoundingCampus(after.count)) {
      setFounding({ collegeName: res.collegeName, count: after.count, goal: FOUNDING_CAMPUS_GOAL });
    } else {
      setJoined({ name: res.collegeName, count: after?.count ?? null });
    }
    setSaving(false);
    await onJoined();
    router.refresh();
  }

  function notInCollege() {
    rememberCollegePromptDismissed();
    setDismissed(true);
  }

  if (founding) {
    return (
      <FoundingCard
        status={founding}
        className={className}
        onClose={() => {
          rememberFoundingPromptDismissed();
          setFounding(null);
        }}
      />
    );
  }

  if (joined) {
    const here = studentsHereLabel(joined.count, joined.name);
    return (
      <section
        aria-live="polite"
        className={cn("flex items-start gap-3 border-b border-border bg-brand-subtle px-4 py-3", className)}
      >
        <School className="mt-0.5 size-5 shrink-0 text-brand-text" aria-hidden="true" />
        <div className="min-w-0 flex-1 space-y-1">
          <p className="text-sm font-semibold text-fg">
            {here ? `You're in. ${here}.` : `You're in. See what ${collegeDisplayName(joined.name)} is talking about.`}
          </p>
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

  const pickedLabel =
    college && pickedCount?.id === college.id ? studentsHereLabel(pickedCount.count, pickedCount.name) : null;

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

      <p aria-live="polite" className={cn("text-sm font-medium text-brand-text", !pickedLabel && "sr-only")}>
        {pickedLabel ?? ""}
      </p>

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

/** A college with 1 or 2 real members: you're a founding member, bring classmates in. */
function FoundingCard({
  status,
  onClose,
  className,
}: {
  status: FoundingStatus;
  onClose: () => void;
  className?: string;
}) {
  const { link, copied, copy, share } = useInviteLink();
  const name = collegeDisplayName(status.collegeName);
  const shown = Math.min(status.count, status.goal);
  const others = status.count - 1;

  return (
    <section
      aria-labelledby="founding-title"
      className={cn("space-y-3 border-b border-border bg-surface px-4 py-4", className)}
    >
      <div className="flex items-start gap-3">
        <span className="grid size-10 shrink-0 place-items-center rounded-full bg-brand-subtle text-brand-text">
          <Sprout className="size-5" aria-hidden="true" />
        </span>
        <div className="min-w-0 flex-1">
          <h2 id="founding-title" className="text-base font-semibold text-fg">
            You're a founding member of {name}
          </h2>
          <p className="text-sm text-fg-muted">
            {others > 0
              ? `You and ${others} other student${others === 1 ? "" : "s"} are here so far.`
              : "You're the first one here."}{" "}
            Invite classmates to fill your campus feed.
          </p>
        </div>
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          aria-label="Close"
          onClick={onClose}
          className="-my-1 -mr-2 shrink-0"
        >
          <X aria-hidden="true" />
        </Button>
      </div>

      <div className="space-y-1.5">
        <div
          role="progressbar"
          aria-valuemin={0}
          aria-valuemax={status.goal}
          aria-valuenow={shown}
          aria-label={foundingProgressLabel(status.count)}
          className="h-2 w-full overflow-hidden rounded-full bg-surface-muted"
        >
          <div className="h-full rounded-full bg-brand" style={{ width: `${(shown / status.goal) * 100}%` }} />
        </div>
        <p className="text-sm font-medium text-fg">{foundingProgressLabel(status.count)}</p>
      </div>

      {link && (
        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Button type="button" variant="ghost" onClick={() => void copy()} className="w-full sm:w-auto">
            {copied ? <Check aria-hidden="true" /> : <Copy aria-hidden="true" />}
            {copied ? "Copied" : "Copy link"}
          </Button>
          <Button type="button" onClick={() => void share()} className="w-full sm:w-auto">
            <Share2 aria-hidden="true" />
            Invite classmates
          </Button>
        </div>
      )}
    </section>
  );
}

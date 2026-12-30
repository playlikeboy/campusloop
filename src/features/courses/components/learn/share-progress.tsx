"use client";

import { PartyPopper, Share2, X } from "lucide-react";
import { toast } from "sonner";
import { showInviteNudge } from "@/features/invite/components/invite-nudge";
import { Button } from "@/ui/button";
import { useProfile } from "@/features/session/hooks/use-profile";
import { trackShare } from "@/lib/browser/ga4";
import { type CourseMilestone, courseShareText, courseShareUrl, milestoneMessage } from "@/lib/courses/learn-social";

/**
 * Shown after a lecture or the whole course is finished. Opens the phone's share
 * sheet (or copies) with a course link whose card names the member's progress.
 */
export function ShareProgress({
  slug,
  courseTitle,
  lectureNumber,
  milestone,
  courseComplete,
  onClose,
}: {
  slug: string;
  courseTitle: string;
  lectureNumber: number;
  /** Set when this lecture took the member past a quarter or half of the course. */
  milestone: CourseMilestone | null;
  courseComplete: boolean;
  onClose: () => void;
}) {
  const { profile } = useProfile();
  const text = courseShareText({ name: profile?.displayName ?? "I", courseTitle, lectureNumber, milestone, courseComplete });
  const url = courseShareUrl(window.location.origin, slug, {
    username: profile?.username,
    lectureNumber,
    milestone,
    courseComplete,
  });

  /** After sharing progress: a gentle "learn with your class" invite, at most once a day. */
  function nudgeAfterShare() {
    window.setTimeout(() => showInviteNudge("Learning is better with your class", "Invite them to CampusLoop. You both get +50 LP."), 1500);
  }

  async function share() {
    if (typeof navigator.share === "function") {
      try {
        await navigator.share({ title: courseTitle, text, url });
        trackShare("native", "course_progress", slug);
        nudgeAfterShare();
      } catch {
        // The member closed the share sheet.
      }
      return;
    }
    try {
      await navigator.clipboard.writeText(`${text} ${url}`);
      trackShare("copy_link", "course_progress", slug);
      toast.success("Link copied");
      nudgeAfterShare();
    } catch {
      toast.error("Couldn't copy the link.");
    }
  }

  return (
    <div className="mx-auto mt-3 max-w-4xl px-4">
      <div role="status" className="flex items-center gap-3 rounded-lg bg-brand-subtle py-2 pr-2 pl-4">
        <PartyPopper aria-hidden className="size-5 shrink-0 text-brand-text" />
        <p className="min-w-0 flex-1 text-sm font-semibold text-fg">
          {courseComplete
            ? "You finished the course."
            : milestone
              ? milestoneMessage(milestone)
              : `Lecture ${lectureNumber} done.`}
        </p>
        <Button size="sm" onClick={share}>
          <Share2 aria-hidden /> Share
        </Button>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close"
          className="flex size-11 shrink-0 cursor-pointer items-center justify-center rounded-full text-fg-muted transition-ui hover:bg-surface-muted hover:text-fg"
        >
          <X aria-hidden className="size-4" />
        </button>
      </div>
    </div>
  );
}

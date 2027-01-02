"use client";

import { Award, Bookmark, BookmarkCheck, Clock, Pencil, PlayCircle, Share2 } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/ui/button";
import { courseAction } from "@/features/courses/hooks/use-courses";
import { type CourseJoinPlacement, trackCourseEnroll, trackCourseJoinClick, trackShare } from "@/lib/browser/ga4";
import { type CourseDoor, lectureHref } from "@/lib/courses/door";
import { formatDuration } from "@/lib/courses/format";
import { readLiveProgress } from "@/lib/courses/live-progress";
import { cn } from "@/lib/utils";
import { lectureCount } from "@/features/courses/lib/lecture-kind";
import { progressPercent } from "@/features/courses/lib/progress-percent";
import { ProgressBar } from "./progress-bar";

interface EnrollPanelProps {
  slug: string;
  title: string;
  /** Where the buttons lead, worked out on the server so they work before JavaScript loads. */
  door: CourseDoor;
  durationSec: number;
  lecturesCount: number;
  wishlisted: boolean;
  cover?: string | null;
  /** Set when the viewer may edit this course. */
  editHref?: string | null;
  /** The phone copy: the main button follows the reader above the bottom nav. */
  stickyBar?: boolean;
}

/** Side panel on the course page: watch, join or continue, save, share, what you get. */
export function EnrollPanel({
  slug,
  title,
  door,
  durationSec,
  lecturesCount,
  wishlisted,
  cover,
  editHref,
  stickyBar = false,
}: EnrollPanelProps) {
  const [saved, setSaved] = useState(wishlisted);
  // Empty on a full page load, so the first render always matches the server's.
  const [live] = useState(() => (door.signedIn ? readLiveProgress(slug) : null));
  const ctaRef = useRef<HTMLDivElement>(null);
  const [ctaVisible, setCtaVisible] = useState(true);

  useEffect(() => {
    const el = ctaRef.current;
    if (!stickyBar || !el) return;
    const io = new IntersectionObserver(([e]) => setCtaVisible(e.isIntersecting));
    io.observe(el);
    return () => io.disconnect();
  }, [stickyBar]);

  const enrolled = door.enrolled || Boolean(live);
  const doneCount = live?.doneCount ?? door.doneCount;
  const progress = progressPercent(doneCount, door.total);
  const primary = live ? { href: lectureHref(slug, live.lectureId), label: "Continue" } : door.primary;
  const primaryIsSignUp = primary.href.startsWith("/sign-up");

  function onPrimary(placement: CourseJoinPlacement) {
    if (primaryIsSignUp) trackCourseJoinClick(slug, placement);
    else if (door.signedIn && !enrolled) trackCourseEnroll(slug);
  }

  async function toggleSaved() {
    try {
      const r = await courseAction<{ wishlisted: boolean }>(`/api/courses/${slug}/wishlist`);
      setSaved(r.wishlisted);
      toast.success(r.wishlisted ? "Saved for later" : "Removed from saved");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Couldn't save the course. Try again.");
    }
  }

  async function share() {
    const url = `${window.location.origin}/courses/${slug}`;
    if (navigator.share) {
      await navigator.share({ title, url }).then(() => trackShare("native", "course", slug)).catch(() => {});
      return;
    }
    try {
      await navigator.clipboard.writeText(url);
      trackShare("copy_link", "course", slug);
      toast.success("Link copied");
    } catch {
      toast.error("Couldn't copy the link. Copy it from the address bar instead.");
    }
  }

  const mainButton = (placement: CourseJoinPlacement, className: string) => (
    <Button asChild size={placement === "course_bar" ? "md" : "lg"} className={cn("w-full", className)}>
      {/* No prefetch: opening a lecture joins the course. */}
      <Link href={primary.href} prefetch={false} onClick={() => onPrimary(placement)}>
        <PlayCircle className="size-5" aria-hidden /> {primary.label}
      </Link>
    </Button>
  );

  return (
    <div className="overflow-hidden board-sheet">
      {cover && (
        <Link
          href={primary.href}
          prefetch={false}
          onClick={() => onPrimary("course_panel")}
          tabIndex={-1}
          aria-hidden="true"
          className="group relative block"
        >
          <img
            src={cover}
            alt=""
            width={480}
            height={270}
            fetchPriority={stickyBar ? "high" : undefined}
            className="aspect-video w-full bg-surface-muted object-cover"
          />
          <span className="absolute inset-0 grid place-items-center">
            <span className="grid size-14 place-items-center rounded-full bg-brand text-brand-fg shadow-sticker transition-ui group-hover:bg-brand-hover">
              <PlayCircle className="size-8" />
            </span>
          </span>
        </Link>
      )}
      <div className="p-4 sm:p-5">
        <div ref={ctaRef}>
          {enrolled ? (
            <>
              <ProgressBar value={progress} done={doneCount} total={door.total} label="Your progress" />
              <p className="mt-1.5 text-sm tabular-nums text-fg-muted">
                {doneCount} of {lectureCount(door.total)} done
              </p>
            </>
          ) : (
            <p className="text-sm text-fg-muted">
              <span className="font-display text-2xl font-extrabold text-fg">Free</span>
              {door.freeLectures > 0 && (
                <span className="mt-0.5 block">
                  {door.freeLectures === 1
                    ? "The first lecture needs no account."
                    : `${door.freeLectures} lectures need no account.`}
                </span>
              )}
            </p>
          )}
          {mainButton("course_panel", "mt-3")}
        </div>
        {stickyBar && !ctaVisible && (
          <div className="fixed inset-x-0 bottom-[calc(var(--nav-mobile-h)+env(safe-area-inset-bottom))] z-30 border-t border-border bg-surface px-4 py-2 lg:hidden">
            {mainButton("course_bar", "h-11")}
          </div>
        )}
        <div className="mt-2 grid grid-cols-2 gap-2">
          {door.signedIn ? (
            <Button variant="secondary" onClick={toggleSaved} aria-pressed={saved}>
              {saved ? <BookmarkCheck aria-hidden /> : <Bookmark aria-hidden />}
              {saved ? "Saved" : "Save"}
            </Button>
          ) : (
            door.joinHref && (
              <Button asChild variant="secondary">
                <Link href={door.joinHref} onClick={() => trackCourseJoinClick(slug, "course_panel")}>
                  Join for free
                </Link>
              </Button>
            )
          )}
          <Button
            variant="secondary"
            onClick={share}
            className={!door.signedIn && !door.joinHref ? "col-span-2" : undefined}
          >
            <Share2 aria-hidden /> Share
          </Button>
        </div>
        {editHref && (
          <Button asChild variant="ghost" className="mt-2 w-full">
            <Link href={editHref}>
              <Pencil aria-hidden /> Edit course
            </Link>
          </Button>
        )}
        <ul className="mt-5 space-y-2 border-t border-border pt-4 text-sm text-fg-muted">
          <li className="flex items-center gap-2">
            <Clock className="size-4 shrink-0" aria-hidden />
            {formatDuration(durationSec)} of video, {lectureCount(lecturesCount)}
          </li>
          <li className="flex items-center gap-2">
            <Award className="size-4 shrink-0" aria-hidden />
            Certificate when you finish
          </li>
        </ul>
      </div>
    </div>
  );
}

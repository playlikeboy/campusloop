"use client";

import { Users } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import useSWR from "swr";
import { Avatar, AvatarFallback, AvatarGroup, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { courseAction } from "@/hooks/use-courses";
import { fetcher } from "@/lib/api";
import { hasAuthCookie } from "@/lib/auth-cookie";
import { type LearningStrip, learningStripText } from "@/lib/courses/learn-social";
import { markMeaningfulAction } from "@/lib/notification-prompt";
import { cn } from "@/lib/utils";

export interface LearnersResponse {
  strip: LearningStrip | null;
  group: { id: string; slug: string; joined: boolean } | null;
}

export function useCourseLearners(slug: string) {
  return useSWR<LearnersResponse>(`/api/courses/${slug}/learners`, fetcher, { revalidateOnFocus: false });
}

/**
 * Opens the course's study group, joining it first. The group is made on first
 * use; joining goes through the normal community join route.
 */
export function StudyGroupButton({
  slug,
  className,
  size = "sm",
  variant = "secondary",
  short = false,
}: {
  slug: string;
  className?: string;
  /** "Study group" instead of the full label, for tight rows. */
  short?: boolean;
  size?: "sm" | "md";
  variant?: "secondary" | "primary" | "outline";
}) {
  const router = useRouter();
  const { data, mutate } = useCourseLearners(slug);
  const [busy, setBusy] = useState(false);
  const group = data?.group;

  if (group?.joined) {
    return (
      <Button asChild size={size} variant={variant} className={className}>
        <Link href={`/communities/${group.slug}`}>
          <Users aria-hidden /> {short ? "Study group" : "Open study group"}
        </Link>
      </Button>
    );
  }

  async function join() {
    if (!hasAuthCookie()) {
      window.location.href = `/sign-in?returnTo=${encodeURIComponent(window.location.href)}`;
      return;
    }
    setBusy(true);
    try {
      const { group: g } = await courseAction<{ group: { id: string; slug: string } }>(
        `/api/courses/${slug}/study-group`
      );
      const r = await courseAction<{ joined?: boolean; status?: string }>(`/api/communities/${g.id}/join`);
      markMeaningfulAction();
      await mutate();
      if (r.joined === false && r.status === "PENDING") toast.success("Request sent");
      router.push(`/communities/${g.slug}`);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Couldn't join the study group. Try again.");
      setBusy(false);
    }
  }

  return (
    <Button size={size} variant={variant} className={className} loading={busy} onClick={join}>
      {!busy && <Users aria-hidden />} {short ? "Study group" : "Join the study group"}
    </Button>
  );
}

/**
 * "Learning with you": how many real members studied this course in the last
 * 7 days, with a few faces (same college first). Hidden below 2 members.
 */
export function LearningWithYou({
  slug,
  className,
  compact = false,
}: {
  slug: string;
  className?: string;
  /** One row with a short button, for the lecture player where space is tight. */
  compact?: boolean;
}) {
  const { data } = useCourseLearners(slug);
  const strip = data?.strip;
  if (!strip) return null;

  return (
    <section
      aria-label="Learning with you"
      className={cn(
        "flex gap-3 rounded-lg border border-border bg-surface p-3",
        compact ? "items-center justify-between" : "flex-col sm:flex-row sm:items-center sm:justify-between",
        className
      )}
    >
      <div className="flex min-w-0 items-center gap-3">
        {strip.people.length > 0 ? (
          <AvatarGroup className="shrink-0">
            {strip.people.map((p, i) => (
              <Link
                key={p.username}
                href={`/@${p.username}`}
                aria-label={p.displayName}
                className={cn("rounded-full", compact && i > 2 && "max-sm:hidden")}
              >
                <Avatar size="sm" className="ring-2 ring-bg">
                  {p.avatarUrl && <AvatarImage src={p.avatarUrl} alt="" />}
                  <AvatarFallback>{p.displayName.slice(0, 1).toUpperCase()}</AvatarFallback>
                </Avatar>
              </Link>
            ))}
          </AvatarGroup>
        ) : (
          <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-brand-subtle text-brand-text">
            <Users aria-hidden className="size-4" />
          </span>
        )}
        <div className="min-w-0">
          <p className="text-sm font-semibold text-fg">Learning with you</p>
          <p className="text-xs text-fg-muted">
            {learningStripText(strip.count)}
          </p>
        </div>
      </div>
      <StudyGroupButton slug={slug} short={compact} className={compact ? "shrink-0" : "w-full sm:w-auto"} />
    </section>
  );
}

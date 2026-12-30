"use client";

import { CalendarClock, X } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/ui/button";
import { courseAction } from "@/features/courses/hooks/use-courses";
import { trackStudyReminderSet } from "@/lib/browser/ga4";
import { closeStudyQuestion, holdStudyPrompt, studyDayLabel, studyTimeLabel } from "@/features/courses/lib/study-prompt";
import { STUDY_PLAN_DAYS, type StudyPlanDays } from "@/lib/nudges/study-plan";

/** After a finished lecture: pick the next study day and get one reminder then. */
export function StudyNext({ slug, lectureNumber, onClose }: { slug: string; lectureNumber: number; onClose: () => void }) {
  const [saving, setSaving] = useState<StudyPlanDays | null>(null);
  const [booked, setBooked] = useState<{ at: Date; channel: "email" | "push" } | null>(null);

  async function pick(days: StudyPlanDays) {
    setSaving(days);
    try {
      const r = await courseAction<{ at: string; channel: "email" | "push" }>(`/api/courses/${slug}/study-plan`, { days });
      const at = new Date(r.at);
      holdStudyPrompt(at.getTime());
      closeStudyQuestion();
      trackStudyReminderSet(slug, days);
      setBooked({ at, channel: r.channel });
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Couldn't save the reminder. Try again.");
    } finally {
      setSaving(null);
    }
  }

  function close() {
    if (!booked) holdStudyPrompt();
    closeStudyQuestion();
    onClose();
  }

  return (
    <div className="mx-auto mt-3 max-w-4xl px-4">
      <section aria-label="Next study day" className="relative rounded-lg bg-brand-subtle py-3 pr-12 pl-4">
        <div className="flex items-start gap-3">
          <CalendarClock aria-hidden className="mt-0.5 size-5 shrink-0 text-brand-text" />
          <div className="min-w-0 flex-1">
            <p role="status" className="text-sm font-semibold text-fg">
              {booked
                ? `${booked.channel === "email" ? "We'll email you" : "We'll remind you"} on ${studyTimeLabel(booked.at)}.`
                : `Lecture ${lectureNumber} done. When do you study next?`}
            </p>
            {!booked && (
              <div className="mt-2 flex flex-wrap gap-2">
                {STUDY_PLAN_DAYS.map((days) => (
                  <Button
                    key={days}
                    variant="secondary"
                    loading={saving === days}
                    disabled={saving !== null}
                    onClick={() => pick(days)}
                  >
                    {studyDayLabel(days)}
                  </Button>
                ))}
              </div>
            )}
          </div>
        </div>
        <button
          type="button"
          onClick={close}
          aria-label="Close"
          className="absolute top-0.5 right-0.5 flex size-11 cursor-pointer items-center justify-center rounded-full text-fg-muted transition-ui hover:bg-surface-muted hover:text-fg"
        >
          <X aria-hidden className="size-4" />
        </button>
      </section>
    </div>
  );
}

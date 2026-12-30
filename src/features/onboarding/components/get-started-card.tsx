"use client";

import { Bell, Check, ChevronRight, X } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import useSWR from "swr";
import { InviteClassSheet } from "@/features/invite/components/invite-class";
import { Button } from "@/ui/button";
import { usePushNotifications } from "@/features/notifications/hooks/use-push-notifications";
import { apiRequest, fetcher } from "@/lib/browser/api";
import { CHECKLIST_POINTS, type ChecklistState } from "@/lib/onboarding/onboarding-checklist";
import { cn } from "@/lib/utils";

const KEY = "/api/profile/me/checklist";

/**
 * First-session "Get started" card: six steps a new member does once.
 * "Invite your class" opens the invite sheet in place.
 * Done states come from the server; the card hides itself for members who
 * joined 14+ days ago, finished every step, or dismissed it.
 * Mounted at the top of /feeds; safe to mount on other pages too.
 */
export function GetStartedCard({ enabled = true, className }: { enabled?: boolean; className?: string }) {
  const { data, mutate } = useSWR<ChecklistState & { justCompleted?: boolean }>(enabled ? KEY : null, fetcher, {
    revalidateOnFocus: true,
    dedupingInterval: 10_000,
  });
  const [hidden, setHidden] = useState(false);
  const [inviteOpen, setInviteOpen] = useState(false);
  const push = usePushNotifications();
  const celebrated = useRef(false);

  useEffect(() => {
    if (data?.justCompleted && !celebrated.current) {
      celebrated.current = true;
      toast.success(`Checklist done. +${CHECKLIST_POINTS} Loop Points`);
    }
  }, [data?.justCompleted]);

  if (!enabled || hidden || !data?.show) return null;

  const total = data.steps.length;

  async function dismiss() {
    setHidden(true);
    try {
      await apiRequest(KEY, "PATCH", { dismissed: true });
    } catch {
      // Hidden for this visit anyway; it comes back next time if the save failed.
    }
  }

  async function turnOnNotifications() {
    const ok = await push.subscribe();
    if (ok) await mutate();
  }

  return (
    <section
      aria-labelledby="get-started-title"
      className={cn("board-sheet relative p-4 sm:p-5", className)}
    >
      <div className="pr-10">
        <h2 id="get-started-title" className="font-semibold text-fg">
          Get started
        </h2>
        <p className="mt-0.5 text-sm text-fg-muted">
          {data.doneCount} of {total} done
        </p>
      </div>
      <div
        className="mt-3 h-1.5 w-full overflow-hidden rounded-full bg-surface-muted"
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={total}
        aria-valuenow={data.doneCount}
        aria-label="Steps done"
      >
        <div className="h-full rounded-full bg-brand transition-[width] duration-300" style={{ width: `${(data.doneCount / total) * 100}%` }} />
      </div>

      <ol className="mt-3 flex flex-col">
        {data.steps.map((step) => {
          const marker = (
            <span
              className={cn(
                "flex size-6 shrink-0 items-center justify-center rounded-full border",
                step.done ? "border-success bg-success text-success-fg" : "border-border-strong text-fg-subtle"
              )}
              aria-hidden
            >
              {step.done && <Check className="size-3.5" />}
            </span>
          );
          const label = (
            <span className={cn("min-w-0 flex-1 text-sm", step.done ? "text-fg-muted line-through" : "text-fg")}>
              {step.label}
              {step.progress && <span className="ml-1.5 text-xs text-fg-subtle">{step.progress}</span>}
              <span className="sr-only">{step.done ? " (done)" : ""}</span>
            </span>
          );

          if (step.done) {
            return (
              <li key={step.id} className="flex min-h-11 items-center gap-3">
                {marker}
                {label}
              </li>
            );
          }

          if (step.id === "notifications" && push.isSupported && push.permission !== "denied") {
            return (
              <li key={step.id} className="flex min-h-11 items-center gap-3">
                {marker}
                {label}
                <Button size="sm" variant="outline" onClick={() => void turnOnNotifications()} loading={push.isBusy}>
                  {!push.isBusy && <Bell />}
                  Turn on
                </Button>
              </li>
            );
          }

          if (step.id === "invite") {
            return (
              <li key={step.id}>
                <button
                  type="button"
                  onClick={() => setInviteOpen(true)}
                  className="-mx-2 flex min-h-11 w-[calc(100%+1rem)] cursor-pointer items-center gap-3 rounded-md px-2 text-left transition-ui hover:bg-surface-muted focus-visible:bg-surface-muted focus-visible:outline-none"
                >
                  {marker}
                  {label}
                  <ChevronRight className="size-4 shrink-0 text-fg-subtle" aria-hidden />
                </button>
              </li>
            );
          }

          return (
            <li key={step.id}>
              <Link
                href={step.href}
                className="-mx-2 flex min-h-11 items-center gap-3 rounded-md px-2 transition-ui hover:bg-surface-muted focus-visible:bg-surface-muted focus-visible:outline-none"
              >
                {marker}
                {label}
                <ChevronRight className="size-4 shrink-0 text-fg-subtle" aria-hidden />
              </Link>
            </li>
          );
        })}
      </ol>

      <InviteClassSheet open={inviteOpen} onOpenChange={setInviteOpen} />

      <Button
        variant="ghost"
        size="icon-sm"
        onClick={() => void dismiss()}
        aria-label="Hide get started"
        className="absolute top-2 right-2"
      >
        <X />
      </Button>
    </section>
  );
}

"use client";

import { Calendar, ExternalLink, Link2, MapPin, Trash2 } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import useSWR from "swr";
import { EVENT_STATUS, type EventStatus } from "@/features/events/lib/event-status";
import { BoardPage } from "@/features/shell/components/board-page";
import { Badge } from "@/ui/badge";
import { Button } from "@/ui/button";
import { ConfirmDialog } from "@/ui/confirm-dialog";
import { EmptyState } from "@/ui/empty-state";
import { SegmentedControl } from "@/ui/segmented-control";
import { Skeleton } from "@/ui/skeleton";
import { fetcher } from "@/lib/browser/api";
import { LatestRegistrations, ManageLinks, type ManageRegistration } from "./manage-event-parts";

interface ManageEventClientProps {
  eventId: string;
  initialSlug: string;
  currentProfile: {
    id: string;
    displayName: string;
    username: string;
    role: string;
  };
}

interface ManagedEvent {
  id: string;
  slug: string;
  title: string;
  bannerUrl: string | null;
  clubName: string;
  mode: string;
  venue: string | null;
  startDate: string;
  status: EventStatus;
  maxParticipants: number | null;
  registrations: Array<ManageRegistration & { profileId: string }>;
}

type SettableStatus = "PUBLISHED" | "COMPLETED" | "CANCELLED";

export function ManageEventClient({ eventId, initialSlug }: ManageEventClientProps) {
  const router = useRouter();
  const [isUpdatingStatus, setIsUpdatingStatus] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const { data, error, isLoading, mutate } = useSWR<{ event: ManagedEvent }>(
    `/api/events/${eventId}?manage=true`,
    fetcher
  );

  const event = data?.event;
  const slug = event?.slug || initialSlug;

  async function handleStatusChange(next: SettableStatus) {
    if (!event || next === event.status) return;
    setIsUpdatingStatus(true);
    try {
      const res = await fetch(`/api/events/${event.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: next }),
      });
      if (!res.ok) throw new Error();
      await mutate();
      toast.success(`Marked as ${EVENT_STATUS[next].label.toLowerCase()}.`);
    } catch {
      toast.error("Couldn't change the status. Check your connection and try again.");
    } finally {
      setIsUpdatingStatus(false);
    }
  }

  async function handleDeleteEvent() {
    if (!event) return;
    setIsDeleting(true);
    try {
      const res = await fetch(`/api/events/${event.id}`, { method: "DELETE" });
      if (!res.ok) throw new Error();
      toast.success("Event deleted.");
      router.push("/events/dashboard");
    } catch {
      toast.error("Couldn't delete the event. Check your connection and try again.");
      setIsDeleting(false);
    }
  }

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(`${window.location.origin}/events/${slug}`);
      toast.success("Link copied.");
    } catch {
      toast.error("Couldn't copy the link. Copy it from the event page instead.");
    }
  }

  if (isLoading) {
    return (
      <div className="mx-auto w-full max-w-3xl space-y-3 py-6" aria-busy="true">
        <Skeleton className="h-8 w-48" />
        <Skeleton className="h-36 w-full rounded-lg" />
        <Skeleton className="h-64 w-full rounded-lg" />
      </div>
    );
  }

  if (error || !event) {
    return (
      <div className="mx-auto w-full max-w-3xl py-12">
        <EmptyState
          title="This event didn't load"
          description="It may have been deleted, or your connection dropped."
          action={
            <Button asChild>
              <Link href="/events/dashboard">Back to my events</Link>
            </Button>
          }
        />
      </div>
    );
  }

  const registrations = event.registrations ?? [];
  // Removed people keep a row, but they no longer hold a spot.
  const count = registrations.filter((r) => r.status !== "CANCELLED").length;
  const checkedIn = registrations.filter((r) => r.status === "ATTENDED").length;
  const status = EVENT_STATUS[event.status] ?? EVENT_STATUS.DRAFT;
  const startLabel = new Date(event.startDate).toLocaleDateString("en-IN", {
    weekday: "short",
    month: "short",
    day: "numeric",
    year: "numeric",
  });

  return (
    <BoardPage
      title={event.title}
      description={event.clubName}
      back={{ href: "/events/dashboard", label: "Back to my events" }}
      className="max-w-3xl"
    >
      <div className="board-stack">
      <section
        aria-label="Event summary"
        className="space-y-4 board-sheet p-4 sm:p-5"
      >
        <div className="flex gap-4">
          {event.bannerUrl && (
            <img
              src={event.bannerUrl}
              alt=""
              className="size-16 shrink-0 rounded-md border border-border object-cover sm:size-20"
            />
          )}
          <div className="min-w-0 space-y-1.5 text-sm text-fg-muted">
            <Badge variant={status.variant}>{status.label}</Badge>
            <p className="flex items-center gap-1.5">
              <Calendar aria-hidden="true" className="size-4 shrink-0" />
              {startLabel}
            </p>
            {event.venue && (
              <p className="flex min-w-0 items-center gap-1.5">
                <MapPin aria-hidden="true" className="size-4 shrink-0" />
                <span className="truncate">{event.venue}</span>
              </p>
            )}
          </div>
        </div>

        <p className="text-sm text-fg">
          <span className="font-semibold tabular-nums">{count}</span>
          {event.maxParticipants ? ` of ${event.maxParticipants} spots taken` : " signed up"}
          {" · "}
          <span className="font-semibold tabular-nums">{checkedIn}</span> checked in
        </p>

        <div className="flex flex-wrap gap-2">
          <Button variant="outline" onClick={copyLink}>
            <Link2 aria-hidden="true" />
            Copy link
          </Button>
          <Button asChild variant="outline">
            <Link href={`/events/${slug}`} target="_blank">
              Open event page
              <ExternalLink aria-hidden="true" />
            </Link>
          </Button>
        </div>

        {event.status !== "DRAFT" && (
          <SegmentedControl<SettableStatus>
            aria-label="Event status"
            fullWidth
            disabled={isUpdatingStatus}
            value={event.status as SettableStatus}
            onChange={handleStatusChange}
            options={[
              { value: "PUBLISHED", label: "Live" },
              { value: "COMPLETED", label: "Finished" },
              { value: "CANCELLED", label: "Cancelled" },
            ]}
          />
        )}
        {event.status === "DRAFT" && (
          <Button loading={isUpdatingStatus} onClick={() => handleStatusChange("PUBLISHED")}>
            Publish event
          </Button>
        )}
      </section>

      <ManageLinks slug={slug} />
      <LatestRegistrations slug={slug} registrations={registrations} />

      <section aria-labelledby="delete-title" className="space-y-3 board-sheet p-4 sm:p-5">
        <div>
          <h2 id="delete-title" className="font-semibold text-fg">
            Delete event
          </h2>
          <p className="text-sm text-fg-muted">
            This removes the event and every sign-up. You can't undo it.
          </p>
        </div>
        <Button variant="danger" onClick={() => setConfirmDelete(true)} loading={isDeleting}>
          <Trash2 aria-hidden="true" />
          Delete event
        </Button>
      </section>
      </div>

      <ConfirmDialog
        isOpen={confirmDelete}
        title="Delete this event?"
        description="Every sign-up goes too. You can't undo this."
        confirmText="Delete event"
        cancelText="Keep it"
        variant="danger"
        isLoading={isDeleting}
        onConfirm={handleDeleteEvent}
        onClose={() => setConfirmDelete(false)}
      />
    </BoardPage>
  );
}

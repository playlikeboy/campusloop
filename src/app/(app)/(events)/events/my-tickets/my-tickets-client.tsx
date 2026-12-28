"use client";

import { LayoutList, Ticket } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { toast } from "sonner";
import useSWR from "swr";
import { TicketCard, type TicketEvent } from "@/components/events/ticket-card";
import { BOARD_INSET, BoardPage } from "@/components/shells/board-page";
import { Button } from "@/components/ui/button";
import { CaptionTabCount, CaptionTabMark, captionTabClass } from "@/components/ui/caption-tab";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { EmptyState } from "@/components/ui/empty-state";
import { Skeleton } from "@/components/ui/skeleton";
import { fetcher } from "@/lib/api";
import { cn } from "@/lib/utils";

export function MyTicketsClient({
  profile,
}: {
  profile: {
    id: string;
    displayName: string;
    username: string;
    institution?: { name: string } | null;
  };
}) {
  const [filter, setFilter] = useState<"UPCOMING" | "PAST">("UPCOMING");
  const [cancelTarget, setCancelTarget] = useState<TicketEvent | null>(null);
  const [cancellingId, setCancellingId] = useState<string | null>(null);
  const { data, error, isLoading, mutate } = useSWR<{ events: TicketEvent[] }>(
    "/api/events?scope=REGISTERED",
    fetcher
  );

  const events = data?.events || [];
  const [now] = useState(() => Date.now());
  const upcoming = events.filter((ev) => new Date(ev.endDate).getTime() >= now);
  const past = events.filter((ev) => new Date(ev.endDate).getTime() < now);
  const shown = filter === "UPCOMING" ? upcoming : past;

  async function cancelRegistration(ev: TicketEvent) {
    setCancellingId(ev.id);
    try {
      const res = await fetch(`/api/events/${ev.id}/register`, { method: "DELETE" });
      if (!res.ok) throw new Error();
      await mutate();
      toast.success("Registration cancelled.");
    } catch {
      toast.error("Couldn't cancel. Check your connection and try again.");
    } finally {
      setCancellingId(null);
      setCancelTarget(null);
    }
  }

  return (
    <BoardPage
      title="My tickets"
      back={{ href: "/events", label: "All events" }}
      className="max-w-3xl pb-12"
      actions={
        <Button asChild variant="outline" size="header">
          <Link href="/events/dashboard">
            <LayoutList aria-hidden /> Events I host
          </Link>
        </Button>
      }
    >
      <fieldset className={cn(BOARD_INSET, "mb-2 flex gap-5")}>
        <legend className="sr-only">Show</legend>
        {(
          [
            { id: "UPCOMING", label: "Upcoming", count: upcoming.length },
            { id: "PAST", label: "Past", count: past.length },
          ] as const
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            aria-pressed={filter === tab.id}
            onClick={() => setFilter(tab.id)}
            className={captionTabClass(filter === tab.id)}
          >
            {tab.label}
            <CaptionTabCount>{tab.count}</CaptionTabCount>
            {filter === tab.id && <CaptionTabMark />}
          </button>
        ))}
      </fieldset>

      {error && !events.length ? (
        <EmptyState
          bordered
          size="compact"
          icon={Ticket}
          title="Your tickets didn't load"
          description="Check your connection and try again."
          action={
            <Button variant="secondary" onClick={() => void mutate()}>
              Try again
            </Button>
          }
        />
      ) : isLoading ? (
        <div className="board-stack" role="status" aria-label="Loading tickets">
          <Skeleton className="h-48 w-full rounded-none sm:rounded-lg" />
          <Skeleton className="h-48 w-full rounded-none sm:rounded-lg" />
        </div>
      ) : shown.length > 0 ? (
        <div className="board-stack">
          {shown.map((ev) => (
            <TicketCard
              key={ev.id}
              event={ev}
              holderName={profile.displayName}
              canCancel={filter === "UPCOMING"}
              cancelling={cancellingId === ev.id}
              onCancel={() => setCancelTarget(ev)}
            />
          ))}
        </div>
      ) : (
        <EmptyState
          bordered
          size="compact"
          icon={Ticket}
          title={filter === "UPCOMING" ? "No upcoming tickets" : "No past tickets"}
          description="Register for an event and your ticket shows up here."
          action={
            <Button asChild>
              <Link href="/events">Find events</Link>
            </Button>
          }
        />
      )}

      <ConfirmDialog
        isOpen={Boolean(cancelTarget)}
        title="Cancel your registration?"
        description={cancelTarget ? `You'll lose your spot at ${cancelTarget.title}.` : undefined}
        confirmText="Cancel registration"
        cancelText="Keep it"
        variant="danger"
        isLoading={Boolean(cancellingId)}
        onConfirm={() => (cancelTarget ? cancelRegistration(cancelTarget) : undefined)}
        onClose={() => setCancelTarget(null)}
      />
    </BoardPage>
  );
}

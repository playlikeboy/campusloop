/* biome-ignore-all lint/suspicious/noExplicitAny: the event API returns an untyped payload */
"use client";

import {
  ArrowLeft,
  Bell,
  BellRing,
  CalendarDays,
  CalendarPlus,
  ExternalLink,
  Settings,
  Share2,
  Ticket,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import useSWR, { mutate } from "swr";
import { BrandedQrModal } from "@/features/sharing/components/branded-qr-modal";
import { eventModeLabel, eventTypeLabel } from "./event-card";
import { GoingSticker } from "./event-countdown-tag";
import {
  EventAbout,
  EventAttendees,
  EventFacts,
  EventHost,
  EventPrizes,
  EventRelated,
  EventUnavailable,
} from "./event-detail-sections";
import { EventRegisterDialog } from "./event-register-dialog";
import { BOARD_COLUMN, BOARD_INSET } from "@/features/shell/components/board-page";
import { Badge } from "@/ui/badge";
import { Button } from "@/ui/button";
import { Skeleton } from "@/ui/skeleton";
import { CountdownSticker, LoopPointsSticker } from "@/ui/stickers";
import { useProfile } from "@/features/session/hooks/use-profile";
import { hasAuthCookie } from "@/features/auth/lib/auth-cookie";
import { fetcher } from "@/lib/browser/api";
import { type CalendarEvent, downloadAppleCalendarIcs, openGoogleCalendar } from "@/features/events/lib/calendar";
import { haptics } from "@/lib/browser/haptics";
import { useViewerLocale } from "@/ui/hooks/use-viewer-locale";
import { eventLocale, formatDate } from "@/lib/dates/locale-format";
import { cn } from "@/lib/utils";

interface EventDetailClientProps {
  eventId: string;
  /**
   * Server-loaded payload for public events, in the shape of GET /api/events/[id]
   * for a signed-out viewer. Renders the page in the first HTML (for search
   * engines and slow phones); SWR still refetches it on mount for the viewer.
   */
  initialEvent?: unknown;
  initialRelated?: unknown[];
}

function DetailSkeleton() {
  return (
    <div className="mx-auto w-full max-w-3xl space-y-4 pt-4" role="status" aria-label="Loading event">
      <Skeleton className="h-11 w-24 rounded-full" />
      <Skeleton className="aspect-[16/9] w-full rounded-lg" />
      <Skeleton className="h-8 w-3/4" />
      <Skeleton className="h-4 w-1/2" />
    </div>
  );
}

export function EventDetailClient({ eventId, initialEvent, initialRelated }: EventDetailClientProps) {
  const router = useRouter();
  // Public page: only ask for the profile when a session cookie exists (no 401 for signed-out visitors).
  const viewer = useViewerLocale();
  const [hasSession, setHasSession] = useState(false);
  useEffect(() => setHasSession(hasAuthCookie()), []);
  const { profile } = useProfile({ enabled: hasSession });
  const swrKey = `/api/events/${eventId}`;
  const { data, isLoading, error } = useSWR<{ event: any }>(swrKey, fetcher, {
    fallbackData: initialEvent ? { event: initialEvent } : undefined,
  });
  const event = data?.event;

  const [bannerFailed, setBannerFailed] = useState(false);
  useEffect(() => setBannerFailed(false), [event?.bannerUrl]);
  const [showRegModal, setShowRegModal] = useState(false);
  const [showQrModal, setShowQrModal] = useState(false);
  const [isTogglingReminder, setIsTogglingReminder] = useState(false);
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => setNow(Date.now()), []);

  const { data: relatedData } = useSWR<{ related: any[] }>(
    event ? `/api/events/${eventId}/related` : null,
    fetcher,
    { fallbackData: initialRelated ? { related: initialRelated as any[] } : undefined }
  );
  const relatedEvents = relatedData?.related || [];

  if (isLoading && !event) return <DetailSkeleton />;

  if (!event) {
    return (
      <div className="mx-auto w-full max-w-3xl pt-10">
        <EventUnavailable status={error ? (error.status ?? 0) : 404} onRetry={() => void mutate(swrKey)} />
      </div>
    );
  }

  const isOrganizer = Boolean(
    profile &&
      (profile.id === event.organizerProfileId ||
        profile.id === event.organizer?.id ||
        profile.role === "ADMIN")
  );
  const startMs = new Date(event.startDate).getTime();
  const endMs = new Date(event.endDate).getTime();
  const regClosesRaw = event.registrationDeadline ? new Date(event.registrationDeadline).getTime() : Number.NaN;
  const regClosesMs = Number.isFinite(regClosesRaw) ? regClosesRaw : null;
  const goingCount = Number(event.attendeeCount);
  const isLive = now !== null && now >= startMs && now <= endMs;
  const hasEnded = now !== null && now > endMs;
  const posterUrl =
    typeof event.bannerUrl === "string" && event.bannerUrl.startsWith("https://") ? event.bannerUrl : null;
  const showPoster = Boolean(posterUrl && !bannerFailed);
  const externalUrl =
    typeof event.meetingUrl === "string" && event.meetingUrl.startsWith("http") ? event.meetingUrl : null;
  const points = Number(event.loopPointsReward) || 0;

  const calendarEvent: CalendarEvent = {
    id: event.id,
    title: event.title,
    description: event.description,
    venue: event.venue,
    mode: event.mode,
    startDate: event.startDate,
    endDate: event.endDate,
    slug: event.slug,
    clubName: event.clubName,
  };

  async function handleToggleReminder() {
    if (isTogglingReminder) return;
    setIsTogglingReminder(true);
    haptics.light();
    try {
      const res = await fetch(`/api/events/${event.id}/reminder`, { method: "POST" });
      const resData = (await res.json().catch(() => ({}))) as { error?: string; reminderSet?: boolean };
      if (res.status === 401) return;
      if (!res.ok) return void toast.error(resData.error || "Couldn't change the reminder. Try again.");
      toast.success(resData.reminderSet ? "We'll remind you before it starts." : "Reminder turned off.");
      void mutate(swrKey);
    } catch {
      toast.error("Couldn't change the reminder. Try again.");
    } finally {
      setIsTogglingReminder(false);
    }
  }

  const longRunning = Number.isFinite(endMs - startMs) && endMs - startMs > 3 * 24 * 60 * 60 * 1000;
  // "Live now" only for short events that are running. Month-long challenges are "open".
  const isOpenWindow = isLive && longRunning;
  const isHappening = isLive && !longRunning;
  const startLabel = Number.isFinite(startMs)
    ? (formatDate(startMs, { weekday: "short" }, eventLocale(startMs, viewer)) ?? "Date to be announced")
    : "Date to be announced";
  const closesLabel = (ms: number) => formatDate(ms, {}, viewer) ?? "";
  const isCancelled = event.status === "CANCELLED";
  // CampusLoop takes no sign-ups after the start; another site may until its own deadline.
  const hasStarted = now !== null && now >= startMs;
  const regClosed =
    isCancelled ||
    event.status === "COMPLETED" ||
    (regClosesMs !== null && now !== null && now > regClosesMs) ||
    (hasStarted && !externalUrl);
  const openUntilMs = regClosesMs !== null && regClosesMs < endMs ? regClosesMs : endMs;

  return (
    <div className={cn(BOARD_COLUMN, "max-w-3xl pb-36 lg:pb-12")}>
      <div className="flex items-center justify-between gap-2 px-2 py-2 sm:px-0">
        <Button variant="ghost" onClick={() => router.back()} className="sm:-ml-3">
          <ArrowLeft aria-hidden /> Back
        </Button>
        <div className="flex items-center gap-2">
          {isOrganizer && (
            <Button asChild variant="outline" size="sm">
              <Link href={`/events/manage/${event.slug || event.id}`}>
                <Settings aria-hidden /> Manage
              </Link>
            </Button>
          )}
          <Button
            variant="circleIcon"
            size="icon"
            onClick={() => setShowQrModal(true)}
            aria-label="Share event"
          >
            <Share2 />
          </Button>
        </div>
      </div>

      <div className="board-stack">
      <article className="overflow-clip board-sheet">
      {showPoster && (
        <div className="aspect-[16/9] overflow-hidden bg-surface-muted">
          <img
            src={posterUrl as string}
            alt={`${event.title} poster`}
            width={1600}
            height={900}
            className="size-full object-cover"
            decoding="async"
            referrerPolicy="no-referrer"
            onError={() => setBannerFailed(true)}
          />
        </div>
      )}

      <div className="p-4 sm:p-5">
      <header className="space-y-2.5">
        <div className="flex flex-wrap items-center gap-1.5">
          {isHappening ? (
            <Badge variant="danger" className="h-7">
              Happening now
            </Badge>
          ) : hasEnded ? (
            <Badge variant="neutral" className="h-7">
              Ended
            </Badge>
          ) : (
            <span className="inline-flex h-7 items-center gap-1.5 rounded-full bg-brand-subtle px-2.5 text-xs font-semibold text-brand-text">
              <CalendarDays className="size-3.5" aria-hidden />
              {isOpenWindow ? `Open till ${closesLabel(openUntilMs)}` : startLabel}
            </span>
          )}
          <Badge variant="neutral" className="h-7">
            {eventTypeLabel(event.eventType)}
          </Badge>
          <Badge variant="outline" className="h-7 max-w-full shrink" title={event.entryFee || "Free"}>
            <span className="truncate">{event.entryFee || "Free"}</span>
          </Badge>
          {Number.isFinite(goingCount) && goingCount > 0 && <GoingSticker count={goingCount} />}
        </div>
        <h1 className="text-3xl text-balance break-words text-fg sm:text-4xl">
          {event.title}
        </h1>
        <p className="text-base text-fg-muted">
          {event.tagline ? `${event.tagline} · ` : ""}
          {event.clubName}
          {event.institution?.slug && event.institution.slug !== "viewer-hub" && event.institution?.name && (
            <>
              {" · "}
              <Link
                href={`/college/${event.institution.slug}`}
                className="font-medium text-fg underline-offset-4 hover:underline"
              >
                {String(event.institution.name).split(",")[0]}
              </Link>
            </>
          )}
        </p>
        {points > 0 && !hasEnded && (event.isRegistered || (!regClosed && !hasStarted)) && (
          <div className="flex flex-wrap items-center gap-2 text-sm text-fg-muted">
            {event.isRegistered ? "You earn" : "Register to earn"}{" "}
            <LoopPointsSticker points={points} size="sm" />
          </div>
        )}
      </header>

      {!hasEnded && (
        <div
          className={
            "fixed inset-x-0 bottom-[calc(var(--nav-mobile-h)+env(safe-area-inset-bottom))] z-30 border-t border-border bg-surface px-4 py-2.5 " +
            "lg:static lg:z-auto lg:mt-5 lg:border-0 lg:bg-transparent lg:p-0"
          }
        >
          <div className="mx-auto flex max-w-3xl items-center gap-2">
            {event.isRegistered && !isCancelled ? (
              <>
                <p className="min-w-0 flex-1 truncate font-semibold text-verified-text">You're going</p>
                <Button asChild variant="outline">
                  <Link href="/events/my-tickets">
                    <Ticket aria-hidden /> My ticket
                  </Link>
                </Button>
              </>
            ) : regClosed ? (
              <Button disabled variant="secondary" className="min-w-0 flex-1 lg:flex-none">
                {isCancelled ? "Event cancelled" : "Registration closed"}
              </Button>
            ) : externalUrl ? (
              <Button asChild className="min-w-0 flex-1 lg:flex-none">
                <a href={externalUrl} target="_blank" rel="noopener noreferrer">
                  Apply on event site <ExternalLink aria-hidden />
                </a>
              </Button>
            ) : (
              <Button
                className="min-w-0 flex-1 lg:flex-none lg:px-8"
                onClick={() => {
                  haptics.medium();
                  setShowRegModal(true);
                }}
              >
                Register
              </Button>
            )}
            <Button
              variant="outline"
              size="icon"
              onClick={handleToggleReminder}
              loading={isTogglingReminder}
              selected={Boolean(event.reminderSet)}
              aria-pressed={Boolean(event.reminderSet)}
              aria-label={event.reminderSet ? "Reminder on" : "Remind me"}
              title={event.reminderSet ? "Reminder on" : "Remind me"}
            >
              {event.reminderSet ? <BellRing /> : <Bell />}
            </Button>
          </div>
          {/* Secondary action sits under the primary one, inside the same bar. */}
          {externalUrl && !event.isRegistered && !regClosed && !hasStarted && (
            <div className="mx-auto flex max-w-3xl justify-center lg:justify-start">
              <Button
                variant="link"
                size="sm"
                className="min-h-11 lg:px-0"
                onClick={() => {
                  haptics.medium();
                  setShowRegModal(true);
                }}
              >
                Or register on CampusLoop
              </Button>
            </div>
          )}
        </div>
      )}

      <div className="mt-4 border-t border-border">
        <EventFacts event={event} />
      </div>
      {!hasEnded && (
        <div className="flex flex-wrap items-center gap-x-3 border-t border-border pt-2 text-sm text-fg-muted">
            <span className="inline-flex items-center gap-1.5">
              <CalendarPlus className="size-4" aria-hidden /> Add to calendar:
            </span>
            <Button variant="link" size="sm" onClick={() => openGoogleCalendar(calendarEvent)} className="min-h-11">
              Google
            </Button>
            <Button
              variant="link"
              size="sm"
              onClick={() => downloadAppleCalendarIcs(calendarEvent)}
              className="min-h-11"
            >
              Apple (.ics)
            </Button>
          </div>
      )}

      </div>
      </article>

      {!hasEnded && now !== null && (
        <div className={cn(BOARD_INSET, "grid gap-3 py-1 sm:grid-cols-2")}>
          {!isLive && <CountdownSticker title="Starts in" target={event.startDate} />}
          {regClosesMs !== null &&
            regClosesMs > now &&
            (isLive ? externalUrl : regClosesMs < startMs) &&
            !event.isRegistered && (
              <CountdownSticker
                title="Registration closes in"
                target={event.registrationDeadline}
                variant={isLive ? "sticker" : "flat"}
                doneLabel="Registration closed"
              />
            )}
        </div>
      )}

      <EventPrizes event={event} />
      <EventAbout description={event.description} />
      <EventHost event={event} />
      <EventAttendees registrations={event.registrations} />
      <EventRelated related={relatedEvents} />
      </div>

      <EventRegisterDialog event={event} swrKey={swrKey} open={showRegModal} onOpenChange={setShowRegModal} />

      <BrandedQrModal
        isOpen={showQrModal}
        onClose={() => setShowQrModal(false)}
        title={event.title}
        subtitle={`${event.clubName} · ${event.venue || eventModeLabel(event.mode)}`}
        badgeText="Event"
        shortUrl={`https://campusloop.space/e/${event.slug || event.id}`}
        category="event"
      />
    </div>
  );
}

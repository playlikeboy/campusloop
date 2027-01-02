/* biome-ignore-all lint/suspicious/noExplicitAny: the event API returns an untyped payload */
"use client";

import { CalendarDays, ExternalLink, Gift, MapPin, School, Trophy, Users } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { MarkdownContent } from "@/features/articles/components/markdown-content";
import { Avatar, AvatarFallback, AvatarImage } from "@/ui/avatar";
import { Button } from "@/ui/button";
import { EmptyState } from "@/ui/empty-state";
import { cn, getAvatarUrl } from "@/lib/utils";
import { eventModeLabel } from "./event-card";
import { useViewerLocale } from "@/ui/hooks/use-viewer-locale";
import { eventLocale, formatDate, formatTime, isIndiaTimeZone, isMidnightInIndia } from "@/lib/dates/locale-format";

function Section({
  title,
  action,
  flush = false,
  children,
}: {
  title: string;
  action?: ReactNode;
  /** The content is a list of full-width rows. */
  flush?: boolean;
  children: ReactNode;
}) {
  return (
    <section className={cn("board-sheet", flush ? "overflow-clip" : "space-y-3 p-4 sm:p-5")}>
      <div className={cn("flex items-center justify-between gap-3", flush && "px-4 pt-4 pb-2 sm:px-5")}>
        <h2 className="font-display text-xl font-bold text-fg">{title}</h2>
        {action}
      </div>
      {children}
    </section>
  );
}

function Fact({
  icon: Icon,
  label,
  children,
}: {
  icon: typeof CalendarDays;
  label: string;
  children: ReactNode;
}) {
  return (
    <div className="flex items-start gap-3 py-3">
      <Icon className="mt-0.5 size-5 shrink-0 text-fg-muted" aria-hidden />
      <div className="min-w-0">
        <dt className="text-sm text-fg-muted">{label}</dt>
        <dd className="text-base font-medium text-fg">{children}</dd>
      </div>
    </div>
  );
}

/** Why the event page has nothing to show: gone, private, or a failed load worth retrying. */
export function EventUnavailable({ status, onRetry }: { status: number; onRetry: () => void }) {
  const seeAll = (
    <Button asChild>
      <Link href="/events">See all events</Link>
    </Button>
  );
  if (status === 404)
    return (
      <EmptyState
        icon={CalendarDays}
        title="We couldn't find this event"
        description="It may have been removed or the link is wrong."
        action={seeAll}
      />
    );
  if (status === 401 || status === 403)
    return (
      <EmptyState
        icon={School}
        title="This event is private"
        description="Only students from the host college can see it."
        action={seeAll}
      />
    );
  return (
    <EmptyState
      icon={CalendarDays}
      title="This event didn't load"
      description="Check your connection and try again."
      action={<Button onClick={onRetry}>Try again</Button>}
    />
  );
}

export function EventFacts({ event }: { event: any }) {
  const start = new Date(event.startDate);
  const end = new Date(event.endDate);
  // India time until hydrated, then the viewer's own zone and locale. A
  // date-only event keeps its India calendar day. Outside India the zone
  // name is shown, so "11:00 PM EST" is never mistaken for campus time.
  const viewer = useViewerLocale();
  const opts = eventLocale(start, viewer);
  const longDate = { weekday: "long", month: "long", year: true } as const;
  const date = formatDate(start, longDate, opts) ?? "Date to be announced";
  const multiDay = end.getTime() - start.getTime() > 24 * 60 * 60 * 1000;
  const endDate = formatDate(end, longDate, eventLocale(end, viewer)) ?? "";
  const withZone = !isIndiaTimeZone(opts.timeZone);
  const startTime = formatTime(start, opts) ?? "";
  const endTime = formatTime(end, multiDay ? eventLocale(end, viewer) : opts, { withZone }) ?? "";
  // A date-only event is stored as midnight to 23:59 in India: no clock time to show.
  const allDay = isMidnightInIndia(start) && isMidnightInIndia(end.getTime() + 60_000);
  const restricted =
    Array.isArray(event.eligibleInstitutionIds) && !event.eligibleInstitutionIds.includes("ALL");
  const meetingUrl =
    typeof event.meetingUrl === "string" && event.meetingUrl.startsWith("http") ? event.meetingUrl : null;
  const joinAs =
    event.participationType === "BOTH"
      ? "Solo or as a team"
      : event.participationType === "TEAM"
        ? `Teams of ${event.minTeamSize || 1} to ${event.maxTeamSize || 4}`
        : "Solo";

  return (
    <dl className="divide-y divide-border">
      <Fact icon={CalendarDays} label="When">
        {multiDay ? (
          <>
            {allDay ? date : `${date}, ${startTime}`}
            <span className="block text-sm font-normal text-fg-muted">
              to {allDay ? endDate : `${endDate}, ${endTime}`}
            </span>
          </>
        ) : (
          <>
            {date}
            {!allDay && (
              <span className="block text-sm font-normal tabular-nums text-fg-muted">
                {startTime} – {endTime}
              </span>
            )}
          </>
        )}
      </Fact>
      <Fact icon={MapPin} label="Where">
        {event.venue || eventModeLabel(event.mode)}
        {meetingUrl && (
          <a
            href={meetingUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="mt-0.5 flex min-h-11 items-center gap-1 text-sm font-semibold text-brand-text hover:underline"
          >
            Open event link <ExternalLink className="size-3.5" aria-hidden />
          </a>
        )}
      </Fact>
      <Fact icon={School} label="Who can join">
        {restricted ? "Students from selected colleges" : "Students from any college"}
      </Fact>
      <Fact icon={Users} label="Join as">
        {joinAs}
        {event.maxParticipants ? (
          <span className="block text-sm font-normal text-fg-muted">{event.maxParticipants} spots</span>
        ) : null}
      </Fact>
    </dl>
  );
}

export function EventPrizes({ event }: { event: any }) {
  const perks: string[] = Array.isArray(event.perks) ? event.perks : [];
  if (!event.prizesDescription && perks.length === 0) return null;
  return (
    <Section title="Prizes and perks">
      {event.prizesDescription && (
        <p className="flex items-start gap-2 text-base text-fg">
          <Trophy className="mt-0.5 size-5 shrink-0 text-fg-muted" aria-hidden />
          {event.prizesDescription}
        </p>
      )}
      {perks.length > 0 && (
        <ul className="flex flex-wrap gap-2">
          {perks.map((perk, idx) => (
            <li
              key={`${perk}-${idx}`}
              className="inline-flex items-center gap-1.5 rounded-full bg-surface-muted px-3 py-1.5 text-sm text-fg"
            >
              <Gift className="size-3.5 text-fg-muted" aria-hidden />
              {perk}
            </li>
          ))}
        </ul>
      )}
    </Section>
  );
}

export function EventAbout({ description }: { description?: string | null }) {
  if (!description?.trim()) return null;
  return (
    <Section title="About">
      <div className="max-w-[68ch] text-base leading-relaxed text-fg">
        <MarkdownContent content={description} />
      </div>
    </Section>
  );
}

export function EventHost({ event }: { event: any }) {
  const host = event.organizer;
  if (!host) return null;
  return (
    <Section title="Hosted by">
      <div className="flex items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          <Avatar className="size-11">
            <AvatarImage src={getAvatarUrl(host.avatarUrl, host.username)} alt="" />
            <AvatarFallback>{host.displayName?.[0] || "H"}</AvatarFallback>
          </Avatar>
          <div className="min-w-0">
            <p className="truncate font-semibold text-fg">{host.displayName}</p>
            <p className="truncate text-sm text-fg-muted">
              @{host.username} · {event.clubName}
            </p>
          </div>
        </div>
        <Button asChild variant="outline" size="sm">
          <Link href={`/@${host.username}`}>View profile</Link>
        </Button>
      </div>
    </Section>
  );
}

export function EventAttendees({ registrations }: { registrations?: any[] }) {
  if (!registrations?.length) return null;
  return (
    <Section title={`Going (${registrations.length})`}>
      <ul className="flex flex-wrap gap-2">
        {registrations.slice(0, 18).map((r) => (
          <li key={r.id}>
            <Link
              href={`/@${r.profile?.username}`}
              className="flex min-h-11 items-center gap-2 rounded-full border border-border bg-surface py-1.5 pr-3 pl-1.5 text-sm transition-ui hover:bg-surface-muted"
            >
              <Avatar className="size-7">
                <AvatarImage src={getAvatarUrl(r.profile?.avatarUrl, r.profile?.username)} alt="" />
                <AvatarFallback className="text-xs">{r.profile?.displayName?.[0] || "S"}</AvatarFallback>
              </Avatar>
              <span className="font-medium text-fg">@{r.profile?.username}</span>
            </Link>
          </li>
        ))}
      </ul>
    </Section>
  );
}

export function EventRelated({ related }: { related: any[] }) {
  const viewer = useViewerLocale();
  if (!related.length) return null;
  return (
    <Section
      title="More like this"
      flush
      action={
        <Button asChild variant="link" size="sm">
          <Link href="/events">See all</Link>
        </Button>
      }
    >
      <ul className="divide-y divide-border border-t border-border">
        {related.map((rel) => (
          <li key={rel.id}>
            <Link
              href={`/events/${rel.slug || rel.id}`}
              className="flex items-center justify-between gap-3 px-4 py-3 transition-ui hover:bg-surface-muted sm:px-5"
            >
              <span className="min-w-0 flex-1">
                <span className="line-clamp-2 font-semibold leading-snug break-words text-fg">{rel.title}</span>
                <span className="mt-0.5 block truncate text-sm text-fg-muted">
                  {[rel.clubName, eventModeLabel(rel.mode), rel.entryFee || "Free"].filter(Boolean).join(" · ")}
                </span>
              </span>
              <span className="shrink-0 rounded-full bg-brand-subtle px-2.5 py-1 text-xs font-semibold tabular-nums text-brand-text">
                {formatDate(rel.startDate, {}, eventLocale(rel.startDate, viewer))}
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </Section>
  );
}

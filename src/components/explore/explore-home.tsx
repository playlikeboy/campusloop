"use client";

import {
  ArrowRight,
  ArrowUp,
  BookOpen,
  ChevronRight,
  MapPin,
  MessageCircle,
  Monitor,
  VenetianMask,
} from "lucide-react";
import Link from "next/link";
import useSWR from "swr";
import { FollowButton } from "@/components/profile/follow-button";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { AiBadge } from "@/components/ui/ai-badge";
import { Button } from "@/components/ui/button";
import { ScrollRail } from "@/components/ui/scroll-rail";
import { Skeleton } from "@/components/ui/skeleton";
import { ROUTES } from "@/constants/navigation";
import { useFollowingIds } from "@/hooks/use-following-ids";
import { fetcher } from "@/lib/api";
import { plural, shortAgo } from "@/lib/explore/ranking";
import type { ExploreEvent, ExploreHome as ExploreHomeData, ExplorePost } from "@/lib/explore/types";
import type { RecommendedUser } from "@/lib/recommendations/recommended-users";
import { useViewerLocale } from "@/hooks/use-viewer-locale";
import { dateTileParts, eventLocale, formatDate, formatTime, isMidnightInIndia, type LocaleOptions } from "@/lib/locale-format";
import { cn, getAvatarUrl } from "@/lib/utils";

/* ─────────────────────────── shared pieces ─────────────────────────── */

const FOCUS = "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

/** Full-bleed horizontal rail on phones: cards run to the screen edge and snap. */
const RAIL =
  "-mx-[var(--gutter)] snap-x snap-mandatory items-stretch gap-3 px-[var(--gutter)] scroll-px-[var(--gutter)] pb-1";

function Section({
  id,
  title,
  href,
  linkLabel = "See all",
  className,
  children,
}: {
  id: string;
  title: string;
  href?: string;
  linkLabel?: string;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <section aria-labelledby={id} className={cn("min-w-0 space-y-3", className)}>
      <div className="flex min-h-11 items-center justify-between gap-3">
        <h2 id={id} className="font-display text-lg leading-tight font-extrabold tracking-tight text-fg">
          {title}
        </h2>
        {href && (
          <Link
            href={href}
            className={cn(
              "-mr-2 inline-flex min-h-11 shrink-0 items-center gap-1 rounded-full px-2 text-sm font-semibold text-brand-text transition-ui hover:text-brand-hover",
              FOCUS
            )}
          >
            {linkLabel}
            <ChevronRight className="size-4" aria-hidden="true" />
          </Link>
        )}
      </div>
      {children}
    </section>
  );
}

function CountPill({ icon: Icon, n, label }: { icon: typeof ArrowUp; n: number; label: string }) {
  return (
    <span className="inline-flex items-center gap-1 tabular-nums" aria-label={`${n} ${label}`}>
      <Icon className="size-3.5" aria-hidden="true" />
      {n}
    </span>
  );
}

/**
 * "Sat, 7:00 PM" in the viewer's zone and locale (India time until hydrated).
 * Date-only events are stored at midnight IST: show just the weekday, not
 * "12:00 am", and keep their India calendar day.
 */
function eventWhen(start: Date, viewer: LocaleOptions): string {
  if (isMidnightInIndia(start)) {
    return formatDate(start, { weekday: "short" }, eventLocale(start, viewer))?.split(",")[0] ?? "";
  }
  const weekday = formatDate(start, { weekday: "short" }, viewer)?.split(",")[0] ?? "";
  return `${weekday}, ${formatTime(start, viewer) ?? ""}`;
}

/* ─────────────────────────── sections ─────────────────────────── */

function WeekLine({ data }: { data: ExploreHomeData }) {
  const { week, scope } = data;
  const parts =
    scope === "CAMPUS"
      ? [plural(week.students, "student"), `${plural(week.posts, "post")} this week`, plural(week.upcomingEvents, "event") + " ahead"]
      : [`${plural(week.posts, "post")} this week`, `${plural(week.students, "new student")}`, plural(week.upcomingEvents, "event") + " ahead"];
  if (week.onlineNow) parts.push(`${week.onlineNow} online now`);
  return (
    <p className="text-sm text-fg-muted tabular-nums">
      {scope === "INDIA" && <span className="font-semibold text-fg">Across CampusLoop: </span>}
      {parts.map((p, i) => (
        <span key={p} className="whitespace-nowrap">
          {i > 0 && <span aria-hidden="true"> · </span>}
          {p}
        </span>
      ))}
    </p>
  );
}

function TagRail({ tags }: { tags: ExploreHomeData["tags"] }) {
  if (!tags.length) return null;
  return (
    <ScrollRail as="nav" aria-label="Trending tags" className="-mx-[var(--gutter)] px-[var(--gutter)] scroll-px-[var(--gutter)]">
      {tags.map((t) => (
        <Link
          key={t.tag}
          href={`/hashtag/${encodeURIComponent(t.tag)}`}
          className={cn(
            "inline-flex h-10 shrink-0 items-center gap-2 rounded-full bg-surface-muted px-4 text-sm font-semibold text-fg transition-ui hover:bg-surface-sunken pointer-coarse:h-11",
            FOCUS
          )}
        >
          #{t.tag}
          <span className="rounded-full bg-surface px-1.5 text-xs font-semibold text-fg-muted tabular-nums">{t.count}</span>
        </Link>
      ))}
    </ScrollRail>
  );
}

function PostRow({ post }: { post: ExplorePost }) {
  return (
    <li>
      <Link href={`/post/${post.id}`} className={cn("flex gap-3 px-4 py-3.5 transition-ui hover:bg-surface-muted", FOCUS)}>
        {post.author ? (
          <Avatar className="size-9 shrink-0">
            <AvatarImage src={getAvatarUrl(post.author.avatarUrl, post.author.username)} alt="" />
            <AvatarFallback className="text-xs font-semibold">{post.authorLabel.slice(0, 1)}</AvatarFallback>
          </Avatar>
        ) : (
          <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-surface-muted text-fg-muted">
            <VenetianMask className="size-4" aria-hidden="true" />
          </span>
        )}
        <span className="min-w-0 flex-1">
          <span className="flex min-w-0 items-center gap-1.5 text-xs text-fg-muted">
            <span className="truncate font-semibold text-fg">{post.authorLabel}</span>
            {post.collegeName && <span className="truncate">· {post.collegeName}</span>}
            <span className="shrink-0">· {shortAgo(post.createdAt)}</span>
          </span>
          <span className="mt-0.5 line-clamp-2 text-[0.9375rem] leading-snug text-fg">{post.snippet}</span>
          <span className="mt-1.5 flex items-center gap-4 text-xs font-medium text-fg-muted">
            <CountPill icon={ArrowUp} n={post.votes} label="upvotes" />
            <CountPill icon={MessageCircle} n={post.comments} label="comments" />
          </span>
        </span>
      </Link>
    </li>
  );
}

function HotPosts({ data }: { data: ExploreHomeData }) {
  if (!data.hotPosts.length) return null;
  const title = data.scope === "CAMPUS" && data.viewer.collegeShortName ? `Hot at ${data.viewer.collegeShortName}` : "Hot this week";
  return (
    <Section id="explore-hot" title={title} href={ROUTES.home} linkLabel="Feed">
      <ul className="-mx-[var(--gutter)] divide-y divide-border border-y border-border sm:mx-0 sm:overflow-hidden sm:rounded-lg sm:border">
        {data.hotPosts.map((p) => (
          <PostRow key={p.id} post={p} />
        ))}
      </ul>
    </Section>
  );
}

function EventCard({ event }: { event: ExploreEvent }) {
  const start = new Date(event.startDate);
  const end = new Date(event.endDate);
  const viewer = useViewerLocale();
  // A contest that began weeks ago is still open: show the day it ends, not a date in the past.
  const isUnderway = start.getTime() < Date.parse(event.listedAt);
  const tile = dateTileParts(isUnderway ? end : start, eventLocale(isUnderway ? end : start, viewer));
  return (
    <Link
      href={`/events/${event.slug || event.id}`}
      className={cn(
        "group flex w-[72vw] max-w-72 shrink-0 snap-start flex-col overflow-hidden rounded-lg border border-border bg-surface transition-ui hover:border-border-strong sm:w-64",
        FOCUS
      )}
    >
      <span className="relative block aspect-[16/9] overflow-hidden bg-surface-muted">
        {event.bannerUrl ? (
          // eslint-disable-next-line @next/next/no-img-element -- remote banners from many hosts
          <img src={event.bannerUrl} alt="" loading="lazy" decoding="async" className="size-full object-cover" />
        ) : (
          <span className="flex size-full items-center justify-center font-display text-3xl font-extrabold tracking-tight text-fg-subtle">
            {event.clubName.slice(0, 2).toUpperCase()}
          </span>
        )}
        <span className="absolute top-2 left-2 flex min-w-12 flex-col items-center rounded-md bg-surface px-2 py-1 leading-none shadow-sm">
          {isUnderway && <span className="text-[0.6875rem] font-semibold text-fg-muted">Ends</span>}
          <span className="text-[0.6875rem] font-semibold text-fg-muted uppercase">{tile?.month}</span>
          <span className="font-display text-lg font-extrabold tabular-nums text-fg">{tile?.day}</span>
        </span>
      </span>
      <span className="flex flex-1 flex-col gap-1 p-3">
        <span className="line-clamp-2 text-sm leading-snug font-semibold text-fg">{event.title}</span>
        <span className="truncate text-xs text-fg-muted">{event.clubName}</span>
        <span className="mt-auto flex items-center gap-1.5 pt-1 text-xs text-fg-muted">
          {event.mode === "ONLINE" ? (
            <Monitor className="size-3.5 shrink-0" aria-hidden="true" />
          ) : (
            <MapPin className="size-3.5 shrink-0" aria-hidden="true" />
          )}
          <span className="truncate">{event.mode === "ONLINE" ? "Online" : event.venue || "Venue soon"}</span>
          <span className="ml-auto shrink-0 tabular-nums">{isUnderway ? "On now" : eventWhen(start, viewer)}</span>
        </span>
        {event.atYourCollege && (
          <span className="mt-1 inline-flex w-fit items-center rounded-full bg-surface-muted px-2 py-0.5 text-[0.6875rem] font-semibold text-fg-muted">
            At your college
          </span>
        )}
      </span>
    </Link>
  );
}

function Events({ data }: { data: ExploreHomeData }) {
  if (!data.events.length) return null;
  return (
    <Section id="explore-events" title="Upcoming events" href={ROUTES.events}>
      <ScrollRail aria-label="Upcoming events" className={RAIL}>
        {data.events.map((e) => (
          <EventCard key={e.id} event={e} />
        ))}
      </ScrollRail>
    </Section>
  );
}

function PeopleRail({ collegeShortName }: { collegeShortName: string | null }) {
  const { data, isLoading } = useSWR<{ users: RecommendedUser[] }>("/api/profile/recommended?scope=CAMPUS&limit=10", fetcher, {
    dedupingInterval: 60_000,
    revalidateOnFocus: false,
  });
  const following = useFollowingIds(true);
  const users = data?.users ?? [];
  if (!isLoading && users.length === 0) return null;

  return (
    <Section id="explore-people" title={collegeShortName ? `People at ${collegeShortName}` : "People you may know"}>
      <ScrollRail aria-label="People you may know" className={RAIL}>
        {isLoading && !data
          ? Array.from({ length: 3 }).map((_, i) => <Skeleton key={i} className="h-52 w-40 shrink-0 rounded-lg" />)
          : users.map((u) => {
              const isFollowing = following.isFollowing(u.id);
              return (
                <div
                  key={u.id}
                  className="flex w-40 shrink-0 snap-start flex-col items-center rounded-lg border border-border bg-surface p-3 text-center"
                >
                  <Link href={`/@${u.username}`} className={cn("flex w-full min-w-0 flex-col items-center rounded-md", FOCUS)}>
                    <Avatar className="size-16">
                      <AvatarImage src={getAvatarUrl(u.avatarUrl, u.username)} alt="" />
                      <AvatarFallback className="font-semibold">{u.displayName.slice(0, 1)}</AvatarFallback>
                    </Avatar>
                    <span className="mt-2 flex max-w-full items-center gap-1">
                      <span className="truncate text-sm font-semibold text-fg">{u.displayName}</span>
                      <AiBadge user={u} size="xs" />
                    </span>
                    <span className="max-w-full truncate text-xs text-fg-muted">
                      {[u.branch, u.year ? `Year ${u.year}` : null].filter(Boolean).join(" · ") || `@${u.username}`}
                    </span>
                  </Link>
                  <span className="mt-1 mb-3 text-[0.6875rem] font-semibold text-fg-subtle">{u.matchReason}</span>
                  <FollowButton
                    key={String(isFollowing)}
                    username={u.username}
                    displayName={u.displayName}
                    initialIsFollowing={isFollowing}
                    size="sm"
                    className="mt-auto w-full"
                    onChange={(next) => void following.setFollowing(u.id, next)}
                  />
                </div>
              );
            })}
      </ScrollRail>
    </Section>
  );
}

function Confessions({ data }: { data: ExploreHomeData }) {
  const campus = data.confessionsScope === "CAMPUS";
  return (
    <Section id="explore-confessions" title={campus ? "Campus confessions" : "Confessions this week"} href={ROUTES.confessions}>
      {data.confessions.length === 0 ? (
        <Link
          href={ROUTES.confessions}
          className={cn(
            "flex items-center gap-3 rounded-lg border border-dashed border-border-strong p-4 transition-ui hover:bg-surface-muted",
            FOCUS
          )}
        >
          <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-surface-muted text-fg-muted">
            <VenetianMask className="size-5" aria-hidden="true" />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-sm font-semibold text-fg">Quiet week so far</span>
            <span className="block text-sm text-fg-muted">Say what you can&rsquo;t say out loud. Your name is never shown.</span>
          </span>
          <ArrowRight className="size-4 shrink-0 text-fg-subtle" aria-hidden="true" />
        </Link>
      ) : (
        <ul className="grid gap-3">
          {data.confessions.map((c) => (
            <li key={c.id}>
              <Link
                href={`/post/${c.id}`}
                className={cn("block rounded-lg bg-surface-muted p-4 transition-ui hover:bg-surface-sunken", FOCUS)}
              >
                <span className="line-clamp-4 text-[0.9375rem] leading-relaxed text-fg">{c.snippet}</span>
                <span className="mt-3 flex items-center gap-4 text-xs font-medium text-fg-muted">
                  <span className="inline-flex items-center gap-1.5 font-semibold">
                    <VenetianMask className="size-3.5" aria-hidden="true" />
                    Anonymous
                  </span>
                  <span>{shortAgo(c.createdAt)}</span>
                  <span className="ml-auto flex items-center gap-4">
                    <CountPill icon={ArrowUp} n={c.votes} label="upvotes" />
                    <CountPill icon={MessageCircle} n={c.comments} label="comments" />
                  </span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </Section>
  );
}

function Communities({ data }: { data: ExploreHomeData }) {
  if (!data.communities.length) return null;
  return (
    <Section id="explore-communities" title="Communities to join" href={ROUTES.communities}>
      <ul className="divide-y divide-border">
        {data.communities.slice(0, 5).map((c) => (
          <li key={c.id}>
            <Link
              href={`/communities/${c.slug || c.id}`}
              className={cn("-mx-2 flex items-center gap-3 rounded-md px-2 py-2.5 transition-ui hover:bg-surface-muted", FOCUS)}
            >
              <Avatar className="size-10 shrink-0 rounded-md">
                {c.avatarUrl && <AvatarImage src={c.avatarUrl} alt="" />}
                <AvatarFallback className="rounded-md font-semibold">{c.name.slice(0, 1)}</AvatarFallback>
              </Avatar>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-semibold text-fg">{c.name}</span>
                <span className="block truncate text-xs text-fg-muted tabular-nums">
                  {[c.category, c.members ? plural(c.members, "member") : null, c.postsThisWeek ? `${plural(c.postsThisWeek, "post")} this week` : null]
                    .filter(Boolean)
                    .join(" · ")}
                </span>
              </span>
              <ChevronRight className="size-4 shrink-0 text-fg-subtle" aria-hidden="true" />
            </Link>
          </li>
        ))}
      </ul>
    </Section>
  );
}

const RESOURCE_LABEL: Record<string, string> = {
  NOTES: "Notes",
  PYQ: "PYQ",
  LAB_MANUAL: "Lab manual",
  CHEAT_SHEET: "Cheat sheet",
  BOOK: "Book",
  PPT: "Slides",
  MODULE: "Module",
};

function Study({ data }: { data: ExploreHomeData }) {
  if (!data.study.length) return null;
  const branch = data.viewer.branch;
  return (
    <Section id="explore-study" title={branch ? "New study material for you" : "New study material"} href={ROUTES.academics}>
      <ul className="divide-y divide-border">
        {data.study.map((s) => (
          <li key={s.id}>
            <Link
              href={`/academics/study-material/${s.id}`}
              className={cn("-mx-2 flex items-center gap-3 rounded-md px-2 py-2.5 transition-ui hover:bg-surface-muted", FOCUS)}
            >
              <span className="flex size-10 shrink-0 items-center justify-center rounded-md bg-surface-muted text-fg-muted">
                <BookOpen className="size-4" aria-hidden="true" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-semibold text-fg">{s.subjectName || s.title}</span>
                <span className="block truncate text-xs text-fg-muted">
                  {[RESOURCE_LABEL[s.resourceType] ?? s.resourceType, s.subjectCode, `Sem ${s.semester}`, s.branch !== "All" ? s.branch : null]
                    .filter(Boolean)
                    .join(" · ")}
                </span>
              </span>
              <span className="shrink-0 text-xs text-fg-subtle tabular-nums">{shortAgo(s.createdAt)}</span>
            </Link>
          </li>
        ))}
      </ul>
    </Section>
  );
}

function Colleges({ data }: { data: ExploreHomeData }) {
  if (!data.colleges.length) return null;
  return (
    <Section id="explore-colleges" title="Busiest colleges this week" href={ROUTES.colleges}>
      <ol className="divide-y divide-border">
        {data.colleges.map((c, i) => (
          <li key={c.id}>
            <Link
              href={`/colleges/${c.slug}`}
              className={cn("-mx-2 flex items-center gap-3 rounded-md px-2 py-2.5 transition-ui hover:bg-surface-muted", FOCUS)}
            >
              <span className="w-5 shrink-0 text-center font-display text-base font-extrabold text-fg-subtle tabular-nums">{i + 1}</span>
              <Avatar className="size-9 shrink-0 rounded-md">
                {c.logoUrl && <AvatarImage src={c.logoUrl} alt="" />}
                <AvatarFallback className="rounded-md text-xs font-semibold">{c.name.slice(0, 1)}</AvatarFallback>
              </Avatar>
              <span className="min-w-0 flex-1 truncate text-sm font-semibold text-fg">{c.name}</span>
              <span className="shrink-0 text-xs text-fg-muted tabular-nums">{plural(c.postsThisWeek, "post")}</span>
            </Link>
          </li>
        ))}
      </ol>
    </Section>
  );
}

function Games({ data }: { data: ExploreHomeData }) {
  if (!data.games.length) return null;
  return (
    <Section id="explore-games" title="Play a quick game" href="/play/games">
      <ScrollRail aria-label="Games" className={RAIL}>
        {data.games.map((g) => (
          <Link
            key={g.slug}
            href={`/play/games/${g.slug}`}
            className={cn("group w-36 shrink-0 snap-start sm:w-40", FOCUS, "rounded-md")}
          >
            <span className="block aspect-[4/3] overflow-hidden rounded-md bg-surface-muted">
              {/* eslint-disable-next-line @next/next/no-img-element -- thumbnails from the game feed CDN */}
              <img
                src={g.thumb}
                alt=""
                loading="lazy"
                decoding="async"
                className="size-full object-cover transition-ui group-hover:scale-105"
              />
            </span>
            <span className="mt-1.5 block truncate text-sm font-semibold text-fg">{g.title}</span>
            <span className="block truncate text-xs text-fg-muted">{g.categoryName}</span>
          </Link>
        ))}
      </ScrollRail>
    </Section>
  );
}

function SignedOutIntro() {
  return (
    <div className="flex flex-col gap-3 rounded-lg border border-border bg-surface p-4 sm:flex-row sm:items-center">
      <div className="min-w-0 flex-1">
        <p className="font-display text-lg leading-tight font-extrabold tracking-tight text-fg">Your college is on CampusLoop</p>
        <p className="mt-1 text-sm text-fg-muted">Sign in to see what&rsquo;s happening on your campus and who you might know.</p>
      </div>
      <Button asChild className="sm:shrink-0">
        <Link href="/sign-in?returnTo=%2Fexplore">Sign in</Link>
      </Button>
    </div>
  );
}

/* ─────────────────────────── page ─────────────────────────── */

export function ExploreHome({ data }: { data: ExploreHomeData }) {
  const signedIn = data.viewer.signedIn;
  return (
    <div className="space-y-8">
      <div className="space-y-4">
        <WeekLine data={data} />
        <TagRail tags={data.tags} />
      </div>
      {!signedIn && <SignedOutIntro />}
      <Events data={data} />
      <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_20rem] lg:gap-10">
        <div className="min-w-0 space-y-8">
          <HotPosts data={data} />
          {signedIn && <PeopleRail collegeShortName={data.scope === "CAMPUS" ? data.viewer.collegeShortName : null} />}
          <Confessions data={data} />
          <Study data={data} />
        </div>
        <div className="min-w-0 space-y-8">
          <Communities data={data} />
          <Colleges data={data} />
        </div>
      </div>
      <Games data={data} />
    </div>
  );
}

/** Mirrors ExploreHome's layout so nothing jumps when data lands. */
export function ExploreHomeSkeleton() {
  return (
    <div className="space-y-8" aria-hidden="true">
      <div className="space-y-4">
        <Skeleton className="h-5 w-4/5 max-w-md rounded-sm" />
        <div className="flex gap-2 overflow-hidden">
          {[88, 120, 96, 110, 90].map((w) => (
            <Skeleton key={w} className="h-10 shrink-0 rounded-full" style={{ width: w }} />
          ))}
        </div>
      </div>
      <div className="space-y-3">
        <Skeleton className="h-6 w-44 rounded-sm" />
        <div className="flex gap-3 overflow-hidden">
          {[0, 1, 2, 3].map((i) => (
            <Skeleton key={i} className="h-60 w-[72vw] max-w-72 shrink-0 rounded-lg sm:w-64" />
          ))}
        </div>
      </div>
      <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_20rem] lg:gap-10">
        <div className="space-y-3">
          <Skeleton className="h-6 w-40 rounded-sm" />
          {[0, 1, 2].map((i) => (
            <div key={i} className="flex gap-3 py-2">
              <Skeleton className="size-9 shrink-0 rounded-full" />
              <div className="flex-1 space-y-2">
                <Skeleton className="h-3 w-1/3 rounded-sm" />
                <Skeleton className="h-4 w-full rounded-sm" />
                <Skeleton className="h-4 w-2/3 rounded-sm" />
              </div>
            </div>
          ))}
        </div>
        <div className="hidden space-y-3 lg:block">
          <Skeleton className="h-6 w-48 rounded-sm" />
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="flex items-center gap-3 py-1.5">
              <Skeleton className="size-10 shrink-0 rounded-md" />
              <div className="flex-1 space-y-2">
                <Skeleton className="h-3.5 w-2/3 rounded-sm" />
                <Skeleton className="h-3 w-1/2 rounded-sm" />
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

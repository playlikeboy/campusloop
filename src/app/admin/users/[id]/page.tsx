import {
  ArrowLeft,
  Bell,
  Bot,
  ExternalLink,
  FileText,
  Flag,
  Gift,
  LogIn,
  type LucideIcon,
  MessageSquare,
  ScrollText,
  ShieldAlert,
  Sparkles,
  UserPlus,
} from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Badge } from "@/components/ui/badge";
import { privateMetadata } from "@/lib/seo";
import { cn, initialOf } from "@/lib/utils";
import { resolveAdminSession } from "../../_lib/guard";
import { UserActions } from "./user-actions";
import { getUserDetail, getUserEventCounts, getUserTimeline, type TimelineKind } from "./detail-query";

export const metadata: Metadata = privateMetadata("Member");
export const dynamic = "force-dynamic";

const ID_RE = /^[A-Za-z0-9_-]{1,64}$/;
const dt = new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "Asia/Kolkata" });
const d = (iso: string | null) => (iso ? dt.format(new Date(iso)) : "never");

const KIND: Record<TimelineKind, { icon: LucideIcon; tone: string }> = {
  signup: { icon: UserPlus, tone: "text-success" },
  post: { icon: FileText, tone: "text-brand-text" },
  comment: { icon: MessageSquare, tone: "text-brand-text" },
  report_by: { icon: Flag, tone: "text-fg-muted" },
  report_against: { icon: ShieldAlert, tone: "text-danger" },
  admin: { icon: ScrollText, tone: "text-warning" },
  points: { icon: Gift, tone: "text-reward-text" },
  invite: { icon: UserPlus, tone: "text-success" },
  engagement: { icon: Bell, tone: "text-fg-muted" },
};

export default async function AdminUserDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!ID_RE.test(id)) notFound();
  const { db, profile: admin } = await resolveAdminSession();
  const [u, timeline, events] = await Promise.all([
    getUserDetail(db, id),
    getUserTimeline(db, id).catch(() => null),
    getUserEventCounts(db, id).catch(() => []),
  ]);
  if (!u) notFound();

  const facts: [string, string][] = [
    ["Joined", d(u.createdAt)],
    ["Last seen", d(u.lastSeenAt)],
    ["College", u.college],
    ["Course", [u.course, u.branch, u.year ? `year ${u.year}` : null].filter(Boolean).join(" · ") || "not set"],
    ["Verification", u.verified ? `${u.verificationMethod ?? "verified"} · ${d(u.verifiedAt)}` : "not verified"],
    ["Onboarding", u.onboarded ? "done" : "not finished"],
    ["Invited by", u.invitedBy ? `@${u.invitedBy}` : "nobody (direct)"],
    ["Location", u.location ?? "unknown"],
  ];
  const stats: [string, number][] = [
    ["Loop Points", u.points],
    ["Posts", u.counts.posts],
    ["Comments", u.counts.comments],
    ["Messages", u.counts.messages],
    ["Followers", u.counts.followers],
    ["Following", u.counts.following],
    ["Invited", u.counts.invited],
    ["Reports by", u.counts.reportsBy],
    ["Reports against", u.counts.reportsAgainst],
  ];

  return (
    <div className="space-y-5">
      <Link href="/admin/users" className="inline-flex min-h-10 items-center gap-1 text-sm text-fg-muted hover:text-fg">
        <ArrowLeft className="size-4" aria-hidden /> Members
      </Link>

      <header className="flex flex-col gap-4 border-b border-border pb-5 sm:flex-row sm:items-start sm:justify-between">
        <div className="flex min-w-0 items-start gap-3">
          {u.avatarUrl ? (
            // biome-ignore lint/performance/noImgElement: avatar from many hosts
            <img src={u.avatarUrl} alt="" className="size-14 shrink-0 rounded-full object-cover" />
          ) : (
            <span className="flex size-14 shrink-0 items-center justify-center rounded-full bg-surface-muted text-lg font-semibold text-fg-muted">
              {initialOf(u.displayName, "?")}
            </span>
          )}
          <div className="min-w-0">
            <h1 className="truncate text-2xl text-fg">{u.displayName}</h1>
            <p className="truncate text-sm text-fg-muted">
              @{u.username}
              {u.email ? ` · ${u.email}` : " · no email"}
            </p>
            <div className="mt-2 flex flex-wrap gap-1">
              {u.status === "BANNED" ? <Badge variant="danger">Banned</Badge> : null}
              {u.status === "SUSPENDED" ? (
                <Badge variant="warning">Suspended{u.sanction?.suspendedUntil ? ` until ${d(u.sanction.suspendedUntil)}` : ""}</Badge>
              ) : null}
              {u.sanction?.shadowLimited ? <Badge variant="warning">Shadow-limited</Badge> : null}
              {u.role !== "STUDENT" ? <Badge variant="brand">{u.role.toLowerCase()}</Badge> : null}
              {u.verified ? <Badge variant="verified">Verified</Badge> : <Badge variant="neutral">Unverified</Badge>}
              {u.isSeeded ? <Badge variant="outline">Seeded</Badge> : null}
              {u.isAi ? (
                <Badge variant="outline">
                  <Bot className="size-3" aria-hidden /> AI
                </Badge>
              ) : null}
            </div>
            {u.sanction?.reason && u.status !== "ACTIVE" ? <p className="mt-2 text-xs text-fg-muted">Reason: {u.sanction.reason}</p> : null}
          </div>
        </div>
        <a
          href={`/${u.username}`}
          target="_blank"
          rel="noreferrer"
          className="inline-flex h-10 shrink-0 items-center gap-1.5 self-start rounded-md border border-border px-3 text-sm text-fg hover:bg-surface-muted"
        >
          Public profile <ExternalLink className="size-3.5" aria-hidden />
        </a>
      </header>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <div className="min-w-0 space-y-5">
          <ul className="grid grid-cols-3 gap-2 sm:grid-cols-5" aria-label="Numbers">
            {stats.map(([k, v]) => (
              <li key={k} className="rounded-lg border border-border bg-surface p-2.5">
                <p className="truncate text-xs text-fg-muted">{k}</p>
                <p className="text-lg font-semibold text-fg">{v.toLocaleString("en-IN")}</p>
              </li>
            ))}
          </ul>

          <section className="rounded-lg border border-border bg-surface p-4" aria-labelledby="u-profile">
            <h2 id="u-profile" className="mb-3 font-sans text-base font-semibold text-fg">
              Profile
            </h2>
            <dl className="grid grid-cols-1 gap-x-6 gap-y-2 text-sm sm:grid-cols-2">
              {facts.map(([k, v]) => (
                <div key={k} className="flex min-w-0 justify-between gap-3 border-b border-border pb-1.5">
                  <dt className="shrink-0 text-fg-muted">{k}</dt>
                  <dd className="min-w-0 truncate text-right text-fg" title={v}>
                    {v}
                  </dd>
                </div>
              ))}
            </dl>
            {u.bio ? <p className="mt-3 text-sm text-fg-muted">{u.bio}</p> : null}
          </section>

          <section className="rounded-lg border border-border bg-surface p-4" aria-labelledby="u-timeline">
            <h2 id="u-timeline" className="mb-3 font-sans text-base font-semibold text-fg">
              Activity timeline
            </h2>
            {timeline === null ? (
              <p className="text-sm text-danger">Could not load the timeline. Reload to try again.</p>
            ) : timeline.length === 0 ? (
              <p className="text-sm text-fg-muted">Nothing yet.</p>
            ) : (
              <ol className="relative space-y-3 border-l border-border pl-5">
                {timeline.map((t, i) => {
                  const k = KIND[t.kind] ?? KIND.engagement;
                  const Icon = k.icon;
                  const inner = (
                    <>
                      <p className="text-sm font-medium text-fg">{t.title}</p>
                      {t.detail ? <p className="line-clamp-2 text-xs text-fg-muted">{t.detail}</p> : null}
                      <p className="text-xs text-fg-subtle">{d(t.at)}</p>
                    </>
                  );
                  return (
                    <li key={`${t.kind}-${t.at}-${i}`} className="relative">
                      <span className="absolute top-0.5 -left-[1.95rem] flex size-6 items-center justify-center rounded-full border border-border bg-surface">
                        <Icon className={cn("size-3.5", k.tone)} aria-hidden />
                      </span>
                      {t.href ? (
                        <Link href={t.href} className="block rounded-sm hover:bg-surface-muted">
                          {inner}
                        </Link>
                      ) : (
                        inner
                      )}
                    </li>
                  );
                })}
              </ol>
            )}
          </section>
        </div>

        <aside className="min-w-0 space-y-5">
          <UserActions
            user={{
              id: u.id,
              username: u.username,
              displayName: u.displayName,
              email: u.email,
              status: u.status,
              role: u.role,
              verified: u.verified,
              shadowLimited: u.sanction?.shadowLimited ?? false,
              points: u.points,
              collegeId: u.collegeId,
              college: u.college,
              hasAvatar: Boolean(u.avatarUrl),
              isSelf: u.id === admin?.id,
            }}
          />

          <section className="rounded-lg border border-border bg-surface p-4" aria-labelledby="u-reach">
            <h2 id="u-reach" className="mb-3 font-sans text-base font-semibold text-fg">
              Devices and email
            </h2>
            <dl className="space-y-1.5 text-sm">
              <Row k="Web push" v={u.devices.webPush ? `${u.devices.webPush} browser${u.devices.webPush === 1 ? "" : "s"}${u.devices.webPushFailing ? `, ${u.devices.webPushFailing} failing` : ""}` : "off"} />
              <Row k="Android app" v={u.devices.expo ? `${u.devices.expo} install${u.devices.expo === 1 ? "" : "s"} · ${d(u.devices.lastExpoSeen)}` : "not installed"} />
              <Row k="Telegram" v={u.devices.telegram ?? "not linked"} />
              <Row k="Email" v={!u.email_.hasEmail ? "no address" : u.email_.unsubscribed ? `unsubscribed ${d(u.email_.unsubscribedAt)}` : "subscribed"} />
              <Row k="Campaign emails" v={`${u.email_.sent} sent${u.email_.failed ? `, ${u.email_.failed} failed` : ""}`} />
              <Row k="Last email" v={d(u.email_.lastSentAt)} />
            </dl>
          </section>

          <section className="rounded-lg border border-border bg-surface p-4" aria-labelledby="u-events">
            <h2 id="u-events" className="mb-1 flex items-center gap-2 font-sans text-base font-semibold text-fg">
              <LogIn className="size-4 text-fg-muted" aria-hidden /> Sessions, 30 days
            </h2>
            <p className="mb-2 text-xs text-fg-muted">Sign-ins are not stored; these are tracked app events. Last seen {d(u.lastSeenAt)}.</p>
            {events.length === 0 ? (
              <p className="text-sm text-fg-muted">No tracked events.</p>
            ) : (
              <dl className="space-y-1.5 text-sm">
                {events.map((e) => (
                  <Row key={e.type} k={e.type.toLowerCase().replace(/_/g, " ")} v={`${e.n} · ${d(e.last)}`} />
                ))}
              </dl>
            )}
          </section>

          <p className="flex items-start gap-1.5 text-xs text-fg-subtle">
            <Sparkles className="mt-0.5 size-3 shrink-0" aria-hidden />
            Read-only &ldquo;view as&rdquo; is not offered: the sign-in service can only create a full session for another member, which is not safe.
          </p>
        </aside>
      </div>
    </div>
  );
}

function Row({ k, v }: { k: string; v: string }) {
  return (
    <div className="flex justify-between gap-3">
      <dt className="shrink-0 text-fg-muted">{k}</dt>
      <dd className="min-w-0 truncate text-right text-fg" title={v}>
        {v}
      </dd>
    </div>
  );
}

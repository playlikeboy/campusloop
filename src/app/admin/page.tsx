import { LayoutDashboard } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { parsePeriod } from "@/lib/admin/metrics";
import { privateMetadata } from "@/lib/seo";
import { AttentionPanel, BlockError, Card, EmptyNote, FunnelBars, RankedBars, RetentionHeatmap } from "./_components/overview/blocks";
import { ActivationTable } from "./_components/overview/activation-table";
import { KpiTile } from "./_components/overview/kpi-tile";
import { ScopeFilter } from "./_components/overview/scope-filter";
import { ColumnSeries, ContentMixChart, LineSeriesChart } from "./_components/overview/time-charts";
import { resolveAdminSession } from "./_lib/guard";
import { countryFlag, countryName } from "@/lib/country";
import { getCollegeOptions, getMembersByCountry, getOverview, RETENTION_WEEKS } from "./_lib/overview-queries";

export const metadata: Metadata = privateMetadata("Overview");
export const dynamic = "force-dynamic";

type Search = Promise<Record<string, string | string[] | undefined>>;

const ID_RE = /^[A-Za-z0-9_-]{1,64}$/;

export default async function AdminOverviewPage({ searchParams }: { searchParams: Search }) {
  const { db } = await resolveAdminSession();
  const sp = await searchParams;
  const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);
  const period = parsePeriod(one(sp.period));
  const rawCollege = one(sp.college);
  const college = rawCollege && ID_RE.test(rawCollege) ? rawCollege : null;
  const fresh = one(sp.fresh) === "1";

  const [o, colleges, countries] = await Promise.all([
    getOverview(db, { period, college }, { fresh }),
    getCollegeOptions(db).catch(() => []),
    getMembersByCountry(db).catch(() => null),
  ]);
  const collegeName = college ? (colleges.find((c) => c.id === college)?.name ?? "This college") : null;
  const failed = new Set(o.failed);
  const kpi = (key: string) => o.kpis.find((k) => k.key === key);
  const tiles = (keys: string[]) => keys.map((k) => kpi(k)).filter((k): k is NonNullable<typeof k> => Boolean(k));
  const series = o.series as unknown as Record<string, string | number>[];
  const anyContent = o.series.some((r) => r.posts + r.comments + r.confessions + r.messages > 0);

  return (
    <div className="space-y-5">
      <header className="flex flex-wrap items-end justify-between gap-3 border-b border-border pb-4">
        <div className="min-w-0">
          <h1 className="flex items-center gap-2 text-2xl text-fg">
            <LayoutDashboard className="size-5 text-fg-muted" aria-hidden /> Overview
          </h1>
          <p className="mt-1 text-sm text-fg-muted">
            {collegeName ? `${collegeName} · ` : ""}Real members only: seeded and AI accounts are left out.
          </p>
        </div>
        <ScopeFilter period={period} college={college} colleges={colleges} generatedAt={o.generatedAt} />
      </header>

      <Card
        title="Needs attention"
        id="ov-attention"
        action={
          <Link href="/admin/inbox" className="text-sm font-semibold text-brand-text hover:underline">
            Open inbox
          </Link>
        }
      >
        {failed.has("attention") ? <BlockError what="the attention list" /> : <AttentionPanel a={o.attention} />}
      </Card>

      {failed.has("members") ? <BlockError what="member numbers" /> : null}

      <section aria-label="Growth" className="space-y-2">
        <h2 className="text-xs font-semibold uppercase tracking-wide text-fg-subtle">Growth</h2>
        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-6">
          {tiles(["members", "new_today", "new_7d", "new_30d", "signups", "acting"]).map((k) => (
            <KpiTile key={k.key} kpi={k} />
          ))}
        </div>
      </section>

      <section aria-label="Engagement" className="space-y-2">
        <h2 className="text-xs font-semibold uppercase tracking-wide text-fg-subtle">Engagement</h2>
        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-7">
          {tiles(["dau", "wau", "mau", "stickiness", "posts", "comments", "confessions"]).map((k) => (
            <KpiTile key={k.key} kpi={k} />
          ))}
        </div>
      </section>

      <section aria-label="Quality and reach" className="space-y-2">
        <h2 className="text-xs font-semibold uppercase tracking-wide text-fg-subtle">Quality and reach</h2>
        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-5">
          {tiles(["onboarded", "verified", "with_college", "push", "email"]).map((k) => (
            <KpiTile key={k.key} kpi={k} />
          ))}
        </div>
      </section>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Card title="Signups" subtitle={`Real members per ${period === "24h" ? "hour" : period === "90d" ? "week" : "day"}, ${period}`} id="ov-signups">
          {failed.has("series") ? <BlockError what="signups" /> : <ColumnSeries data={series} dataKey="signups" name="Signups" />}
        </Card>
        <Card title="Acting members" subtitle="Members who posted, commented, voted, messaged or browsed" id="ov-active">
          {failed.has("series") ? <BlockError what="activity" /> : <LineSeriesChart data={series} dataKey="active" name="Acting members" />}
        </Card>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-5">
        <Card
          className="lg:col-span-2"
          title="Activation funnel"
          subtitle={`Members who joined in the last ${o.funnel.windowDays} days`}
          id="ov-funnel"
        >
          {failed.has("funnel") ? <BlockError what="the funnel" /> : <FunnelBars steps={o.funnel.steps} />}
        </Card>
        <Card
          className="lg:col-span-3"
          title="Weekly retention"
          subtitle="Share of each signup week that did something in week 1 to 6 after joining"
          id="ov-retention"
        >
          {failed.has("retention") ? <BlockError what="retention" /> : <RetentionHeatmap data={o.retention} weeks={RETENTION_WEEKS} />}
        </Card>
      </div>

      <Card title="Members by country" subtitle="Real members, by the country of the college they joined" id="ov-countries">
        {countries === null ? (
          <BlockError what="countries" />
        ) : (
          <RankedBars
            rows={countries.slice(0, 12).map((c) => ({
              id: c.code,
              label: `${countryFlag(c.code)} ${countryName(c.code)}`,
              value: c.members,
              href: `/admin/users?country=${c.code}`,
            }))}
            empty="No members yet."
            unit="members"
          />
        )}
      </Card>

      <Card
        title="New member activation"
        subtitle={`Members who joined in the last ${o.activation.windowDays} days. Course arrival: opened a course within an hour of signing up. D1 and D7 count only members old enough.`}
        id="ov-activation"
      >
        {failed.has("activation") ? <BlockError what="activation" /> : <ActivationTable data={o.activation} />}
      </Card>

      <Card title="Content mix" subtitle={`Posts, comments, confessions and chat messages, ${period}`} id="ov-content">
        {failed.has("series") ? (
          <BlockError what="content" />
        ) : anyContent ? (
          <ContentMixChart data={series} />
        ) : (
          <EmptyNote>No posts, comments or messages in this period.</EmptyNote>
        )}
      </Card>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <Card title="Top colleges by members" subtitle="Real members, viewer hub left out" id="ov-col-members">
          {failed.has("colleges") ? (
            <BlockError what="colleges" />
          ) : (
            <RankedBars
              empty="No college has members yet."
              rows={o.colleges.byMembers.map((c) => ({ id: c.id, label: c.name, value: c.members, href: `/admin?college=${c.id}&period=${period}` }))}
            />
          )}
        </Card>
        <Card title="Top colleges by activity" subtitle={`Posts, comments and votes, ${period}`} id="ov-col-activity">
          {failed.has("colleges") ? (
            <BlockError what="colleges" />
          ) : (
            <RankedBars
              empty="No college activity in this period."
              rows={o.colleges.byActivity.map((c) => ({ id: c.id, label: c.name, value: c.actions, hint: `${c.members} members`, href: `/admin?college=${c.id}&period=${period}` }))}
            />
          )}
        </Card>
        <Card
          title="Acquisition"
          subtitle={`${o.acquisition.clicks.toLocaleString("en-IN")} tracked link clicks, ${period}`}
          id="ov-acq"
          action={
            <Link href="/admin/links" className="text-sm font-semibold text-brand-text hover:underline">
              Links
            </Link>
          }
        >
          {failed.has("acquisition") ? (
            <BlockError what="sources" />
          ) : (
            <>
              <RankedBars
                empty="No tracked clicks in this period."
                unit="clicks"
                rows={o.acquisition.sources.map((s) => ({ id: s.source, label: s.source, value: s.n }))}
              />
              <p className="mt-3 border-t border-border pt-3 text-xs text-fg-muted">
                Signups in this period: <span className="font-semibold text-fg">{o.acquisition.invitedSignups}</span> from an invite
                link, <span className="font-semibold text-fg">{o.acquisition.directSignups}</span> direct. Sources come from short-link
                and ?ref= clicks; signups only record the inviter.
              </p>
            </>
          )}
        </Card>
      </div>

      <details className="text-xs text-fg-subtle">
        <summary className="cursor-pointer">Query timings</summary>
        <p className="mt-1 tabular-nums">
          {Object.entries(o.timings)
            .map(([k, v]) => `${k} ${v}ms`)
            .join(" · ")}
        </p>
      </details>
    </div>
  );
}

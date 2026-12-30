import Link from "next/link";
import { redirect } from "next/navigation";
import { LockedPerk } from "@/features/plans/components/locked-perk";
import { BoardPage } from "@/features/shell/components/board-page";
import { hasPerk } from "@/lib/plans/catalog";
import { getProfileInsights } from "@/server/plans/insights";
import type { DailyCount } from "@/server/plans/insights-shape";
import { privateMetadata } from "@/lib/seo";
import { getCachedAuthUser, getCachedBareProfile } from "@/server/platform/server-cache";

export const metadata = privateMetadata("Insights");
export const dynamic = "force-dynamic";

function Stat({ label, value, hint }: { label: string; value: number; hint: string }) {
  return (
    // Dividers sit 1px outside each cell, so the ones on the sheet edge are clipped away.
    <div className="-mr-px -mb-px border-r border-b border-border p-4">
      <p className="text-sm text-fg-muted">{label}</p>
      <p className="sticker-caption mt-1 text-3xl tabular-nums text-fg">{value.toLocaleString("en-IN")}</p>
      <p className="mt-1 text-xs text-fg-subtle">{hint}</p>
    </div>
  );
}

function Bars({ series, label }: { series: DailyCount[]; label: string }) {
  const max = Math.max(1, ...series.map((d) => d.count));
  return (
    <div>
      <div className="flex h-24 items-end gap-0.5" role="img" aria-label={label}>
        {series.map((d) => (
          <div
            key={d.day}
            title={`${d.day}: ${d.count}`}
            className="min-h-0.5 flex-1 rounded-t-sm bg-brand"
            style={{ height: `${Math.max(2, (d.count / max) * 100)}%` }}
          />
        ))}
      </div>
      <div className="mt-1 flex justify-between text-[11px] text-fg-subtle">
        <span>{series[0]?.day.slice(5)}</span>
        <span>Today</span>
      </div>
    </div>
  );
}

/** Pro: last 30 days of reach, views and follower growth. Counts only, never who. */
export default async function InsightsPage() {
  const user = await getCachedAuthUser().catch(() => null);
  if (!user) redirect("/sign-in?returnTo=/insights");
  const profile = await getCachedBareProfile(user.id);
  if (!profile) redirect("/onboarding");

  const unlocked = hasPerk(profile, "profile_insights");
  const data = unlocked ? await getProfileInsights(profile.id) : null;

  return (
    <BoardPage
      title="Insights"
      description="Last 30 days. Totals only, never who looked."
      back={{ href: "/profile", label: "Back to your profile" }}
      className="max-w-3xl"
    >
      {!data ? (
        <LockedPerk perk="profile_insights" />
      ) : (
        <div className="board-stack">
          <section className="board-sheet grid grid-cols-2 overflow-hidden sm:grid-cols-4" aria-label="Totals">
            <Stat label="Reach" value={data.reach} hint="People who saw your posts" />
            <Stat label="Impressions" value={data.impressions} hint="Times your posts showed up" />
            <Stat label="Post opens" value={data.postViews} hint="Times someone opened a post" />
            <Stat label="Profile views" value={data.profileViews} hint="Visits to your profile" />
          </section>

          <section className="board-sheet p-4">
            <h2 className="mb-3 text-lg text-fg">Daily reach</h2>
            <Bars series={data.reachDaily} label="Daily reach over the last 30 days" />
          </section>

          <section className="board-sheet p-4">
            <div className="mb-3 flex items-baseline justify-between gap-2">
              <h2 className="text-lg text-fg">Followers</h2>
              <p className="text-xs text-fg-muted">
                <span className="font-semibold tabular-nums text-fg">{data.followers.total.toLocaleString("en-IN")}</span> total ·{" "}
                <span className="font-semibold tabular-nums text-success">+{data.followers.gained}</span> in 30 days
              </p>
            </div>
            <Bars series={data.followers.daily} label="New followers per day over the last 30 days" />
          </section>

          <section className="board-sheet p-4">
            <h2 className="mb-2 text-lg text-fg">Top posts</h2>
            {data.topPosts.length === 0 ? (
              <p className="text-sm text-fg-muted">No reach yet this month. Post something and check back.</p>
            ) : (
              <ol className="divide-y divide-border">
                {data.topPosts.map((p, i) => (
                  <li key={p.id}>
                    <Link href={`/post/${p.id}`} className="flex min-h-12 items-center gap-3 py-2 hover:bg-surface-muted">
                      <span className="w-5 shrink-0 text-center text-sm font-bold tabular-nums text-fg-subtle">{i + 1}</span>
                      <span className="min-w-0 flex-1 truncate text-sm text-fg">{p.label}</span>
                      <span className="shrink-0 text-xs tabular-nums text-fg-muted">{p.reach.toLocaleString("en-IN")} reach</span>
                    </Link>
                  </li>
                ))}
              </ol>
            )}
          </section>
        </div>
      )}
    </BoardPage>
  );
}

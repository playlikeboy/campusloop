import { ExternalLink, Flag, ShieldAlert } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { privateMetadata } from "@/lib/seo";
import { cn } from "@/lib/utils";
import { AdminPageHeader } from "../_components/admin-page-header";
import { resolveAdminSession } from "../_lib/guard";
import { ModerationQueue } from "./moderation-queue";
import { listModItems, MOD_TYPES, type ModView, modCounts, mostReported, parseModFilters } from "./query";

export const metadata: Metadata = privateMetadata("Moderation");
export const dynamic = "force-dynamic";

type Search = Promise<Record<string, string | string[] | undefined>>;

const VIEWS: { key: ModView; label: string }[] = [
  { key: "reported", label: "Reported" },
  { key: "held", label: "Held for review" },
  { key: "recent", label: "Recent" },
  { key: "removed", label: "Hidden or deleted" },
];

export default async function ModerationPage({ searchParams }: { searchParams: Search }) {
  const { db } = await resolveAdminSession();
  const f = parseModFilters(await searchParams);
  const [items, counts, top] = await Promise.all([listModItems(db, f), modCounts(db), mostReported(db).catch(() => ({ authors: [] }))]);
  const qs = (over: Partial<typeof f>) => {
    const n = { ...f, ...over };
    const p = new URLSearchParams();
    if (n.view !== "reported") p.set("view", n.view);
    if (n.type !== "all") p.set("type", n.type);
    if (n.q) p.set("q", n.q);
    const s = p.toString();
    return s ? `/admin/moderation?${s}` : "/admin/moderation";
  };
  const countFor: Partial<Record<ModView, number>> = { reported: counts.reported, held: counts.held, removed: counts.removed };

  return (
    <div className="space-y-5">
      <AdminPageHeader
        title="Moderation"
        icon={ShieldAlert}
        description="Posts, comments and confessions in one queue. Select items to hide, delete, restore or warn the author."
        actions={
          <Link href="/admin/reports" className="inline-flex h-10 items-center gap-1.5 rounded-md border border-border px-3 text-sm text-fg hover:bg-surface-muted">
            <Flag className="size-4" aria-hidden /> Reports page
          </Link>
        }
      />

      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_18rem]">
        <div className="min-w-0 space-y-3">
          <nav aria-label="Queue" className="flex flex-wrap gap-1 border-b border-border">
            {VIEWS.map((v) => (
              <Link
                key={v.key}
                href={qs({ view: v.key })}
                aria-current={f.view === v.key ? "page" : undefined}
                className={cn(
                  "-mb-px inline-flex min-h-10 items-center gap-1.5 border-b-2 px-3 text-sm font-medium",
                  f.view === v.key ? "border-brand text-fg" : "border-transparent text-fg-muted hover:text-fg"
                )}
              >
                {v.label}
                {countFor[v.key] !== undefined ? <span className="rounded-full bg-surface-muted px-1.5 text-xs tabular-nums text-fg-muted">{countFor[v.key]}</span> : null}
              </Link>
            ))}
          </nav>

          <form method="get" action="/admin/moderation" className="flex flex-wrap items-end gap-2" role="search">
            {f.view !== "reported" ? <input type="hidden" name="view" value={f.view} /> : null}
            <label className="flex min-w-[12rem] flex-1 flex-col gap-1 text-xs text-fg-muted">
              Keyword
              <input
                type="search"
                name="q"
                defaultValue={f.q}
                placeholder="Words in the post or comment"
                className="h-10 rounded-md border border-border bg-surface px-3 text-sm text-fg placeholder:text-fg-subtle focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              />
            </label>
            <label className="flex flex-col gap-1 text-xs text-fg-muted">
              Type
              <select name="type" defaultValue={f.type} className="h-10 rounded-md border border-border bg-surface px-2 text-sm text-fg">
                {MOD_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {t === "all" ? "Everything" : `${t[0].toUpperCase()}${t.slice(1)}s`}
                  </option>
                ))}
              </select>
            </label>
            <button type="submit" className="h-10 rounded-md bg-brand px-4 text-sm font-medium text-brand-fg hover:bg-brand-hover">
              Filter
            </button>
          </form>

          <ModerationQueue items={items} view={f.view} />
        </div>

        <aside className="space-y-4">
          <section className="rounded-lg border border-border bg-surface p-4" aria-labelledby="mod-top">
            <h2 id="mod-top" className="mb-1 font-sans text-base font-semibold text-fg">
              Most reported members
            </h2>
            <p className="mb-3 text-xs text-fg-muted">Reports on their named posts, comments or profile, 90 days.</p>
            {top.authors.length === 0 ? (
              <p className="text-sm text-fg-muted">Nobody has been reported.</p>
            ) : (
              <ol className="space-y-1.5">
                {top.authors.map((a) => (
                  <li key={a.id} className="flex items-center justify-between gap-2 text-sm">
                    <Link href={`/admin/users/${a.id}`} className="truncate text-fg hover:underline">
                      @{a.username}
                    </Link>
                    <span className="shrink-0 text-xs tabular-nums text-fg-muted">
                      {a.reports} report{a.reports === 1 ? "" : "s"} · {a.items} item{a.items === 1 ? "" : "s"}
                    </span>
                  </li>
                ))}
              </ol>
            )}
          </section>
          <section className="rounded-lg border border-border bg-surface p-4 text-sm" aria-labelledby="mod-other">
            <h2 id="mod-other" className="mb-2 font-sans text-base font-semibold text-fg">
              Other queues
            </h2>
            <ul className="space-y-1.5">
              <li className="flex justify-between gap-2">
                <Link href="/admin/reports" className="text-fg hover:underline">
                  Ask message reports
                </Link>
                <span className="tabular-nums text-fg-muted">{counts.askReports}</span>
              </li>
              <li className="flex justify-between gap-2">
                <span className="text-fg">Random chat reports</span>
                <span className="tabular-nums text-fg-muted">{counts.chatReports}</span>
              </li>
              <li>
                <Link href="/admin/confessions" className="inline-flex items-center gap-1 text-fg hover:underline">
                  Confessions and identity reveals <ExternalLink className="size-3" aria-hidden />
                </Link>
              </li>
            </ul>
          </section>
        </aside>
      </div>
    </div>
  );
}

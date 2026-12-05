import { ChevronLeft, ChevronRight, ScrollText } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { type SQL, sql } from "drizzle-orm";
import { Badge } from "@/components/ui/badge";
import { ADMIN_ACTIONS, summariseChange } from "@/lib/admin/audit-core";
import { privateMetadata } from "@/lib/seo";
import { cn } from "@/lib/utils";
import { AdminPageHeader } from "../_components/admin-page-header";
import { resolveAdminSession } from "../_lib/guard";
import { getAuditPage } from "../_lib/queries";

export const metadata: Metadata = privateMetadata("Audit log");
export const dynamic = "force-dynamic";

type Search = Promise<Record<string, string | string[] | undefined>>;

const PAGE_SIZE = 50;
const ID_RE = /^[A-Za-z0-9_-]{1,64}$/;
const dt = new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Asia/Kolkata" });

function rowsOf(result: unknown): Record<string, unknown>[] {
  if (Array.isArray(result)) return result as Record<string, unknown>[];
  return ((result as { rows?: unknown[] })?.rows ?? []) as Record<string, unknown>[];
}

function tone(action: string): "danger" | "warning" | "success" | "neutral" | "brand" {
  if (/DELETE|BAN|SUSPEND|SHADOW_LIMIT|FORCE_LOGOUT/.test(action) && !/UNBAN|UNLIMIT/.test(action)) return "danger";
  if (/HIDE|WARN|RESET|UNVERIFY|EXPORT/.test(action)) return "warning";
  if (/RESTORE|UNBAN|VERIFY|UNLIMIT/.test(action)) return "success";
  if (/SETTING/.test(action)) return "brand";
  return "neutral";
}

export default async function AuditLogPage({ searchParams }: { searchParams: Search }) {
  const { db } = await resolveAdminSession();
  const sp = await searchParams;
  const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";
  const tab = one(sp.tab) === "legacy" ? "legacy" : "admin";
  const page = Math.max(1, Math.min(1000, Number(one(sp.page)) || 1));
  const action = (ADMIN_ACTIONS as readonly string[]).includes(one(sp.action)) ? one(sp.action) : "";
  const target = ID_RE.test(one(sp.target)) ? one(sp.target) : "";
  const adminName = /^[a-z0-9_]{1,40}$/i.test(one(sp.admin)) ? one(sp.admin) : "";
  const days = [1, 7, 30, 90].includes(Number(one(sp.days))) ? Number(one(sp.days)) : 0;

  const qs = (over: Record<string, string | number>) => {
    const p = new URLSearchParams();
    const all = { tab: tab === "legacy" ? "legacy" : "", action, target, admin: adminName, days: days || "", page: "", ...over };
    for (const [k, v] of Object.entries(all)) if (v !== "" && v !== 0 && !(k === "page" && v === 1)) p.set(k, String(v));
    const s = p.toString();
    return s ? `/admin/audit?${s}` : "/admin/audit";
  };

  const where: SQL[] = [sql`true`];
  if (action) where.push(sql`action = ${action}`);
  if (target) where.push(sql`target_id = ${target}`);
  if (adminName) where.push(sql`admin_username = ${adminName}`);
  if (days) where.push(sql`created_at >= now() - ${sql.raw(`interval '${days} days'`)}`);
  const w = sql.join(where, sql` and `);

  const [rows, totalRes, legacy] = await Promise.all([
    tab === "admin"
      ? db.execute(sql`
          select id, admin_id, admin_username, action, target_type, target_id, target_label, before, after, reason, created_at
          from admin_audit_log where ${w} order by created_at desc limit ${PAGE_SIZE} offset ${(page - 1) * PAGE_SIZE}
        `)
      : Promise.resolve([]),
    tab === "admin" ? db.execute(sql`select count(*)::int as n from admin_audit_log where ${w}`) : Promise.resolve([]),
    tab === "legacy" ? getAuditPage(db, PAGE_SIZE, (page - 1) * PAGE_SIZE) : Promise.resolve({ rows: [], total: 0 }),
  ]);
  const entries = rowsOf(rows);
  const total = tab === "admin" ? Number(rowsOf(totalRes)[0]?.n ?? 0) : legacy.total;
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  return (
    <div className="space-y-5">
      <AdminPageHeader
        title="Audit log"
        icon={ScrollText}
        description="Every admin action: who did it, to what, what changed and why. Entries cannot be edited or deleted from the console."
        badge={<Badge variant="neutral">{total.toLocaleString("en-IN")} entries</Badge>}
      />

      <nav aria-label="Log" className="flex gap-1 border-b border-border">
        {[
          ["admin", "Admin actions"],
          ["legacy", "Older moderation log"],
        ].map(([k, l]) => (
          <Link
            key={k}
            href={k === "legacy" ? "/admin/audit?tab=legacy" : "/admin/audit"}
            aria-current={tab === k ? "page" : undefined}
            className={cn("-mb-px min-h-10 border-b-2 px-3 py-2 text-sm font-medium", tab === k ? "border-brand text-fg" : "border-transparent text-fg-muted hover:text-fg")}
          >
            {l}
          </Link>
        ))}
      </nav>

      {tab === "admin" ? (
        <form method="get" action="/admin/audit" className="flex flex-wrap items-end gap-2" role="search">
          <label className="flex flex-col gap-1 text-xs text-fg-muted">
            Action
            <select name="action" defaultValue={action} className="h-10 rounded-md border border-border bg-surface px-2 text-sm text-fg">
              <option value="">All actions</option>
              {ADMIN_ACTIONS.map((a) => (
                <option key={a} value={a}>
                  {a.toLowerCase().replace(/_/g, " ")}
                </option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-1 text-xs text-fg-muted">
            Admin
            <input name="admin" defaultValue={adminName} placeholder="username" className="h-10 w-36 rounded-md border border-border bg-surface px-3 text-sm text-fg" />
          </label>
          <label className="flex flex-col gap-1 text-xs text-fg-muted">
            Target id
            <input name="target" defaultValue={target} placeholder="member or post id" className="h-10 w-48 rounded-md border border-border bg-surface px-3 text-sm text-fg" />
          </label>
          <label className="flex flex-col gap-1 text-xs text-fg-muted">
            When
            <select name="days" defaultValue={String(days)} className="h-10 rounded-md border border-border bg-surface px-2 text-sm text-fg">
              <option value="0">Any time</option>
              <option value="1">24 hours</option>
              <option value="7">7 days</option>
              <option value="30">30 days</option>
              <option value="90">90 days</option>
            </select>
          </label>
          <button type="submit" className="h-10 rounded-md bg-brand px-4 text-sm font-medium text-brand-fg hover:bg-brand-hover">
            Filter
          </button>
          {action || target || adminName || days ? (
            <Link href="/admin/audit" className="inline-flex h-10 items-center px-2 text-sm text-brand-text hover:underline">
              Clear
            </Link>
          ) : null}
        </form>
      ) : null}

      <section className="overflow-hidden rounded-lg border border-border bg-surface">
        {tab === "admin" ? (
          entries.length === 0 ? (
            <p className="px-4 py-14 text-center text-sm text-fg-muted">No admin actions match. New actions appear here as soon as they happen.</p>
          ) : (
            <ul className="divide-y divide-border">
              {entries.map((e) => {
                const a = String(e.action);
                const change = summariseChange((e.before as Record<string, unknown>) ?? null, (e.after as Record<string, unknown>) ?? null);
                const tt = String(e.target_type);
                const tid = e.target_id ? String(e.target_id) : null;
                const href = tid ? (tt === "USER" ? `/admin/users/${tid}` : tt === "POST" ? `/post/${tid}` : null) : null;
                return (
                  <li key={String(e.id)} className="grid gap-1 px-4 py-3 sm:grid-cols-[9rem_minmax(0,1fr)] sm:gap-4">
                    <div className="text-xs text-fg-muted">
                      <p className="tabular-nums">{dt.format(new Date(String(e.created_at)))}</p>
                      <p>by @{String(e.admin_username ?? "unknown")}</p>
                    </div>
                    <div className="min-w-0">
                      <p className="flex flex-wrap items-center gap-2 text-sm">
                        <Badge variant={tone(a)}>{a.toLowerCase().replace(/_/g, " ")}</Badge>
                        <span className="text-xs text-fg-muted">{tt.toLowerCase()}</span>
                        {href ? (
                          <Link href={href} className="truncate font-medium text-fg hover:underline">
                            {String(e.target_label ?? tid)}
                          </Link>
                        ) : (
                          <span className="truncate font-medium text-fg">{String(e.target_label ?? tid ?? "")}</span>
                        )}
                      </p>
                      {change ? <p className="mt-1 break-words font-mono text-xs text-fg-muted">{change}</p> : null}
                      {e.reason ? <p className="mt-1 text-xs text-fg">Reason: {String(e.reason)}</p> : null}
                    </div>
                  </li>
                );
              })}
            </ul>
          )
        ) : legacy.rows.length === 0 ? (
          <p className="px-4 py-14 text-center text-sm text-fg-muted">No older moderation actions.</p>
        ) : (
          <ul className="divide-y divide-border">
            {legacy.rows.map((e) => (
              <li key={e.id} className="grid gap-1 px-4 py-3 sm:grid-cols-[9rem_minmax(0,1fr)] sm:gap-4">
                <div className="text-xs text-fg-muted">
                  <p className="tabular-nums">{dt.format(new Date(e.createdAt))}</p>
                  <p>by @{e.moderatorUsername ?? "unknown"}</p>
                </div>
                <div className="min-w-0 text-sm">
                  <Badge variant={tone(e.action)}>{e.action.toLowerCase().replace(/_/g, " ")}</Badge>{" "}
                  <span className="text-xs text-fg-muted">
                    {e.targetType.toLowerCase()} {e.targetId}
                  </span>
                  {e.reason ? <p className="mt-1 text-xs text-fg">{e.reason}</p> : null}
                </div>
              </li>
            ))}
          </ul>
        )}
        {pages > 1 ? (
          <nav aria-label="Pages" className="flex items-center justify-between border-t border-border px-4 py-2.5 text-sm">
            {page > 1 ? (
              <Link href={qs({ page: page - 1 })} className="inline-flex h-9 items-center gap-1 rounded-md border border-border px-3 hover:bg-surface-muted">
                <ChevronLeft className="size-4" aria-hidden /> Newer
              </Link>
            ) : (
              <span />
            )}
            <span className="text-fg-muted">
              Page {page} of {pages}
            </span>
            {page < pages ? (
              <Link href={qs({ page: page + 1 })} className="inline-flex h-9 items-center gap-1 rounded-md border border-border px-3 hover:bg-surface-muted">
                Older <ChevronRight className="size-4" aria-hidden />
              </Link>
            ) : (
              <span />
            )}
          </nav>
        ) : null}
      </section>
    </div>
  );
}

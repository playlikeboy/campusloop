import { ArrowDown, ArrowUp, ChevronLeft, ChevronRight, Download, Users } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { activeFilterCount, filtersToSearch, parseUserFilters, type UserFilters, type UserSort } from "@/lib/admin/user-filters";
import { privateMetadata } from "@/lib/seo";
import { cn, initialOf } from "@/lib/utils";
import { AdminPageHeader } from "../_components/admin-page-header";
import { resolveAdminSession } from "../_lib/guard";
import { countryFlag, countryName } from "@/lib/country";
import { type CountryMembers, getCollegeOptions, getMembersByCountry } from "../_lib/overview-queries";
import { AutoSubmitForm } from "./auto-submit-form";
import { type AdminUserRow, listUsers, userSummary } from "./query";

export const metadata: Metadata = privateMetadata("Members");
export const dynamic = "force-dynamic";

type Search = Promise<Record<string, string | string[] | undefined>>;

const dateFmt = new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", year: "2-digit", timeZone: "Asia/Kolkata" });

function seen(iso: string | null): string {
  if (!iso) return "never";
  const m = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
  if (m < 15) return "online";
  if (m < 60) return `${m}m ago`;
  if (m < 1440) return `${Math.round(m / 60)}h ago`;
  if (m < 43200) return `${Math.round(m / 1440)}d ago`;
  return dateFmt.format(new Date(iso));
}

export default async function AdminUsersPage({ searchParams }: { searchParams: Search }) {
  const { db } = await resolveAdminSession();
  const f = parseUserFilters(await searchParams);
  const [{ rows, total }, summary, colleges, countries] = await Promise.all([
    listUsers(db, f),
    userSummary(db),
    getCollegeOptions(db).catch(() => []),
    getMembersByCountry(db).catch(() => []),
  ]);
  const pages = Math.max(1, Math.ceil(total / f.pageSize));
  const nFilters = activeFilterCount(f);
  const exportHref = `/admin/users/export${filtersToSearch({ ...f, page: 1 })}`;

  return (
    <div className="space-y-5">
      <AdminPageHeader
        title="Members"
        icon={Users}
        description="Search, filter and act on real member accounts. Seeded and AI accounts are hidden."
        badge={<Badge variant="neutral">{summary.total.toLocaleString("en-IN")} members</Badge>}
        actions={
          <a
            href={exportHref}
            className="inline-flex h-10 items-center gap-1.5 rounded-md border border-border bg-surface px-3 text-sm font-medium text-fg hover:bg-surface-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            title="Download the filtered list as CSV (logged in the audit log)"
          >
            <Download className="size-4" aria-hidden /> Export CSV
          </a>
        }
      />

      <ul className="flex flex-wrap gap-2 text-xs" aria-label="Member summary">
        {[
          { label: "Online now", n: summary.online, href: "/admin/users?active=1&sort=active" },
          { label: "Verified", n: summary.verified, href: "/admin/users?verified=yes" },
          { label: "Suspended", n: summary.suspended, href: "/admin/users?status=suspended" },
          { label: "Banned", n: summary.banned, href: "/admin/users?status=banned" },
          { label: "Shadow-limited", n: summary.shadow, href: "/admin/users?status=shadow" },
        ].map((s) => (
          <li key={s.label}>
            <Link href={s.href} className="inline-flex h-8 items-center gap-1.5 rounded-full border border-border bg-surface px-3 text-fg-muted hover:text-fg">
              {s.label} <span className="font-semibold tabular-nums text-fg">{s.n}</span>
            </Link>
          </li>
        ))}
      </ul>

      <FilterBar f={f} colleges={colleges} countries={countries} nFilters={nFilters} />

      <section className="overflow-hidden rounded-lg border border-border bg-surface" aria-label="Members">
        <div className="flex items-center justify-between gap-2 border-b border-border px-4 py-2.5 text-sm text-fg-muted">
          <span>
            {total === 0 ? "No members" : `${((f.page - 1) * f.pageSize + 1).toLocaleString("en-IN")}–${Math.min(total, f.page * f.pageSize).toLocaleString("en-IN")} of ${total.toLocaleString("en-IN")}`}
          </span>
          {nFilters > 0 ? (
            <Link href="/admin/users" className="text-sm font-medium text-brand-text hover:underline">
              Clear {nFilters} filter{nFilters === 1 ? "" : "s"}
            </Link>
          ) : null}
        </div>
        {rows.length === 0 ? (
          <p className="px-4 py-16 text-center text-sm text-fg-muted">
            No member matches these filters. {nFilters > 0 ? "Try removing one." : ""}
          </p>
        ) : (
          <>
            <table className="hidden w-full text-left text-sm md:table">
              <thead className="bg-surface-muted text-xs text-fg-muted">
                <tr>
                  <SortTh f={f} sort="name" label="Member" />
                  <th scope="col" className="px-3 py-2 font-medium">College</th>
                  <th scope="col" className="px-3 py-2 font-medium">State</th>
                  <SortTh f={f} sort="points" label="Points" right />
                  <th scope="col" className="px-3 py-2 text-right font-medium">Posts</th>
                  <SortTh f={f} sort="active" label="Last seen" />
                  <SortTh f={f} sort="recent" label="Joined" />
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {rows.map((u) => (
                  <tr key={u.id} className="hover:bg-surface-muted">
                    <td className="max-w-[16rem] px-3 py-2">
                      <MemberCell u={u} />
                    </td>
                    <td className="max-w-[12rem] truncate px-3 py-2 text-fg-muted" title={u.college}>
                      <Link href={`/admin/users?college=${u.collegeId}`} className="hover:underline">
                        {u.college}
                      </Link>
                      <Link
                        href={`/admin/users?country=${u.countryCode}`}
                        className="block text-xs text-fg-subtle hover:underline"
                        title={`Members at colleges in ${countryName(u.countryCode)}`}
                      >
                        {countryFlag(u.countryCode)} {countryName(u.countryCode)}
                      </Link>
                    </td>
                    <td className="px-3 py-2">
                      <StateBadges u={u} />
                    </td>
                    <td className="px-3 py-2 text-right tabular-nums text-fg">{u.points.toLocaleString("en-IN")}</td>
                    <td className="px-3 py-2 text-right tabular-nums text-fg">{u.posts}</td>
                    <td className={cn("whitespace-nowrap px-3 py-2", seen(u.lastSeenAt) === "online" ? "font-medium text-success" : "text-fg-muted")}>{seen(u.lastSeenAt)}</td>
                    <td className="whitespace-nowrap px-3 py-2 text-fg-muted">
                      {dateFmt.format(new Date(u.createdAt))}
                      {u.invitedBy ? <span className="block text-xs text-fg-subtle">via @{u.invitedBy}</span> : null}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            <ul className="divide-y divide-border md:hidden">
              {rows.map((u) => (
                <li key={u.id} className="px-4 py-3">
                  <MemberCell u={u} />
                  <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 pl-11 text-xs text-fg-muted">
                    <span className="max-w-[12rem] truncate">
                      {countryFlag(u.countryCode)} {u.college}
                    </span>
                    <span>{u.points} pts</span>
                    <span>seen {seen(u.lastSeenAt)}</span>
                  </div>
                  <div className="mt-1.5 pl-11">
                    <StateBadges u={u} />
                  </div>
                </li>
              ))}
            </ul>
          </>
        )}
        <Pager f={f} pages={pages} />
      </section>
    </div>
  );
}

function MemberCell({ u }: { u: AdminUserRow }) {
  return (
    <Link href={`/admin/users/${u.id}`} className="flex min-w-0 items-center gap-2.5 rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
      {u.avatarUrl ? (
        // biome-ignore lint/performance/noImgElement: tiny avatar from many hosts
        <img src={u.avatarUrl} alt="" className="size-8 shrink-0 rounded-full object-cover" loading="lazy" />
      ) : (
        <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-surface-muted text-xs font-semibold text-fg-muted">
          {initialOf(u.displayName, "?")}
        </span>
      )}
      <span className="min-w-0">
        <span className="block truncate font-medium text-fg hover:underline">{u.displayName}</span>
        <span className="block truncate text-xs text-fg-muted">
          @{u.username}
          {u.email ? ` · ${u.email}` : ""}
        </span>
      </span>
    </Link>
  );
}

function StateBadges({ u }: { u: AdminUserRow }) {
  return (
    <span className="flex flex-wrap gap-1">
      {u.status === "BANNED" ? <Badge variant="danger">Banned</Badge> : null}
      {u.status === "SUSPENDED" ? <Badge variant="warning">Suspended</Badge> : null}
      {u.shadowLimited ? <Badge variant="warning">Shadow</Badge> : null}
      {u.role !== "STUDENT" ? <Badge variant="brand">{u.role.toLowerCase()}</Badge> : null}
      {u.plan === "PRO" ? (
        <Badge variant="brand" title="Pro member: answer their support emails first">
          Pro · priority support
        </Badge>
      ) : u.plan === "PLUS" ? (
        <Badge variant="neutral">Plus</Badge>
      ) : null}
      {u.verified ? <Badge variant="verified">Verified</Badge> : <Badge variant="neutral">Unverified</Badge>}
      {!u.onboarded ? <Badge variant="outline">Onboarding</Badge> : null}
    </span>
  );
}

function SortTh({ f, sort, label, right }: { f: UserFilters; sort: UserSort; label: string; right?: boolean }) {
  const active = f.sort === sort || (sort === "recent" && f.sort === "oldest");
  const nextDir = active ? (f.dir === "asc" ? "desc" : "asc") : sort === "name" ? "asc" : "desc";
  const href = `/admin/users${filtersToSearch({ ...f, sort: sort === "recent" && nextDir === "asc" ? "oldest" : sort, dir: nextDir, page: 1 })}`;
  const Icon = f.dir === "asc" || f.sort === "oldest" ? ArrowUp : ArrowDown;
  return (
    <th scope="col" aria-sort={active ? (f.dir === "asc" || f.sort === "oldest" ? "ascending" : "descending") : "none"} className={cn("px-3 py-2 font-medium", right && "text-right")}>
      <Link href={href} className={cn("inline-flex items-center gap-1 hover:text-fg", active && "text-fg")}>
        {label}
        {active ? <Icon className="size-3" aria-hidden /> : null}
      </Link>
    </th>
  );
}

function Pager({ f, pages }: { f: UserFilters; pages: number }) {
  if (pages <= 1) return null;
  const link = (p: number) => `/admin/users${filtersToSearch({ ...f, page: p })}`;
  const btn = "inline-flex h-9 items-center gap-1 rounded-md border border-border px-3 text-sm";
  return (
    <nav aria-label="Pages" className="flex items-center justify-between gap-2 border-t border-border px-4 py-2.5 text-sm">
      {f.page > 1 ? (
        <Link href={link(f.page - 1)} className={cn(btn, "text-fg hover:bg-surface-muted")}>
          <ChevronLeft className="size-4" aria-hidden /> Previous
        </Link>
      ) : (
        <span className={cn(btn, "text-fg-subtle")} aria-disabled>
          <ChevronLeft className="size-4" aria-hidden /> Previous
        </span>
      )}
      <span className="text-fg-muted">
        Page {f.page} of {pages}
      </span>
      {f.page < pages ? (
        <Link href={link(f.page + 1)} className={cn(btn, "text-fg hover:bg-surface-muted")}>
          Next <ChevronRight className="size-4" aria-hidden />
        </Link>
      ) : (
        <span className={cn(btn, "text-fg-subtle")} aria-disabled>
          Next <ChevronRight className="size-4" aria-hidden />
        </span>
      )}
    </nav>
  );
}

const selectCls =
  "h-10 rounded-md border border-border bg-surface px-2 text-sm text-fg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

function FilterBar({
  f,
  colleges,
  countries,
  nFilters,
}: {
  f: UserFilters;
  colleges: { id: string; name: string; members: number }[];
  countries: CountryMembers[];
  nFilters: number;
}) {
  const sel = (name: string, label: string, value: string, options: [string, string][]) => (
    <label className="flex flex-col gap-1 text-xs text-fg-muted">
      {label}
      <select name={name} defaultValue={value} className={selectCls}>
        {options.map(([v, l]) => (
          <option key={v} value={v}>
            {l}
          </option>
        ))}
      </select>
    </label>
  );
  return (
    <AutoSubmitForm className="grid grid-cols-2 gap-2 rounded-lg border border-border bg-surface p-3 sm:grid-cols-3 lg:grid-cols-[minmax(14rem,2fr)_repeat(8,minmax(0,1fr))]">
      <label className="col-span-2 flex flex-col gap-1 text-xs text-fg-muted sm:col-span-3 lg:col-span-1">
        Search
        <input
          type="search"
          name="q"
          defaultValue={f.q}
          placeholder="Name, @username, email or college"
          className="h-10 rounded-md border border-border bg-surface px-3 text-sm text-fg placeholder:text-fg-subtle focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          autoComplete="off"
        />
      </label>
      <label className="flex flex-col gap-1 text-xs text-fg-muted">
        College
        <select name="college" defaultValue={f.college ?? ""} className={selectCls}>
          <option value="">All</option>
          {colleges.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name} ({c.members})
            </option>
          ))}
        </select>
      </label>
      {sel("country", "Country", f.country ?? "", [
        ["", "Any"],
        ["IN", `${countryFlag("IN")} India`],
        ["INTL", "Outside India"],
        ...countries
          .filter((c) => c.code !== "IN")
          .map((c): [string, string] => [c.code, `${countryFlag(c.code)} ${countryName(c.code)} (${c.members})`]),
      ])}
      {sel("verified", "Verified", f.verified, [["all", "Any"], ["yes", "Verified"], ["no", "Unverified"]])}
      {sel("onboarding", "Onboarding", f.onboarding, [["all", "Any"], ["done", "Done"], ["pending", "Not done"]])}
      {sel("status", "Standing", f.status, [["all", "Any"], ["active", "Active"], ["suspended", "Suspended"], ["banned", "Banned"], ["shadow", "Shadow-limited"]])}
      {sel("active", "Seen within", String(f.activeWithin), [["0", "Any time"], ["1", "24 hours"], ["7", "7 days"], ["30", "30 days"]])}
      {sel("dormant", "Away for", String(f.dormant), [["0", "Any"], ["7", "7+ days"], ["30", "30+ days"]])}
      {sel("source", "Signup source", f.source, [["all", "Any"], ["invited", "Invite link"], ["direct", "Direct"]])}
      <input type="hidden" name="sort" value={f.sort} />
      {f.dir ? <input type="hidden" name="dir" value={f.dir} /> : null}
      <noscript>
        <button type="submit" className="h-10 rounded-md bg-brand px-3 text-sm text-brand-fg">
          Apply {nFilters ? `(${nFilters})` : ""}
        </button>
      </noscript>
    </AutoSubmitForm>
  );
}

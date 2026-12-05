import { AlertTriangle, CheckCircle2, CircleDashed, Clock, type LucideIcon } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { formatPct, type FunnelStep } from "@/lib/admin/metrics";
import { cn } from "@/lib/utils";
import type { Attention, CronHealth, RetentionData } from "../../_lib/overview-queries";

/* ───────────────────────── Card shell ───────────────────────── */

export function Card({
  title,
  subtitle,
  action,
  children,
  className,
  id,
}: {
  title: string;
  subtitle?: ReactNode;
  action?: ReactNode;
  children: ReactNode;
  className?: string;
  id?: string;
}) {
  return (
    <section aria-labelledby={id} className={cn("min-w-0 rounded-lg border border-border bg-surface p-4 sm:p-5", className)}>
      <div className="mb-3 flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <h2 id={id} className="font-sans text-base font-semibold text-fg">
            {title}
          </h2>
          {subtitle ? <p className="mt-0.5 text-xs text-fg-muted">{subtitle}</p> : null}
        </div>
        {action}
      </div>
      {children}
    </section>
  );
}

export function BlockError({ what }: { what: string }) {
  return (
    <p className="flex items-center gap-2 rounded-md border border-danger/30 bg-danger-subtle px-3 py-2 text-sm text-danger">
      <AlertTriangle className="size-4 shrink-0" aria-hidden /> Could not load {what}. Reload to try again.
    </p>
  );
}

export function EmptyNote({ children }: { children: ReactNode }) {
  return <p className="py-8 text-center text-sm text-fg-muted">{children}</p>;
}

/* ───────────────────────── Funnel (meter list) ───────────────────────── */

/**
 * Ordered steps → one hue for every bar, aligned on one baseline, share of the
 * first step at the bar end and step-over-step conversion beside the name.
 */
export function FunnelBars({ steps }: { steps: FunnelStep[] }) {
  if (!steps.length || steps[0].count === 0) return <EmptyNote>No signups in this window.</EmptyNote>;
  return (
    <ol className="space-y-3">
      {steps.map((s, i) => (
        <li key={s.key}>
          <div className="mb-1 flex items-baseline justify-between gap-3 text-sm">
            <span className="min-w-0 truncate text-fg">{s.label}</span>
            <span className="shrink-0 text-xs tabular-nums text-fg-muted">
              <span className="font-semibold text-fg">{s.count.toLocaleString("en-IN")}</span> · {formatPct(s.ofTop)}
              {i > 0 ? <span title={`${s.dropped} dropped since the step before`}> · {formatPct(s.ofPrev)} of previous</span> : null}
            </span>
          </div>
          <div className="h-3 rounded-sm bg-surface-muted" role="presentation">
            <div
              className="h-full rounded-r-sm bg-chart-1"
              style={{ width: `${Math.max(s.count > 0 ? 1 : 0, s.ofTop * 100)}%` }}
              title={`${s.label}: ${s.count} (${formatPct(s.ofTop)} of signups)`}
            />
          </div>
        </li>
      ))}
    </ol>
  );
}

/* ───────────────────────── Retention heatmap ───────────────────────── */

/**
 * Sequential single hue (chart-1 mixed into the surface by rate). Weeks a
 * cohort has not lived through are blank with a dashed-free "not yet" fill.
 * Every cell is focusable and carries its value in a title + sr text.
 */
export function RetentionHeatmap({ data, weeks }: { data: RetentionData; weeks: number }) {
  if (!data.rows.length) return <EmptyNote>No signups in the last 10 weeks.</EmptyNote>;
  const max = Math.max(0.05, ...data.rows.flatMap((r) => r.rates.filter((x): x is number => x !== null)));
  const cell = (rate: number | null, n: number | null, size: number, label: string) => {
    if (rate === null) {
      return (
        <td key={label} className="p-0.5">
          <div className="flex h-8 items-center justify-center rounded-sm bg-surface-muted text-xs text-fg-subtle" title={`${label}: not reached yet`}>
            <span className="sr-only">not reached yet</span>
          </div>
        </td>
      );
    }
    const strength = Math.round(12 + (rate / max) * 88);
    const dark = strength > 55;
    return (
      <td key={label} className="p-0.5">
        <div
          tabIndex={0}
          className={cn(
            "flex h-8 items-center justify-center rounded-sm text-xs font-medium tabular-nums focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
            dark ? "text-brand-fg" : "text-fg"
          )}
          style={{ background: `color-mix(in oklab, var(--chart-1) ${rate === 0 ? 0 : strength}%, var(--surface-muted))` }}
          title={`${label}: ${n ?? 0} of ${size} (${formatPct(rate, 1)})`}
        >
          {formatPct(rate)}
        </div>
      </td>
    );
  };
  return (
    <div className="relative -mx-1 overflow-x-auto">
      <table className="w-full min-w-[34rem] border-separate border-spacing-0 text-left">
        <caption className="sr-only">Share of each signup week active in later weeks</caption>
        <thead>
          <tr className="text-xs text-fg-muted">
            <th scope="col" className="px-1 pb-1 font-medium">Signup week</th>
            <th scope="col" className="px-1 pb-1 text-right font-medium">Members</th>
            {Array.from({ length: weeks }, (_, k) => (
              <th key={k} scope="col" className="px-1 pb-1 text-center font-medium">
                Week {k + 1}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {data.rows.map((r) => (
            <tr key={r.cohort}>
              <th scope="row" className="whitespace-nowrap px-1 text-xs font-medium text-fg">
                {r.cohort}
              </th>
              <td className="px-1 text-right text-xs tabular-nums text-fg-muted">{r.size}</td>
              {r.rates.map((rate, k) => cell(rate, r.retained[k] ?? 0, r.size, `${r.cohort}, week ${k + 1}`))}
            </tr>
          ))}
          <tr>
            <th scope="row" className="px-1 pt-1 text-xs font-semibold text-fg">
              Average
            </th>
            <td />
            {data.average.map((a, k) => (
              <td key={k} className="px-1 pt-1 text-center text-xs font-semibold tabular-nums text-fg">
                {a === null ? "–" : formatPct(a)}
              </td>
            ))}
          </tr>
        </tbody>
      </table>
      <div className="mt-2 flex items-center gap-2 text-xs text-fg-muted" aria-hidden>
        <span>0%</span>
        <span className="h-2 w-28 rounded-full" style={{ background: "linear-gradient(to right, var(--surface-muted), var(--chart-1))" }} />
        <span>{formatPct(max)}</span>
        <span className="ml-3 inline-flex items-center gap-1">
          <span className="size-2.5 rounded-sm bg-surface-muted ring-1 ring-border" /> not reached yet
        </span>
      </div>
    </div>
  );
}

/* ───────────────────────── Ranked bars ───────────────────────── */

/** Ranked horizontal bars, one hue, value at the tip. */
export function RankedBars({
  rows,
  empty,
  unit,
}: {
  rows: { id: string; label: string; value: number; href?: string; hint?: string }[];
  empty: string;
  unit?: string;
}) {
  if (!rows.length) return <EmptyNote>{empty}</EmptyNote>;
  const max = Math.max(1, ...rows.map((r) => r.value));
  return (
    <ul className="space-y-2.5">
      {rows.map((r) => (
        <li key={r.id} title={`${r.label}: ${r.value}${unit ? ` ${unit}` : ""}${r.hint ? ` · ${r.hint}` : ""}`}>
          <div className="mb-1 flex items-baseline justify-between gap-3 text-sm">
            {r.href ? (
              <Link href={r.href} className="min-w-0 truncate text-fg hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                {r.label}
              </Link>
            ) : (
              <span className="min-w-0 truncate text-fg">{r.label}</span>
            )}
            <span className="shrink-0 text-xs font-semibold tabular-nums text-fg">{r.value.toLocaleString("en-IN")}</span>
          </div>
          <div className="h-2 rounded-r-sm bg-chart-1" style={{ width: `${Math.max(1.5, (r.value / max) * 100)}%` }} role="presentation" />
        </li>
      ))}
    </ul>
  );
}

/* ───────────────────────── Needs attention ───────────────────────── */

const healthStyle: Record<CronHealth["health"], { icon: LucideIcon; tone: string; label: string }> = {
  ok: { icon: CheckCircle2, tone: "text-success", label: "On time" },
  late: { icon: Clock, tone: "text-warning", label: "Late" },
  idle: { icon: AlertTriangle, tone: "text-danger", label: "Idle" },
  unknown: { icon: CircleDashed, tone: "text-fg-muted", label: "No record" },
};

function ago(iso: string | null): string {
  if (!iso) return "never";
  const m = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
  if (m < 60) return `${Math.max(1, m)}m ago`;
  if (m < 1440) return `${Math.round(m / 60)}h ago`;
  return `${Math.round(m / 1440)}d ago`;
}

export function AttentionPanel({ a }: { a: Attention }) {
  const items: { label: string; n: number; href: string; hint?: string; serious?: boolean }[] = [
    { label: "Open reports", n: a.openReports, href: "/admin/reports", hint: a.oldestOpenReportAt ? `oldest ${ago(a.oldestOpenReportAt)}` : undefined, serious: true },
    { label: "Posts held for review", n: a.heldPosts, href: "/admin/review", serious: true },
    { label: "College hub requests", n: a.hubRequests, href: "/admin/colleges" },
    { label: "Failed emails, 7 days", n: a.failedEmails7d, href: "/admin/emails", hint: `${a.queuedEmails} still queued` },
  ];
  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
      <ul className="divide-y divide-border rounded-md border border-border">
        {items.map((it) => (
          <li key={it.label}>
            <Link href={it.href} className="flex min-h-12 items-center justify-between gap-3 px-3 py-2 hover:bg-surface-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
              <span className="flex min-w-0 items-center gap-2">
                {it.n > 0 ? (
                  <AlertTriangle className={cn("size-4 shrink-0", it.serious ? "text-danger" : "text-warning")} aria-hidden />
                ) : (
                  <CheckCircle2 className="size-4 shrink-0 text-success" aria-hidden />
                )}
                <span className="min-w-0">
                  <span className="block truncate text-sm text-fg">{it.label}</span>
                  {it.hint ? <span className="block truncate text-xs text-fg-muted">{it.hint}</span> : null}
                </span>
              </span>
              <span className="text-sm font-semibold tabular-nums text-fg">{it.n.toLocaleString("en-IN")}</span>
            </Link>
          </li>
        ))}
      </ul>
      <div>
        <ul className="divide-y divide-border rounded-md border border-border">
          {a.crons.map((c) => {
            const s = healthStyle[c.health];
            const Icon = s.icon;
            return (
              <li key={c.name} className="flex min-h-12 items-center justify-between gap-3 px-3 py-2">
                <span className="min-w-0">
                  <span className="block truncate text-sm text-fg">{c.name}</span>
                  <span className="block truncate text-xs text-fg-muted">
                    every {c.expectEveryMin} min · {c.note} {ago(c.lastAt)}
                  </span>
                </span>
                <span className={cn("inline-flex shrink-0 items-center gap-1 text-xs font-semibold", s.tone)}>
                  <Icon className="size-3.5" aria-hidden /> {s.label}
                </span>
              </li>
            );
          })}
        </ul>
        <p className="mt-2 text-xs text-fg-subtle">
          Cron health is read from each job&apos;s latest database write; a job with nothing to send also shows no record.
          Server errors are not stored in the database, so error spikes are not shown here.
        </p>
      </div>
    </div>
  );
}

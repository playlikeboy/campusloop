import { ArrowDownRight, ArrowRight, ArrowUpRight } from "lucide-react";
import Link from "next/link";
import { compact, formatDelta } from "@/lib/admin/metrics";
import type { Kpi } from "../../_lib/overview-queries";
import { cn } from "@/lib/utils";

/**
 * Stat tile: label, value (proportional figures), signed delta vs a named
 * period, and a sparkline in the de-emphasis ink with the latest point in the
 * accent. Server component: the sparkline is plain SVG with a <title>.
 */
export function KpiTile({ kpi }: { kpi: Kpi }) {
  const body = (
    <>
      <p className="truncate text-xs font-medium text-fg-muted">{kpi.label}</p>
      <p className="mt-1 text-2xl font-semibold leading-none text-fg">{kpi.display ?? compact(kpi.value)}</p>
      <div className="mt-2 flex min-h-5 flex-wrap items-center gap-x-1.5 text-xs">
        {kpi.delta ? <DeltaChip kpi={kpi} /> : null}
        {kpi.delta && kpi.deltaLabel ? <span className="text-fg-subtle">{kpi.deltaLabel}</span> : null}
        {!kpi.delta && kpi.note ? <span className="text-fg-subtle">{kpi.note}</span> : null}
      </div>
      {kpi.spark && kpi.spark.length > 1 ? <Sparkline values={kpi.spark} label={kpi.label} /> : null}
      {kpi.delta && kpi.note ? <p className="mt-1 line-clamp-2 text-xs text-fg-subtle">{kpi.note}</p> : null}
    </>
  );
  const cls = "block h-full rounded-lg border border-border bg-surface p-3.5 sm:p-4";
  return kpi.href ? (
    <Link href={kpi.href} className={cn(cls, "transition-colors hover:border-border-strong focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring")}>
      {body}
    </Link>
  ) : (
    <div className={cls}>{body}</div>
  );
}

function DeltaChip({ kpi }: { kpi: Kpi }) {
  const d = kpi.delta;
  if (!d) return null;
  const good = kpi.upIsGood !== false;
  const tone =
    d.direction === "flat"
      ? "text-fg-muted"
      : (d.direction === "up") === good
        ? "text-success"
        : "text-danger";
  const Icon = d.direction === "up" ? ArrowUpRight : d.direction === "down" ? ArrowDownRight : ArrowRight;
  return (
    <span className={cn("inline-flex shrink-0 items-center gap-0.5 font-semibold", tone)}>
      <Icon className="size-3.5" aria-hidden />
      {formatDelta(d)}
    </span>
  );
}

/** 2px line in the de-emphasis ink; the last segment and end dot in the accent. */
export function Sparkline({ values, label }: { values: number[]; label: string }) {
  const w = 120;
  const h = 28;
  const max = Math.max(1, ...values);
  const step = values.length > 1 ? w / (values.length - 1) : w;
  const pts = values.map((v, i) => [i * step, h - 3 - (v / max) * (h - 6)] as const);
  const line = pts.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(" ");
  const last = pts[pts.length - 1];
  const prev = pts[pts.length - 2] ?? last;
  return (
    <svg viewBox={`-4 0 ${w + 8} ${h}`} className="mt-2 h-7 w-full overflow-visible" role="img" aria-label={`${label} trend`}>
      <title>{`${label}: ${values.join(", ")}`}</title>
      <polyline points={line} fill="none" stroke="var(--fg-subtle)" strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" opacity={0.6} />
      <polyline points={`${prev[0]},${prev[1]} ${last[0]},${last[1]}`} fill="none" stroke="var(--chart-1)" strokeWidth={2} strokeLinecap="round" vectorEffect="non-scaling-stroke" />
      <circle cx={last[0]} cy={last[1]} r={3.5} fill="var(--chart-1)" stroke="var(--surface)" strokeWidth={2} />
    </svg>
  );
}

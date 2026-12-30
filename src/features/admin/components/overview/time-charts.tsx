"use client";

import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

/**
 * Time-series charts for the admin overview. Specs from the dataviz skill:
 * bars <= 24px with 4px rounded data ends, 2px lines, hairline solid grid,
 * axis text in the muted ink, one y-axis, a legend for 2+ series, a hover
 * tooltip that lists every series at the hovered x, and text in text tokens.
 * Categorical order is fixed: chart-1 posts, chart-2 comments,
 * chart-3 confessions, chart-4 messages (validated light and dark).
 */

type Row = Record<string, string | number>;

const axis = { fontSize: 11, fill: "var(--fg-muted)" };

type TipProps = {
  active?: boolean;
  label?: string | number;
  payload?: { dataKey?: string | number | ((d: unknown) => unknown); value?: unknown; name?: string | number; color?: string }[];
};

function ChartTooltip({ active, payload, label }: TipProps) {
  if (!active || !payload?.length) return null;
  return (
    <div className="rounded-md border border-border bg-surface-raised px-3 py-2 text-xs shadow-sm">
      <p className="mb-1 font-medium text-fg-muted">{label}</p>
      <ul className="space-y-0.5">
        {[...payload].reverse().map((p) => (
          <li key={String(p.dataKey)} className="flex items-center gap-2">
            <span className="size-2 shrink-0 rounded-full" style={{ background: p.color }} aria-hidden />
            <span className="font-semibold tabular-nums text-fg">{Number(p.value ?? 0).toLocaleString("en-IN")}</span>
            <span className="text-fg-muted">{p.name}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function LegendRow({ payload }: { payload?: { value?: string; color?: string }[] }) {
  return (
    <ul className="flex flex-wrap justify-end gap-x-4 gap-y-1 pb-2 text-xs text-fg-muted">
      {payload?.map((p) => (
        <li key={p.value} className="flex items-center gap-1.5">
          <span className="size-2.5 rounded-sm" style={{ background: p.color }} aria-hidden />
          {p.value}
        </li>
      ))}
    </ul>
  );
}

/** One series of columns, e.g. signups per day. */
export function ColumnSeries({ data, dataKey, name }: { data: Row[]; dataKey: string; name: string }) {
  return (
    <div className="h-56 w-full" role="img" aria-label={`${name} over time`}>
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ top: 8, right: 4, left: -20, bottom: 0 }} barCategoryGap="20%">
          <CartesianGrid vertical={false} stroke="var(--border)" />
          <XAxis dataKey="label" tick={axis} tickLine={false} axisLine={{ stroke: "var(--border)" }} interval="preserveStartEnd" minTickGap={18} />
          <YAxis tick={axis} tickLine={false} axisLine={false} allowDecimals={false} width={44} />
          <Tooltip content={<ChartTooltip />} cursor={{ fill: "var(--surface-muted)" }} />
          <Bar dataKey={dataKey} name={name} fill="var(--chart-1)" radius={[4, 4, 0, 0]} maxBarSize={24} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

/** One line, e.g. acting members per day. */
export function LineSeriesChart({ data, dataKey, name }: { data: Row[]; dataKey: string; name: string }) {
  return (
    <div className="h-56 w-full" role="img" aria-label={`${name} over time`}>
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={data} margin={{ top: 8, right: 8, left: -20, bottom: 0 }}>
          <CartesianGrid vertical={false} stroke="var(--border)" />
          <XAxis dataKey="label" tick={axis} tickLine={false} axisLine={{ stroke: "var(--border)" }} interval="preserveStartEnd" minTickGap={18} />
          <YAxis tick={axis} tickLine={false} axisLine={false} allowDecimals={false} width={44} />
          <Tooltip content={<ChartTooltip />} cursor={{ stroke: "var(--border-strong)", strokeWidth: 1 }} />
          <Line
            type="monotone"
            dataKey={dataKey}
            name={name}
            stroke="var(--chart-1)"
            strokeWidth={2}
            dot={false}
            activeDot={{ r: 4, fill: "var(--chart-1)", stroke: "var(--surface)", strokeWidth: 2 }}
          />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}

const MIX = [
  { key: "posts", name: "Posts", color: "var(--chart-1)" },
  { key: "comments", name: "Comments", color: "var(--chart-2)" },
  { key: "confessions", name: "Confessions", color: "var(--chart-3)" },
  { key: "messages", name: "Chat messages", color: "var(--chart-4)" },
] as const;

/** Content mix over time: stacked columns, 2px surface gap between segments. */
export function ContentMixChart({ data }: { data: Row[] }) {
  return (
    <div className="h-64 w-full" role="img" aria-label="Posts, comments, confessions and chat messages over time">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ top: 0, right: 4, left: -20, bottom: 0 }} barCategoryGap="20%">
          <CartesianGrid vertical={false} stroke="var(--border)" />
          <XAxis dataKey="label" tick={axis} tickLine={false} axisLine={{ stroke: "var(--border)" }} interval="preserveStartEnd" minTickGap={18} />
          <YAxis tick={axis} tickLine={false} axisLine={false} allowDecimals={false} width={44} />
          <Tooltip content={<ChartTooltip />} cursor={{ fill: "var(--surface-muted)" }} />
          <Legend verticalAlign="top" content={<LegendRow />} />
          {MIX.map((m, i) => (
            <Bar
              key={m.key}
              dataKey={m.key}
              name={m.name}
              stackId="mix"
              fill={m.color}
              stroke="var(--surface)"
              strokeWidth={2}
              maxBarSize={24}
              radius={i === MIX.length - 1 ? [4, 4, 0, 0] : 0}
            />
          ))}
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

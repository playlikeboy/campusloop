import { BarChart3, Download } from "lucide-react";
import type { Metadata } from "next";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import type { PollRunRow } from "@/lib/polls/report";
import { privateMetadata } from "@/lib/seo";
import { AdminPageHeader } from "../_components/admin-page-header";
import { resolveAdminSession } from "../_lib/guard";
import { loadPollReport } from "./data";

export const metadata: Metadata = privateMetadata("Polls");
export const dynamic = "force-dynamic";

function Results({ label, run, options }: { label: string; run: PollRunRow | null; options: string[] }) {
  if (!run) {
    return (
      <div className="rounded-md bg-surface-muted p-3 text-sm text-fg-muted">
        <p className="font-semibold text-fg">{label}</p>
        Not posted yet
      </div>
    );
  }
  const total = run.totalVoters;
  return (
    <div className="space-y-2 rounded-md bg-surface-muted p-3">
      <p className="flex items-center justify-between text-sm font-semibold text-fg">
        {label}
        <span className="font-normal text-fg-muted">
          {total} voters · {run.closedAt ? "closed" : "open"}
        </span>
      </p>
      <ul className="space-y-1.5">
        {options.map((option) => {
          const votes = run.optionCounts.find((o) => o.text === option)?.votes ?? 0;
          const pct = total > 0 ? Math.round((votes / total) * 100) : 0;
          return (
            <li key={option} className="text-sm">
              <div className="flex justify-between gap-2">
                <span className="truncate text-fg">{option}</span>
                <span className="shrink-0 tabular-nums text-fg-muted">
                  {votes} · {pct}%
                </span>
              </div>
              <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-surface">
                <div className="h-full rounded-full bg-brand" style={{ width: `${pct}%` }} />
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

export default async function AdminPollsPage() {
  await resolveAdminSession();
  let rows: Awaited<ReturnType<typeof loadPollReport>> = [];
  let error: string | null = null;
  try {
    rows = await loadPollReport();
  } catch {
    error = "Poll results table is missing. Apply drizzle/manual/0020_telegram.sql.";
  }

  return (
    <div className="space-y-6">
      <AdminPageHeader
        title="Polls"
        description="Scheduled official polls on Telegram and in the app. Product research first."
        icon={BarChart3}
        actions={
          <Button asChild variant="outline" size="sm">
            {/* A CSV download from a route handler, not a page. */}
            {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
            <a href="/admin/polls/export">
              <Download />
              Export CSV
            </a>
          </Button>
        }
      />
      {error && <p className="rounded-md bg-danger-subtle p-3 text-sm text-danger">{error}</p>}
      {!error && rows.length === 0 && (
        <p className="text-sm text-fg-muted">No polls posted yet. The cron posts at most one a day per platform.</p>
      )}
      <ul className="space-y-4">
        {rows.map((row) => (
          <li key={row.poll.id} className="space-y-3 rounded-lg border border-border bg-surface p-4">
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant={row.poll.kind === "research" ? "brand" : "neutral"}>{row.poll.kind}</Badge>
              <span className="text-xs text-fg-muted">
                {row.poll.id} · {row.poll.topic} · {row.totalVoters} voters total
              </span>
            </div>
            <h2 className="text-base font-semibold text-fg">{row.poll.question}</h2>
            <div className="grid gap-3 md:grid-cols-2">
              <Results label="Telegram" run={row.telegram} options={row.poll.options} />
              <Results label="App" run={row.app} options={row.poll.options} />
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}

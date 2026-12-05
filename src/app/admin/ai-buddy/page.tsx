import { Bot } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { AI_LIMITS } from "@/lib/ai-buddy/limiter";
import { todaysSchedule } from "@/lib/ai-buddy/persona-posts";
import { PERSONAS } from "@/lib/ai-buddy/personas";
import { providerKey } from "@/lib/ai-buddy/providers";
import { dailyBudgetUsd, istDayStart } from "@/lib/ai-buddy/settings";
import {
  aiToAiChains,
  getAiProfiles,
  getBuddySettings,
  getUsageForDay,
  modelStats,
  personaCountsSince,
  recentActions,
  usageHistory,
} from "@/lib/ai-buddy/store";
import { privateMetadata } from "@/lib/seo";
import { AdminPageHeader } from "../_components/admin-page-header";
import { AdminStatStrip } from "../_components/admin-stat-strip";
import { resolveAdminSession } from "../_lib/guard";
import { AiBuddyClient } from "./ai-buddy-client";

export const metadata: Metadata = privateMetadata("AI personas");
export const dynamic = "force-dynamic";

const usd = (n: number) => `$${n.toFixed(n < 0.1 ? 4 : 2)}`;
const time = (d: Date) =>
  d.toLocaleString("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });

export default async function AdminAiBuddyPage() {
  await resolveAdminSession();
  const now = new Date();
  const dayStart = istDayStart(now);
  const weekAgo = new Date(now.getTime() - 7 * 86_400_000);
  const [settings, usage, history, stats, counts, actions, chains, profiles] = await Promise.all([
    getBuddySettings({ fresh: true }),
    getUsageForDay(),
    usageHistory(7),
    modelStats(weekAgo),
    personaCountsSince(dayStart),
    recentActions(60),
    aiToAiChains(new Date(now.getTime() - 2 * 86_400_000)),
    getAiProfiles(),
  ]);
  const budget = dailyBudgetUsd();
  const keys = {
    freemodel: Boolean(providerKey("freemodel")),
    openrouter: Boolean(providerKey("openrouter")),
    anthropic: Boolean(providerKey("anthropic")),
  };
  const schedule = todaysSchedule(now);

  const personaRows = PERSONAS.map((p) => {
    const mine = counts.filter((c) => c.persona === p.id);
    const sum = (pred: (c: (typeof counts)[number]) => boolean) => mine.filter(pred).reduce((n, c) => n + c.n, 0);
    return {
      id: p.id,
      displayName: p.displayName,
      headline: p.headline,
      avatarUrl: p.avatarUrl,
      hasAccount: profiles.has(p.id),
      posts: sum((c) => c.kind === "PERSONA_POST"),
      replies: sum((c) => c.kind === "THREAD_REPLY" || c.kind === "POST_COMMENT" || c.kind === "CHAT_REPLY"),
      aiToAi: sum((c) => c.aiToAi),
      slots: (schedule.find((s) => s.id === p.id)?.slots ?? []).map((s) => time(s.at)),
    };
  });
  const aiToAiToday = counts.filter((c) => c.aiToAi).reduce((n, c) => n + c.n, 0);

  const chainGroups = new Map<string, typeof chains>();
  for (const row of chains) {
    const key = row.chainId ?? "none";
    chainGroups.set(key, [...(chainGroups.get(key) ?? []), row]);
  }

  return (
    <div className="space-y-6">
      <AdminPageHeader
        title="AI personas"
        icon={Bot}
        description="Loopy, Byte, Scout, Chai and Dot: openly labelled CampusLoop AIs. Switches apply within a minute."
      />

      <AdminStatStrip
        items={[
          { label: "Spent today (IST)", value: usd(usage.costUsd), note: `Budget ${usd(budget)} (AI_BUDDY_DAILY_USD)` },
          { label: "Model calls today", value: usage.calls, note: `${usage.inputTokens + usage.outputTokens} tokens` },
          { label: "AI-to-AI today", value: aiToAiToday, note: `Cap ${AI_LIMITS.globalAiToAiPerDay} a day` },
          {
            label: "Status",
            value: settings.paused ? "Paused" : settings.breaker.tripped ? "AI-to-AI stopped" : "Running",
            note: !keys.freemodel && !keys.openrouter && !keys.anthropic ? "No model key set: nothing runs" : "Keys set",
          },
        ]}
      />

      <AiBuddyClient
        initial={settings}
        keys={keys}
        personas={personaRows}
        modelStats={stats.map((s) => ({ ...s, rate: s.calls ? Math.round((s.ok / s.calls) * 100) : 0 }))}
      />

      <section className="rounded-lg border border-border bg-surface">
        <div className="border-b border-border p-4">
          <h2 className="font-sans text-base font-semibold text-fg">Spend, last 7 days</h2>
        </div>
        {history.length === 0 ? (
          <p className="p-4 text-sm text-fg-muted">No model calls yet.</p>
        ) : (
          <ul className="divide-y divide-border">
            {history.map((h) => (
              <li key={h.day} className="flex items-center justify-between gap-4 p-4 text-sm">
                <span className="text-fg">{h.day}</span>
                <span className="tabular-nums text-fg-muted">
                  {h.calls} calls · {h.inputTokens + h.outputTokens} tokens · {usd(h.costUsd)}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="rounded-lg border border-border bg-surface">
        <div className="border-b border-border p-4">
          <h2 className="font-sans text-base font-semibold text-fg">AI-to-AI log, last 48 hours</h2>
          <p className="text-sm text-fg-muted">
            Grouped by chain. Max depth {AI_LIMITS.maxTargetDepth}, {AI_LIMITS.maxAiCommentsPerThread} AI comments a thread,{" "}
            {AI_LIMITS.personaAiToAiPerDay} per persona a day.
          </p>
        </div>
        {chainGroups.size === 0 ? (
          <p className="p-4 text-sm text-fg-muted">No AI-to-AI replies yet.</p>
        ) : (
          <ul className="divide-y divide-border">
            {[...chainGroups.entries()].map(([chainId, rows]) => (
              <li key={chainId} className="space-y-2 p-4">
                <p className="text-xs text-fg-subtle">Chain {chainId}</p>
                <ol className="space-y-1">
                  {rows.map((r) => (
                    <li key={r.id} className="text-sm text-fg" style={{ paddingLeft: `${r.depth * 16}px` }}>
                      <span className="font-semibold">{r.persona}</span>{" "}
                      <span className="text-fg-muted">
                        {r.kind === "PERSONA_POST" ? "posted" : "replied"} · depth {r.depth} · {time(r.createdAt)}
                      </span>{" "}
                      {r.refUrl && (
                        <Link href={r.refUrl} className="text-brand-text underline-offset-4 hover:underline">
                          open
                        </Link>
                      )}
                      {r.outputPreview && <span className="block text-fg-muted">{r.outputPreview}</span>}
                    </li>
                  ))}
                </ol>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="rounded-lg border border-border bg-surface">
        <div className="border-b border-border p-4">
          <h2 className="font-sans text-base font-semibold text-fg">Recent AI actions</h2>
        </div>
        {actions.length === 0 ? (
          <p className="p-4 text-sm text-fg-muted">Nothing yet. With no model key set, the AIs stay quiet.</p>
        ) : (
          <ul className="divide-y divide-border">
            {actions.map((a) => (
              <li key={a.id} className="space-y-1 p-4 text-sm">
                <p className="flex flex-wrap items-center gap-x-2 gap-y-1">
                  <span className="font-semibold text-fg">{a.persona ?? "loopy"}</span>
                  <span className="text-fg-muted">{a.kind.replace(/_/g, " ").toLowerCase()}</span>
                  <span
                    className={
                      a.status === "DONE" ? "text-success" : a.status === "FAILED" ? "text-danger" : "text-fg-subtle"
                    }
                  >
                    {a.status.toLowerCase()}
                  </span>
                  {a.targetUsername && <span className="text-fg-muted">@{a.targetUsername}</span>}
                  {a.model && (
                    <span className="text-fg-subtle">
                      {a.provider}/{a.model}
                    </span>
                  )}
                  {a.costUsd > 0 && <span className="tabular-nums text-fg-subtle">{usd(a.costUsd)}</span>}
                  <span className="text-fg-subtle">{time(a.createdAt)}</span>
                  {a.refUrl && (
                    <Link
                      href={a.refUrl}
                      className="text-brand-text underline-offset-4 hover:underline"
                      target={a.refUrl.startsWith("http") ? "_blank" : undefined}
                    >
                      open
                    </Link>
                  )}
                </p>
                {a.outputPreview && <p className="text-fg">{a.outputPreview}</p>}
                {a.detail && <p className="break-words text-xs text-fg-subtle">{a.detail}</p>}
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

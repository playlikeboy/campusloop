"use client";

import { Check } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { toast } from "sonner";
import { LockedPerk } from "@/features/plans/components/locked-perk";
import { BoardPage } from "@/features/shell/components/board-page";
import { Badge } from "@/ui/badge";
import { Button } from "@/ui/button";
import type { PlanId } from "@/lib/plans/catalog";
import { PROFILE_THEMES, type ProfileThemeKey } from "@/lib/plans/themes";
import { cn } from "@/lib/utils";
import { SettingsSection } from "@/app/(app)/(main)/settings/settings-ui";

export interface ReceiptRow {
  id: string;
  date: string;
  plan: string;
  period: string;
  amount: string;
  status: string;
}

/** Swatch fill per theme; token utilities only. */
const SWATCH: Record<ProfileThemeKey, string> = {
  brand: "bg-brand",
  reward: "bg-reward",
  crush: "bg-crush",
  verified: "bg-verified",
  success: "bg-success",
  warning: "bg-warning",
};

export function PlanSettingsClient({
  plan,
  planLabel,
  expiresLabel,
  lapsedLabel,
  daysLeft,
  canTheme,
  theme,
  receipts,
}: {
  plan: PlanId;
  planLabel: string;
  expiresLabel: string | null;
  lapsedLabel: string | null;
  daysLeft: number;
  canTheme: boolean;
  theme: string | null;
  receipts: ReceiptRow[];
}) {
  const [current, setCurrent] = useState<string | null>(theme);
  const [saving, setSaving] = useState<string | null>(null);

  async function pickTheme(key: ProfileThemeKey | null) {
    setSaving(key ?? "none");
    try {
      const res = await fetch("/api/plans/theme", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ theme: key }),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) throw new Error(data.error || "Couldn't save that theme.");
      setCurrent(key);
      toast.success(key ? "Theme saved" : "Theme cleared");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Couldn't save that theme.");
    } finally {
      setSaving(null);
    }
  }

  return (
    <BoardPage title="Your plan" back={{ href: "/settings", label: "Back to settings" }}>
      <div className="space-y-6">
        <SettingsSection id="plan-current" title="Current plan">
          <div className="space-y-3 p-4">
            <div className="flex items-center gap-2">
              <span className="text-xl font-semibold text-fg">CampusLoop {planLabel}</span>
              {plan !== "FREE" && <Badge variant={plan === "PRO" ? "reward" : "brand"}>{planLabel}</Badge>}
            </div>
            {plan === "FREE" ? (
              <p className="text-sm text-fg-muted">
                {lapsedLabel
                  ? `Your last pass ended on ${lapsedLabel}. Buy another any time, no subscription.`
                  : "You're on Free. Everything core stays free, forever."}
              </p>
            ) : (
              <p className="text-sm text-fg-muted">
                Ends <span className="font-semibold text-fg">{expiresLabel}</span> ({daysLeft}{" "}
                {daysLeft === 1 ? "day" : "days"} left). It's a one-time pass, so it won't renew or charge you again.
              </p>
            )}
            <div className="flex flex-wrap gap-2 pt-1">
              <Button asChild>
                <Link href="/pricing">
                  {plan === "FREE" ? "See Plus and Pro" : plan === "PLUS" ? "Renew or go Pro" : "Renew Pro"}
                </Link>
              </Button>
              <Button asChild variant="ghost">
                <Link href="/refunds">Refund policy</Link>
              </Button>
            </div>
            {plan !== "FREE" && (
              <p className="text-xs text-fg-subtle">Buying again adds days on top of what you have left.</p>
            )}
          </div>
        </SettingsSection>

        <SettingsSection id="plan-theme" title="Profile theme">
          {canTheme ? (
            <div className="space-y-3 p-4">
              <p className="text-sm text-fg-muted">Pick an accent for your profile and avatar ring.</p>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                {PROFILE_THEMES.map((t) => {
                  const selected = current === t.key;
                  return (
                    <button
                      key={t.key}
                      type="button"
                      onClick={() => pickTheme(t.key)}
                      disabled={saving !== null}
                      aria-pressed={selected}
                      className={cn(
                        "flex min-h-11 items-center gap-2 rounded-lg border p-2.5 text-left text-sm font-medium text-fg transition-ui hover:bg-surface-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60",
                        selected ? "border-brand bg-brand-subtle" : "border-border bg-surface"
                      )}
                    >
                      <span className={cn("size-5 shrink-0 rounded-full ring-2 ring-offset-2 ring-offset-surface", SWATCH[t.key], t.ringClass)} />
                      <span className="min-w-0 flex-1 truncate">{t.label}</span>
                      {selected && <Check className="size-4 text-brand-text" aria-hidden="true" />}
                    </button>
                  );
                })}
              </div>
              {current && (
                <Button variant="ghost" size="sm" onClick={() => pickTheme(null)} disabled={saving !== null}>
                  Use the default look
                </Button>
              )}
            </div>
          ) : (
            <div className="p-3">
              <LockedPerk perk="profile_themes" />
            </div>
          )}
        </SettingsSection>

        <SettingsSection id="plan-receipts" title="Receipts">
          {receipts.length === 0 ? (
            <p className="p-4 text-sm text-fg-muted">No purchases yet.</p>
          ) : (
            <ul className="divide-y divide-border">
              {receipts.map((r) => (
                <li key={r.id} className="flex items-start justify-between gap-3 p-4">
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-fg">
                      {r.plan} <span className="font-normal text-fg-muted">({r.period})</span>
                    </p>
                    <p className="text-xs text-fg-muted">{r.date}</p>
                    <p className="truncate text-xs text-fg-subtle">Receipt {r.id}</p>
                  </div>
                  <div className="shrink-0 text-right">
                    <p className="text-sm font-semibold tabular-nums text-fg">{r.amount}</p>
                    <Badge variant={r.status === "Paid" ? "success" : r.status === "Refunded" ? "neutral" : "danger"}>
                      {r.status}
                    </Badge>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </SettingsSection>
      </div>
    </BoardPage>
  );
}

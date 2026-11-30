"use client";

import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { SEASON_ROUTE, SEASON_STORAGE } from "@/constants/seasons";
import type { SeasonSetting, SeasonStatus } from "@/lib/seasons";
import { cn } from "@/lib/utils";
import { updateActiveSeason } from "./actions";

export interface SeasonRow {
  id: string;
  name: string;
  tagline: string;
  dates: string;
  days: number;
  status: SeasonStatus;
  decoration: string;
  challenges: number;
  swatches: Array<{ label: string; value: string }>;
}

const STATUS_LABEL: Record<SeasonStatus, string> = { live: "In its dates now", upcoming: "Upcoming", ended: "Ended" };

function readPreview(): string | null {
  try {
    return localStorage.getItem(SEASON_STORAGE.preview);
  } catch {
    return null;
  }
}

export function SeasonsClient({
  initial,
  rows,
  byDateId,
}: {
  initial: SeasonSetting;
  rows: SeasonRow[];
  /** The season the calendar picks today, if any. */
  byDateId: string | null;
}) {
  const [setting, setSetting] = useState<SeasonSetting>(initial);
  const [saving, setSaving] = useState<string | null>(null);
  const [preview, setPreview] = useState<string | null>(null);

  useEffect(() => {
    setPreview(readPreview());
  }, []);

  const name = (id: string | null) => rows.find((r) => r.id === id)?.name ?? null;
  const showing =
    setting === "off"
      ? "Seasons are off. Everyone sees the standard look."
      : setting === "auto"
        ? byDateId
          ? `By date. ${name(byDateId)} is showing now.`
          : "By date. No season is in its dates today, so the standard look is showing."
        : `${name(setting)} is forced on, whatever the date.`;

  async function choose(next: SeasonSetting) {
    if (next === setting) return;
    setSaving(next);
    try {
      const saved = await updateActiveSeason(next);
      setSetting(saved);
      toast.success("Saved. It applies everywhere within a minute.");
    } catch {
      toast.error("Couldn't save. Check you're still signed in as an admin.");
    } finally {
      setSaving(null);
    }
  }

  function startPreview(id: string) {
    try {
      localStorage.setItem(SEASON_STORAGE.preview, id);
    } catch {
      toast.error("This browser blocks storage, so preview can't be saved.");
      return;
    }
    setPreview(id);
    window.open(`${SEASON_ROUTE}?season=${id}`, "_blank", "noopener");
  }

  function stopPreview() {
    try {
      localStorage.removeItem(SEASON_STORAGE.preview);
    } catch {
      // nothing stored
    }
    setPreview(null);
    toast.success("Preview stopped. Reload open tabs to see the live look.");
  }

  return (
    <div className="space-y-6">
      <section aria-labelledby="season-mode" className="rounded-lg border border-border bg-surface">
        <div className="space-y-1 border-b border-border p-4">
          <h2 id="season-mode" className="font-sans text-base font-semibold text-fg">
            What everyone sees
          </h2>
          <p className="text-sm text-fg-muted" aria-live="polite">
            {showing}
          </p>
        </div>
        <div className="flex flex-wrap gap-2 p-4">
          <Button
            variant={setting === "auto" ? "primary" : "secondary"}
            aria-pressed={setting === "auto"}
            loading={saving === "auto"}
            disabled={saving !== null}
            onClick={() => void choose("auto")}
          >
            Auto (by date)
          </Button>
          <Button
            variant={setting === "off" ? "primary" : "secondary"}
            aria-pressed={setting === "off"}
            loading={saving === "off"}
            disabled={saving !== null}
            onClick={() => void choose("off")}
          >
            Off
          </Button>
        </div>
      </section>

      {preview && (
        <section className="flex flex-wrap items-center justify-between gap-3 rounded-lg bg-reward-subtle p-4 text-reward-text">
          <p className="text-sm font-semibold">
            This browser is previewing {preview === "off" ? "seasons off" : (name(preview) ?? preview)}. Nobody else sees it.
          </p>
          <Button variant="secondary" onClick={stopPreview}>
            Stop preview
          </Button>
        </section>
      )}

      <section aria-labelledby="season-list" className="rounded-lg border border-border bg-surface">
        <div className="border-b border-border p-4">
          <h2 id="season-list" className="font-sans text-base font-semibold text-fg">
            All seasons
          </h2>
          <p className="text-sm text-fg-muted">
            Force shows one season to everyone until you go back to Auto. Preview shows it only in this browser.
          </p>
        </div>
        <ul className="divide-y divide-border">
          {rows.map((row) => {
            const forced = setting === row.id;
            const showingNow = forced || (setting === "auto" && byDateId === row.id);
            return (
              <li key={row.id} className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
                <div className="min-w-0 space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-base font-semibold text-fg">{row.name}</span>
                    <span
                      className={cn(
                        "rounded-full px-2.5 py-0.5 text-xs font-semibold",
                        showingNow ? "bg-success-subtle text-success" : "bg-surface-muted text-fg-muted"
                      )}
                    >
                      {showingNow ? (forced ? "Forced on" : "Showing now") : STATUS_LABEL[row.status]}
                    </span>
                  </div>
                  <p className="text-sm text-fg-muted">{row.tagline}</p>
                  <p className="text-sm text-fg-muted">
                    <span className="text-fg">{row.dates}</span> · {row.days} days · {row.challenges} challenges ·{" "}
                    {row.decoration === "none" ? "no decoration" : row.decoration.replace("-", " ")}
                  </p>
                  <ul className="flex flex-wrap gap-1.5" aria-label={`${row.name} colours`}>
                    {row.swatches.map((s) => (
                      <li
                        key={s.label}
                        title={s.label}
                        className="size-7 rounded-sm border border-border-strong"
                        style={{ background: s.value }}
                      >
                        <span className="sr-only">{s.label}</span>
                      </li>
                    ))}
                  </ul>
                </div>
                <div className="flex shrink-0 flex-wrap gap-2">
                  <Button variant="ghost" disabled={saving !== null} onClick={() => startPreview(row.id)}>
                    Preview
                  </Button>
                  <Button
                    variant={forced ? "primary" : "secondary"}
                    aria-pressed={forced}
                    loading={saving === row.id}
                    disabled={saving !== null}
                    onClick={() => void choose(forced ? "auto" : row.id)}
                  >
                    {forced ? "Forced (tap for Auto)" : "Force"}
                  </Button>
                </div>
              </li>
            );
          })}
        </ul>
      </section>
    </div>
  );
}

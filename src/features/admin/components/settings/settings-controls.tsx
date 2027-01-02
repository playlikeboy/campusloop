"use client";

import { useRouter } from "next/navigation";
import { type ReactNode, useState, useTransition } from "react";
import { toast } from "sonner";
import { ConfirmDialog } from "@/ui/confirm-dialog";
import { Switch } from "@/ui/switch";
import type { BannerTone, MaintenanceBanner } from "@/server/platform/platform-flags";
import { cn } from "@/lib/utils";
import { settled } from "@/features/admin/lib/settled";
import { type SettingResult, saveMaintenanceBanner, setSeededPostsVisible, setSignupsOpen } from "@/server/admin/actions/settings";

export function SettingsControls({
  maintenance,
  signupsOpen,
  seededVisible,
}: {
  maintenance: MaintenanceBanner;
  signupsOpen: boolean;
  seededVisible: boolean;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [banner, setBanner] = useState(maintenance);
  const [confirm, setConfirm] = useState<null | { title: string; desc: string; run: () => Promise<SettingResult> }>(null);

  const exec = (fn: () => Promise<SettingResult>) =>
    start(async () => {
      const r = await settled(fn());
      if (r.ok) {
        toast.success(r.message);
        setConfirm(null);
        router.refresh();
      } else toast.error(r.error);
    });

  const dirty = banner.enabled !== maintenance.enabled || banner.message !== maintenance.message || banner.tone !== maintenance.tone;

  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <Panel title="Maintenance banner" desc="A notice above every app page, for downtime or incidents.">
        <label className="flex min-h-10 items-center justify-between gap-3 text-sm text-fg">
          Show the banner
          <Switch checked={banner.enabled} onCheckedChange={(v: boolean) => setBanner((b) => ({ ...b, enabled: v }))} aria-label="Show the banner" />
        </label>
        <label className="mt-2 block space-y-1 text-xs text-fg-muted">
          Text ({banner.message.length}/280)
          <textarea
            value={banner.message}
            onChange={(e) => setBanner((b) => ({ ...b, message: e.target.value }))}
            maxLength={280}
            rows={2}
            className="w-full rounded-md border border-border bg-surface px-3 py-2 text-sm text-fg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            placeholder="Chat is slow right now. We're on it."
          />
        </label>
        <fieldset className="mt-2 flex flex-wrap gap-1.5">
          <legend className="mb-1 text-xs text-fg-muted">Tone</legend>
          {(["info", "warning", "danger"] as BannerTone[]).map((t) => (
            <button
              key={t}
              type="button"
              aria-pressed={banner.tone === t}
              onClick={() => setBanner((b) => ({ ...b, tone: t }))}
              className={cn(
                "h-9 rounded-md border px-3 text-sm capitalize",
                banner.tone === t ? "border-brand bg-brand-subtle text-brand-text" : "border-border text-fg-muted hover:text-fg"
              )}
            >
              {t}
            </button>
          ))}
        </fieldset>
        <div className="mt-3 flex justify-end">
          <button
            type="button"
            disabled={!dirty || pending}
            onClick={() =>
              setConfirm({
                title: banner.enabled ? "Publish this banner?" : "Turn the banner off?",
                desc: banner.enabled ? `Every member sees: "${banner.message}"` : "The notice disappears for everyone.",
                run: () => saveMaintenanceBanner(banner),
              })
            }
            className="h-10 rounded-md bg-brand px-4 text-sm font-medium text-brand-fg hover:bg-brand-hover disabled:opacity-40"
          >
            Save banner
          </button>
        </div>
      </Panel>

      <div className="space-y-4">
        <Panel title="Sign-ups" desc="When paused, new accounts see a 'sign-ups are paused' page at onboarding. Existing members are not affected.">
          <ToggleRow
            label={signupsOpen ? "Sign-ups are open" : "Sign-ups are paused"}
            checked={signupsOpen}
            disabled={pending}
            onChange={(v) =>
              setConfirm({
                title: v ? "Open sign-ups?" : "Pause sign-ups?",
                desc: v ? "New people can create profiles again." : "Nobody new can finish onboarding until you open them again.",
                run: () => setSignupsOpen(v),
              })
            }
          />
        </Panel>
        <Panel title="Seeded posts in feeds" desc="Demo and seed content made before launch. Hide it to show only real members' posts.">
          <ToggleRow
            label={seededVisible ? "Seeded posts are shown" : "Seeded posts are hidden"}
            checked={seededVisible}
            disabled={pending}
            onChange={(v) =>
              setConfirm({
                title: v ? "Show seeded posts?" : "Hide seeded posts?",
                desc: "Feeds change for everyone within a few seconds.",
                run: () => setSeededPostsVisible(v),
              })
            }
          />
        </Panel>
      </div>

      <ConfirmDialog
        isOpen={confirm !== null}
        title={confirm?.title ?? ""}
        description={confirm?.desc}
        variant="warning"
        confirmText="Confirm"
        isLoading={pending}
        onClose={() => !pending && setConfirm(null)}
        onConfirm={() => {
          if (confirm) exec(confirm.run);
        }}
      />
    </div>
  );
}

function Panel({ title, desc, children }: { title: string; desc: string; children: ReactNode }) {
  return (
    <section className="board-sheet p-4">
      <h2 className="text-lg text-fg">{title}</h2>
      <p className="mb-3 text-xs text-fg-muted">{desc}</p>
      {children}
    </section>
  );
}

function ToggleRow({ label, checked, onChange, disabled }: { label: string; checked: boolean; onChange: (v: boolean) => void; disabled?: boolean }) {
  return (
    <label className="flex min-h-10 items-center justify-between gap-3 text-sm text-fg">
      {label}
      <Switch checked={checked} disabled={disabled} onCheckedChange={(v: boolean) => onChange(v)} aria-label={label} />
    </label>
  );
}

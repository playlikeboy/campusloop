"use client";

import { AlertTriangle, Bell, Loader2, Mail, Play, Power, RotateCcw, Save, Send, Users } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { Badge } from "@/ui/badge";
import { Button } from "@/ui/button";
import { Checkbox } from "@/ui/checkbox";
import { ConfirmDialog } from "@/ui/confirm-dialog";
import { fieldClassName, Input } from "@/ui/input";
import { SegmentedControl } from "@/ui/segmented-control";
import { Switch } from "@/ui/switch";
import { renderCampaignEmail } from "@/lib/email-campaigns/render";
import { DEFAULT_SEGMENT, type SegmentSpec } from "@/lib/email-campaigns/segment-spec";
import type { LearnedSummary, VariantResult } from "@/server/nudges/analytics";
import { type PausedTrigger, renderNudge } from "@/lib/nudges/engine";
import { NUDGE_TEMPLATES, type NudgeTemplate, type NudgeTrigger, SAMPLE_VARS, TEMPLATE_BY_KEY } from "@/lib/nudges/templates";
import { cn } from "@/lib/utils";
import { settled } from "@/features/admin/lib/settled";
import { SegmentBuilder } from "@/features/admin/components/emails/segment-builder";
import {
  countNudgeAudience,
  drainNudgesNow,
  previewAutopilotRun,
  resumeNudgeTrigger,
  saveNudgeSettings,
  sendManualNudge,
  sendNudgeTestToMe,
  setNudgeAutopilot,
  setNudgeNewMemberAutopilot,
  setNudgeTemplateEnabled,
} from "@/server/admin/actions/nudges";

export interface NudgeSettingsView {
  autopilot: boolean;
  newMemberAutopilot: boolean;
  pushDailyCap: number;
  emailDailyCap: number;
  quietStart: string;
  quietEnd: string;
  emailEnabled: boolean;
  disabledTemplates: string[];
  paused: Record<string, PausedTrigger>;
}

interface NudgesClientProps {
  settings: NudgeSettingsView;
  lastRun: string | null;
  results: VariantResult[];
  summary: LearnedSummary;
  colleges: { id: string; name: string; students: number }[];
  branches: { value: string; students: number }[];
  migrationMissing: boolean;
}

const labelCls = "text-sm font-semibold text-fg";
const hintCls = "text-xs text-fg-muted";
const SEND_UNKNOWN = "The server didn't answer. Check whether the nudges went out before you send again.";
const cardCls = "board-sheet p-4 sm:p-5 space-y-4";

const TRIGGER_LABEL: Record<NudgeTrigger, string> = {
  inactive: "Away",
  streak: "Streak",
  chats: "Chats",
  campus: "Campus",
  season: "Season",
  setup: "Setup",
  weekend: "Weekend",
  birthday: "Birthday",
  ask: "Ask",
  crush: "Crush",
  events: "Events",
  new_member: "New member",
  course: "Course",
};

const pct = (n: number | null | undefined) => (n === null || n === undefined ? "–" : `${(n * 100).toFixed(1)}%`);
const hourLabel = (h: number) => `${String(h).padStart(2, "0")}:00`;
const fmt = (n: number) => n.toLocaleString("en-IN");

function Card({ id, title, hint, actions, children }: { id: string; title: string; hint?: string; actions?: React.ReactNode; children: React.ReactNode }) {
  return (
    <section className={cardCls} aria-labelledby={id}>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0 space-y-0.5">
          <h2 id={id} className="text-lg text-fg">{title}</h2>
          {hint && <p className={hintCls}>{hint}</p>}
        </div>
        {actions}
      </div>
      {children}
    </section>
  );
}

function Field({ id, label, hint, children }: { id: string; label: string; hint?: string; children: React.ReactNode }) {
  return (
    <div className="space-y-1.5">
      <label htmlFor={id} className={labelCls}>
        {label}
      </label>
      {children}
      {hint && <p className={hintCls}>{hint}</p>}
    </div>
  );
}

/** A lock-screen style notification card. */
function PushCard({ title, body }: { title: string; body: string }) {
  return (
    <div className="flex gap-3 rounded-xl bg-surface-raised p-3 shadow-sm">
      <div className="flex size-9 shrink-0 items-center justify-center rounded-md bg-brand text-brand-fg">
        <Bell className="size-4" aria-hidden />
      </div>
      <div className="min-w-0 flex-1">
        <div className="flex items-center justify-between gap-2 text-xs text-fg-muted">
          <span className="font-semibold">CampusLoop</span>
          <span>now</span>
        </div>
        <p className="truncate text-sm font-semibold text-fg">{title}</p>
        <p className="line-clamp-2 text-sm text-fg-muted">{body}</p>
      </div>
    </div>
  );
}

// ─── Autopilot ───────────────────────────────────────────────────────────

type PreviewResult = Extract<Awaited<ReturnType<typeof previewAutopilotRun>>, { ok: true }>["result"];

function AutopilotCard({ settings, lastRun, disabled }: { settings: NudgeSettingsView; lastRun: string | null; disabled: boolean }) {
  const router = useRouter();
  const [on, setOn] = useState(settings.autopilot);
  const [newOn, setNewOn] = useState(settings.newMemberAutopilot);
  const [toggling, setToggling] = useState(false);
  const [form, setForm] = useState({
    pushDailyCap: String(settings.pushDailyCap),
    emailDailyCap: String(settings.emailDailyCap),
    quietStart: settings.quietStart,
    quietEnd: settings.quietEnd,
    emailEnabled: settings.emailEnabled,
  });
  const [saving, setSaving] = useState(false);
  const [previewing, setPreviewing] = useState(false);
  const [preview, setPreview] = useState<PreviewResult | null>(null);

  async function toggle(next: boolean) {
    setToggling(true);
    const res = await settled(setNudgeAutopilot(next));
    setToggling(false);
    if (!res.ok) {
      toast.error(res.error);
      return;
    }
    setOn(next);
    toast.success(next ? "Autopilot is on. It runs every hour." : "Autopilot is off. Nothing will be sent automatically.");
    router.refresh();
  }

  async function toggleNewMembers(next: boolean) {
    setToggling(true);
    const res = await settled(setNudgeNewMemberAutopilot(next));
    setToggling(false);
    if (!res.ok) {
      toast.error(res.error);
      return;
    }
    setNewOn(next);
    toast.success(next ? "New-member and course reminders are on." : "New-member and course reminders are off.");
    router.refresh();
  }

  async function save() {
    setSaving(true);
    const res = await settled(saveNudgeSettings({
      pushDailyCap: Number(form.pushDailyCap),
      emailDailyCap: Number(form.emailDailyCap),
      quietStart: form.quietStart,
      quietEnd: form.quietEnd,
      emailEnabled: form.emailEnabled,
    }));
    setSaving(false);
    if (!res.ok) toast.error(res.error);
    else {
      toast.success("Settings saved");
      router.refresh();
    }
  }

  async function runPreview() {
    setPreviewing(true);
    const res = await settled(previewAutopilotRun());
    setPreviewing(false);
    if (!res.ok) toast.error(res.error);
    else setPreview(res.result);
  }

  const skipped = preview ? Object.entries(preview.skipped).sort((a, b) => b[1] - a[1]).slice(0, 6) : [];

  return (
    <Card id="nudge-autopilot" title="Autopilot" hint="Runs every hour. Only real students, only true numbers, inside every cap.">
      <div className="flex items-center justify-between gap-4 rounded-md bg-surface-muted p-3">
        <div className="flex min-w-0 items-center gap-3">
          <Power className={cn("size-5 shrink-0", on ? "text-verified-text" : "text-fg-muted")} aria-hidden />
          <div className="min-w-0">
            <p className="text-sm font-semibold text-fg">{on ? "On: sending automatically" : "Off: nothing is sent automatically"}</p>
            <p className="truncate text-xs text-fg-muted">
              {lastRun ? `Last run ${new Date(lastRun).toLocaleString("en-IN")}` : "Has not run yet"}
            </p>
          </div>
        </div>
        <Switch
          aria-label="Autopilot"
          checked={on}
          disabled={toggling || disabled}
          onCheckedChange={(v: boolean) => toggle(v)}
        />
      </div>

      <div className="flex items-center justify-between gap-4 rounded-md bg-surface-muted p-3">
        <div className="min-w-0">
          <p className="text-sm font-semibold text-fg">New members and unfinished courses</p>
          <p className="text-xs text-fg-muted">
            {on
              ? "The autopilot above already covers these."
              : newOn
                ? "On: day 1 and 2 nudges, and course reminders after 3, 7 and 14 quiet days, go out even with the autopilot off."
                : "Off: no automatic nudges for new members or unfinished courses."}
          </p>
        </div>
        <Switch
          aria-label="New-member and course reminders"
          checked={newOn}
          disabled={toggling || disabled}
          onCheckedChange={(v: boolean) => toggleNewMembers(v)}
        />
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <Field id="nudge-push-cap" label="Pushes per day (everyone)">
          <Input
            id="nudge-push-cap"
            type="number"
            inputMode="numeric"
            min={0}
            value={form.pushDailyCap}
            onChange={(e) => setForm((f) => ({ ...f, pushDailyCap: e.target.value }))}
          />
        </Field>
        <Field id="nudge-email-cap" label="Emails per day (everyone)">
          <Input
            id="nudge-email-cap"
            type="number"
            inputMode="numeric"
            min={0}
            value={form.emailDailyCap}
            onChange={(e) => setForm((f) => ({ ...f, emailDailyCap: e.target.value }))}
          />
        </Field>
        <Field id="nudge-quiet-start" label="Quiet from (IST)">
          <Input id="nudge-quiet-start" type="time" value={form.quietStart} onChange={(e) => setForm((f) => ({ ...f, quietStart: e.target.value }))} />
        </Field>
        <Field id="nudge-quiet-end" label="Quiet until (IST)">
          <Input id="nudge-quiet-end" type="time" value={form.quietEnd} onChange={(e) => setForm((f) => ({ ...f, quietEnd: e.target.value }))} />
        </Field>
      </div>
      <label className="flex min-h-11 items-center gap-3 text-sm text-fg">
        <Checkbox checked={form.emailEnabled} onCheckedChange={(v) => setForm((f) => ({ ...f, emailEnabled: v === true }))} />
        Send emails too (only templates that have one)
      </label>
      <p className={hintCls}>
        Per student, always: 1 push a day and 3 a week, 1 email a week, never the same template twice in 14 days, nothing within 20 hours
        of their last visit for &quot;missed you&quot; types. Streak reminders go out 19:00 to 22:00 only.
      </p>
      <div className="flex flex-wrap gap-2 border-t border-border pt-4">
        <Button type="button" variant="secondary" loading={saving} disabled={disabled} onClick={save}>
          <Save /> Save settings
        </Button>
        <Button type="button" variant="outline" loading={previewing} disabled={disabled} onClick={runPreview}>
          <Play /> Preview this hour
        </Button>
      </div>

      {preview && (
        <div className="space-y-3 rounded-md border border-border p-3" aria-live="polite">
          <p className="text-sm text-fg">
            <span className="font-semibold">{fmt(preview.plannedCount)}</span> would get a nudge now ({preview.istTime}), out of{" "}
            {fmt(preview.considered)} looked at. Used today: {fmt(preview.caps.push.usedToday)}/{fmt(preview.caps.push.cap)} pushes,{" "}
            {fmt(preview.caps.email.usedToday)}/{fmt(preview.caps.email.cap)} emails.
          </p>
          {preview.openTemplates.length === 0 && <p className={hintCls}>No template is in its send window right now.</p>}
          {skipped.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {skipped.map(([reason, n]) => (
                <Badge key={reason} variant="neutral">
                  {reason.replace(/_/g, " ")}: {fmt(n)}
                </Badge>
              ))}
            </div>
          )}
          {preview.sample.length > 0 && (
            <ul className="space-y-2">
              {preview.sample.slice(0, 4).map((p, i) => (
                <li key={`${p.templateKey}-${i}`} className="space-y-1">
                  <p className={hintCls}>
                    {TEMPLATE_BY_KEY[p.templateKey]?.name ?? p.templateKey} · variant {p.variant} · {p.channel}
                  </p>
                  <PushCard title={p.title} body={p.body} />
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </Card>
  );
}

// ─── Learned ─────────────────────────────────────────────────────────────

function LearnedCard({ summary, paused }: { summary: LearnedSummary; paused: Record<string, PausedTrigger> }) {
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);
  const pausedList = Object.entries(paused);

  async function resume(key: string) {
    setBusy(key);
    const res = await settled(resumeNudgeTrigger(key));
    setBusy(null);
    if (!res.ok) toast.error(res.error);
    else {
      toast.success("Resumed");
      router.refresh();
    }
  }

  return (
    <Card id="nudge-learned" title="What the autopilot learned" hint="Last 7 days. It shifts traffic to the copy and hours that bring people back.">
      <dl className="grid grid-cols-3 gap-3">
        <div className="rounded-md bg-surface-muted p-3">
          <dt className={hintCls}>Sent</dt>
          <dd className="text-xl font-semibold text-fg">{fmt(summary.totalSends)}</dd>
        </div>
        <div className="rounded-md bg-surface-muted p-3">
          <dt className={hintCls}>Came back in 48h</dt>
          <dd className="text-xl font-semibold text-fg">{pct(summary.returnRate)}</dd>
        </div>
        <div className="rounded-md bg-surface-muted p-3">
          <dt className={hintCls}>Queued</dt>
          <dd className="text-xl font-semibold text-fg">{fmt(summary.queued)}</dd>
        </div>
      </dl>

      <div className="space-y-2">
        <p className={labelCls}>Best copy so far</p>
        {summary.bestVariants.length === 0 ? (
          <p className={hintCls}>Not enough sends yet. Every variant gets traffic until it has 200 sends.</p>
        ) : (
          <ul className="divide-y divide-border rounded-md border border-border">
            {summary.bestVariants.map((b) => (
              <li key={b.templateKey} className="flex items-center justify-between gap-2 px-3 py-2 text-sm">
                <span className="min-w-0 truncate text-fg">{b.name}</span>
                <span className="shrink-0 text-fg-muted">
                  variant {b.variant} · {pct(b.rate)} · {fmt(b.sends)} sends
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-1.5">
          <p className={labelCls}>Best send hours (IST)</p>
          {summary.bestSendHours.length === 0 ? (
            <p className={hintCls}>Learning.</p>
          ) : (
            <div className="flex flex-wrap gap-1.5">
              {summary.bestSendHours.map((h) => (
                <Badge key={h.hour} variant="outline">
                  {hourLabel(h.hour)} · {pct(h.rate)}
                </Badge>
              ))}
            </div>
          )}
        </div>
        <div className="space-y-1.5">
          <p className={labelCls}>Students most active (IST)</p>
          {summary.activeHours.length === 0 ? (
            <p className={hintCls}>Not enough activity data.</p>
          ) : (
            <div className="flex flex-wrap gap-1.5">
              {summary.activeHours.map((h) => (
                <Badge key={h} variant="outline">
                  {hourLabel(h)}
                </Badge>
              ))}
            </div>
          )}
        </div>
      </div>

      <div className="space-y-2">
        <p className={labelCls}>Paused triggers</p>
        {pausedList.length === 0 ? (
          <p className={hintCls}>None. A trigger is paused when it brings fewer people back than usual and over 1% unsubscribe (300+ sends).</p>
        ) : (
          <ul className="space-y-2">
            {pausedList.map(([key, p]) => (
              <li key={key} className="flex flex-col gap-2 rounded-md border border-warning/30 bg-warning-subtle p-3 sm:flex-row sm:items-center">
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-semibold text-fg">{TEMPLATE_BY_KEY[key]?.name ?? key}</p>
                  <p className={hintCls}>
                    {p.by === "auto" ? "Paused by the autopilot" : "Paused"} {new Date(p.at).toLocaleDateString("en-IN")}. {p.reason}
                  </p>
                </div>
                <Button type="button" size="sm" variant="outline" loading={busy === key} onClick={() => resume(key)}>
                  <RotateCcw /> Resume
                </Button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </Card>
  );
}

// ─── Templates ───────────────────────────────────────────────────────────

function TemplatePreview({ template }: { template: NudgeTemplate }) {
  const [variantId, setVariantId] = useState(template.variants[0].id);
  const [mode, setMode] = useState<"push" | "email">("push");
  useEffect(() => {
    setVariantId(template.variants[0].id);
    setMode("push");
  }, [template]);
  const variant = template.variants.find((v) => v.id === variantId) ?? template.variants[0];
  const rendered = renderNudge(template, variant, SAMPLE_VARS);
  const email = useMemo(
    () =>
      rendered.email
        ? renderCampaignEmail(
            { ...rendered.email, buttonUrl: `https://campusloop.space${template.url}` },
            { first_name: SAMPLE_VARS.first_name, college: SAMPLE_VARS.college, username: "aarav_k" },
            { unsubscribeUrl: "https://campusloop.space/unsubscribe?t=preview" }
          )
        : null,
    [rendered.email, template.url]
  );

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <SegmentedControl
          size="sm"
          aria-label="Variant"
          value={variantId}
          onChange={setVariantId}
          options={template.variants.map((v) => ({ value: v.id, label: `Variant ${v.id.toUpperCase()}` }))}
        />
        {template.email && (
          <SegmentedControl
            size="sm"
            aria-label="Channel"
            value={mode}
            onChange={setMode}
            options={[
              { value: "push", label: "Push", icon: <Bell /> },
              { value: "email", label: "Email", icon: <Mail /> },
            ]}
          />
        )}
      </div>
      {mode === "push" || !email ? (
        <PushCard title={rendered.title} body={rendered.body} />
      ) : (
        <div className="space-y-2">
          <div className="space-y-1 rounded-md border border-border bg-surface-muted p-3">
            <p className="truncate text-sm font-semibold text-fg">{email.subject}</p>
            <p className="truncate text-xs text-fg-muted">{email.preheader}</p>
          </div>
          <div className="overflow-x-auto rounded-md border border-border bg-surface-sunken p-2">
            <iframe title="Email preview" sandbox="" srcDoc={email.html} className="mx-auto block h-[460px] w-full min-w-[320px] rounded-sm border-0 bg-surface" />
          </div>
        </div>
      )}
      <p className={hintCls}>
        Sample numbers shown. Real sends use real counts, and a variant whose count is 0 is never sent. Opens {template.url}.
      </p>
    </div>
  );
}

function TemplatesCard({ settings, disabled }: { settings: NudgeSettingsView; disabled: boolean }) {
  const router = useRouter();
  const [selected, setSelected] = useState(NUDGE_TEMPLATES[0].key);
  const [off, setOff] = useState(() => new Set(settings.disabledTemplates));
  const [busy, setBusy] = useState<string | null>(null);
  const template = TEMPLATE_BY_KEY[selected];
  const ordered = useMemo(() => [...NUDGE_TEMPLATES].sort((a, b) => b.priority - a.priority), []);

  async function toggle(key: string, enabled: boolean) {
    setBusy(key);
    const res = await settled(setNudgeTemplateEnabled(key, enabled));
    setBusy(null);
    if (!res.ok) return void toast.error(res.error);
    setOff((s) => {
      const next = new Set(s);
      if (enabled) next.delete(key);
      else next.add(key);
      return next;
    });
    router.refresh();
  }

  return (
    <Card
      id="nudge-templates"
      title={`Templates (${NUDGE_TEMPLATES.length})`}
      hint="Highest priority first. Switch one off to keep the autopilot from sending it. Manual sends can still use it."
    >
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <ul className="max-h-[560px] divide-y divide-border overflow-y-auto rounded-md border border-border">
          {ordered.map((t) => {
            const isOff = off.has(t.key);
            const isPaused = Boolean(settings.paused[t.key]);
            return (
              <li key={t.key} className={cn("flex items-center gap-3 px-3 py-2", selected === t.key && "bg-surface-muted")}>
                <button
                  type="button"
                  onClick={() => setSelected(t.key)}
                  className="min-w-0 flex-1 rounded-sm py-1 text-left outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  aria-pressed={selected === t.key}
                >
                  <span className={cn("block truncate text-sm", selected === t.key ? "font-semibold text-brand-text" : "text-fg")}>{t.name}</span>
                  <span className="block truncate text-xs text-fg-muted">
                    {TRIGGER_LABEL[t.trigger]} · {t.variants.length} variants{t.email ? " · email" : ""}
                  </span>
                </button>
                {isPaused && <Badge variant="warning">Paused</Badge>}
                <Switch
                  aria-label={`${t.name} on or off`}
                  checked={!isOff}
                  disabled={disabled || busy === t.key}
                  onCheckedChange={(v: boolean) => toggle(t.key, v)}
                />
              </li>
            );
          })}
        </ul>
        <div className="min-w-0 space-y-3">
          <div className="space-y-0.5">
            <p className="text-base font-semibold text-fg">{template.name}</p>
            <p className={hintCls}>{template.description}</p>
          </div>
          <TemplatePreview template={template} />
        </div>
      </div>
    </Card>
  );
}

// ─── Manual send ─────────────────────────────────────────────────────────

function ManualSendCard({
  colleges,
  branches,
  disabled,
}: {
  colleges: NudgesClientProps["colleges"];
  branches: NudgesClientProps["branches"];
  disabled: boolean;
}) {
  const router = useRouter();
  const [segment, setSegment] = useState<SegmentSpec>({ ...DEFAULT_SEGMENT, inactiveDays: 7 });
  const [kind, setKind] = useState<"template" | "custom">("template");
  const [templateKey, setTemplateKey] = useState("inactive_7d");
  const [custom, setCustom] = useState({ title: "", body: "", url: "/feeds", emailSubject: "", emailBody: "" });
  const [channels, setChannels] = useState({ push: true, email: false });
  const [count, setCount] = useState<{ matched: number; push: number; email: number; summary: string; tooMany: boolean } | null>(null);
  const [counting, setCounting] = useState(false);
  const [testing, setTesting] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [sending, setSending] = useState(false);
  const [draining, setDraining] = useState(false);
  const seq = useRef(0);

  const message = useMemo(
    () =>
      kind === "template"
        ? { kind: "template" as const, templateKey }
        : {
            kind: "custom" as const,
            content: {
              title: custom.title,
              body: custom.body,
              url: custom.url,
              email: custom.emailSubject.trim()
                ? { subject: custom.emailSubject, preheader: "", heading: custom.title, body: custom.emailBody || custom.body, buttonLabel: "Open CampusLoop" }
                : null,
            },
          },
    [kind, templateKey, custom]
  );

  useEffect(() => {
    if (disabled) return;
    const n = ++seq.current;
    setCounting(true);
    const timer = setTimeout(async () => {
      const res = await countNudgeAudience(segment, channels, message).catch(() => ({ ok: false as const, error: "Could not count" }));
      if (n !== seq.current) return;
      setCounting(false);
      if (res.ok) setCount(res);
      else {
        setCount(null);
        toast.error(res.error);
      }
    }, 450);
    return () => clearTimeout(timer);
  }, [segment, channels, message, disabled]);

  const total = count ? count.push + count.email : 0;
  const template = TEMPLATE_BY_KEY[templateKey];
  const preview =
    kind === "template" && template
      ? renderNudge(template, template.variants[0], SAMPLE_VARS)
      : { title: custom.title || "Your title", body: custom.body || "Your message" };
  const customReady = kind === "template" || (custom.title.trim() && custom.body.trim());
  const canSend = !disabled && !counting && count !== null && total > 0 && !count.tooMany && Boolean(customReady);

  async function test() {
    setTesting(true);
    const res = await settled(sendNudgeTestToMe(message, channels));
    setTesting(false);
    if (!res.ok) toast.error(res.error);
    else toast.success(`Test sent to you (${res.sent.join(" and ")})`);
  }

  async function send() {
    setSending(true);
    const res = await settled(sendManualNudge({ segment, message, channels, expectedCount: total }), SEND_UNKNOWN);
    setSending(false);
    setConfirmOpen(false);
    if (!res.ok) {
      toast.error(res.error);
      setSegment((s) => ({ ...s }));
      return;
    }
    toast.success(`Queued ${fmt(res.queued)}. Sent ${fmt(res.sentNow)} now; the rest go out with the next runs.`);
    router.refresh();
  }

  async function drain() {
    setDraining(true);
    const res = await settled(drainNudgesNow());
    setDraining(false);
    if (!res.ok) toast.error(res.error);
    else if (res.deferred) toast.message("Quiet hours: queued nudges wait until morning.");
    else toast.success(`Sent ${fmt(res.sent)}, skipped ${fmt(res.skipped)}`);
    router.refresh();
  }

  const countLabel = counting || count === null ? "…" : fmt(total);

  return (
    <Card
      id="nudge-manual"
      title="Send a nudge"
      hint="Same guardrails as the autopilot: real students only, reminders and unsubscribes respected, per-student caps, quiet hours."
      actions={
        <Button type="button" size="sm" variant="ghost" loading={draining} disabled={disabled} onClick={drain}>
          <Send /> Send queued now
        </Button>
      }
    >
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <div className="min-w-0 space-y-4">
          <p className={labelCls}>Who gets it</p>
          <SegmentBuilder segment={segment} onChange={(p) => setSegment((s) => ({ ...s, ...p }))} colleges={colleges} branches={branches} />
        </div>

        <div className="min-w-0 space-y-4">
          <div className="space-y-2">
            <p className={labelCls}>Message</p>
            <SegmentedControl
              size="sm"
              aria-label="Message type"
              value={kind}
              onChange={setKind}
              options={[
                { value: "template", label: "Template" },
                { value: "custom", label: "Custom text" },
              ]}
            />
          </div>

          {kind === "template" ? (
            <Field id="nudge-template" label="Template" hint="Students whose numbers are 0 for this template are skipped, never sent a 0.">
              <select
                id="nudge-template"
                value={templateKey}
                onChange={(e) => setTemplateKey(e.target.value)}
                className={cn(fieldClassName, "h-11")}
              >
                {NUDGE_TEMPLATES.filter((t) => !t.requested).map((t) => (
                  <option key={t.key} value={t.key}>
                    {t.name}
                    {t.email ? " (push + email)" : ""}
                  </option>
                ))}
              </select>
            </Field>
          ) : (
            <div className="space-y-3">
              <Field id="nudge-custom-title" label="Push title" hint="You can use {{first_name}} and {{college}}. No made-up numbers.">
                <Input id="nudge-custom-title" maxLength={120} value={custom.title} onChange={(e) => setCustom((c) => ({ ...c, title: e.target.value }))} />
              </Field>
              <Field id="nudge-custom-body" label="Push message">
                <Input id="nudge-custom-body" maxLength={240} value={custom.body} onChange={(e) => setCustom((c) => ({ ...c, body: e.target.value }))} />
              </Field>
              <Field id="nudge-custom-url" label="Opens" hint="A CampusLoop path, like /events">
                <Input id="nudge-custom-url" maxLength={300} value={custom.url} onChange={(e) => setCustom((c) => ({ ...c, url: e.target.value }))} />
              </Field>
              <Field id="nudge-custom-subject" label="Email subject (optional)" hint="Leave empty for push only.">
                <Input id="nudge-custom-subject" maxLength={200} value={custom.emailSubject} onChange={(e) => setCustom((c) => ({ ...c, emailSubject: e.target.value }))} />
              </Field>
              {custom.emailSubject.trim() && (
                <Field id="nudge-custom-email" label="Email body" hint="Markdown, as in Emails.">
                  <textarea
                    id="nudge-custom-email"
                    rows={5}
                    maxLength={8000}
                    value={custom.emailBody}
                    onChange={(e) => setCustom((c) => ({ ...c, emailBody: e.target.value }))}
                    className={cn(fieldClassName, "min-h-28 py-2.5 text-sm leading-6")}
                  />
                </Field>
              )}
            </div>
          )}

          <div className="space-y-2">
            <p className={labelCls}>Channels</p>
            <label className="flex min-h-11 items-center gap-3 text-sm text-fg">
              <Checkbox checked={channels.push} onCheckedChange={(v) => setChannels((c) => ({ ...c, push: v === true }))} />
              In-app and push
            </label>
            <label className="flex min-h-11 items-center gap-3 text-sm text-fg">
              <Checkbox checked={channels.email} onCheckedChange={(v) => setChannels((c) => ({ ...c, email: v === true }))} />
              Email
            </label>
          </div>

          <div className="space-y-1.5">
            <p className={labelCls}>Preview</p>
            <PushCard title={preview.title} body={preview.body} />
          </div>

          <div className="flex flex-wrap items-center gap-3 rounded-md bg-surface-muted p-3" aria-live="polite">
            <Users className="size-5 shrink-0 text-fg-muted" aria-hidden />
            <div className="min-w-0 flex-1">
              <p className="text-base font-semibold text-fg">
                {counting ? <Loader2 className="inline size-4 animate-spin" aria-label="Counting" /> : countLabel} sends
              </p>
              <p className="truncate text-xs text-fg-muted">
                {count ? `${fmt(count.push)} push · ${fmt(count.email)} email · ${fmt(count.matched)} match: ${count.summary}` : "Counting"}
              </p>
            </div>
          </div>
          {count?.tooMany && <p className="text-sm text-danger">Over 5,000 sends. Narrow it down, for example by college.</p>}

          <div className="flex flex-col gap-2 sm:flex-row">
            <Button type="button" variant="outline" loading={testing} disabled={disabled || !customReady} onClick={test}>
              <Send /> Send test to me
            </Button>
            <Button type="button" className="flex-1" disabled={!canSend} onClick={() => setConfirmOpen(true)}>
              <Send /> Send to {countLabel}
            </Button>
          </div>
        </div>
      </div>

      <ConfirmDialog
        isOpen={confirmOpen}
        variant="warning"
        title={`Send to ${countLabel}?`}
        description={`"${preview.title}" goes to ${fmt(count?.push ?? 0)} by push and ${fmt(count?.email ?? 0)} by email (${count?.summary ?? ""}). Students over their caps or with nothing true to say are skipped. This cannot be undone.`}
        confirmText={`Yes, send to ${countLabel}`}
        isLoading={sending}
        onConfirm={send}
        onClose={() => setConfirmOpen(false)}
      />
    </Card>
  );
}

// ─── Results ─────────────────────────────────────────────────────────────

function ResultsCard({ results }: { results: VariantResult[] }) {
  const rows = results.filter((r) => !r.templateKey.startsWith("test:"));
  return (
    <Card id="nudge-results" title="Results" hint="Last 30 days. Came back = opened CampusLoop within 48 hours (or tapped the nudge).">
      {rows.length === 0 ? (
        <p className="text-sm text-fg-muted">No nudges sent yet.</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[640px] text-left text-sm">
            <thead className="text-xs text-fg-muted">
              <tr className="border-b border-border">
                <th className="py-2 pr-3 font-semibold">Template</th>
                <th className="py-2 pr-3 font-semibold">Variant</th>
                <th className="py-2 pr-3 font-semibold">Channel</th>
                <th className="py-2 pr-3 text-right font-semibold">Sent</th>
                <th className="py-2 pr-3 text-right font-semibold">Clicked</th>
                <th className="py-2 pr-3 text-right font-semibold">Came back</th>
                <th className="py-2 text-right font-semibold">Unsubscribed</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {rows.map((r) => (
                <tr key={`${r.templateKey}:${r.variant}:${r.channel}`}>
                  <td className="py-2 pr-3 text-fg">{TEMPLATE_BY_KEY[r.templateKey]?.name ?? (r.templateKey.startsWith("custom") ? "Custom" : r.templateKey)}</td>
                  <td className="py-2 pr-3 text-fg-muted">{r.variant?.toUpperCase() ?? "–"}</td>
                  <td className="py-2 pr-3 text-fg-muted">{r.channel}</td>
                  <td className="py-2 pr-3 text-right text-fg">{fmt(r.sends)}</td>
                  <td className="py-2 pr-3 text-right text-fg-muted">{pct(r.sends ? r.clicks / r.sends : null)}</td>
                  <td className="py-2 pr-3 text-right text-fg">{pct(r.matured ? r.returns / r.matured : null)}</td>
                  <td className="py-2 text-right text-fg-muted">{fmt(r.unsubs)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Card>
  );
}

export function NudgesClient({ settings, lastRun, results, summary, colleges, branches, migrationMissing }: NudgesClientProps) {
  return (
    <div className="space-y-6">
      {migrationMissing && (
        <div role="alert" className="flex items-start gap-3 rounded-lg border border-warning/30 bg-warning-subtle p-4 text-sm text-warning">
          <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden />
          <p>
            The nudge table is not in the database yet. Apply <code className="font-mono">drizzle/manual/0021_nudges.sql</code>, then reload.
          </p>
        </div>
      )}
      <div className="grid gap-6 lg:grid-cols-2">
        <AutopilotCard settings={settings} lastRun={lastRun} disabled={migrationMissing} />
        <LearnedCard summary={summary} paused={settings.paused} />
      </div>
      <TemplatesCard settings={settings} disabled={migrationMissing} />
      <ManualSendCard colleges={colleges} branches={branches} disabled={migrationMissing} />
      <ResultsCard results={results} />
    </div>
  );
}


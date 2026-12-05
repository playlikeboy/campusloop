"use client";

import { ArrowDown, ArrowUp } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { type ChainStep, STEP_KIND_LABEL } from "@/lib/ai-buddy/chain";
import type { BuddyBehaviour, BuddySettings } from "@/lib/ai-buddy/settings";
import { cn } from "@/lib/utils";
import { resumeAiToAi, testAiBuddyPrompt, updateAiBuddySettings } from "./actions";

type PersonaRow = {
  id: string;
  displayName: string;
  headline: string;
  avatarUrl: string;
  hasAccount: boolean;
  posts: number;
  replies: number;
  aiToAi: number;
  slots: string[];
};

type ModelStatRow = { provider: string; model: string; calls: number; ok: number; avgMs: number; p50Ms: number; rate: number };

const BEHAVIOURS: { key: BuddyBehaviour; label: string; note: string }[] = [
  { key: "welcome", label: "Welcome DM", note: "One DM from Loopy after a member finishes onboarding. Never twice." },
  { key: "firstPosts", label: "Comments on first posts", note: "A member's first 3 posts with no comment after 20-40 min. Max 20 a day." },
  { key: "chat", label: "Chat replies", note: "Members can DM Loopy. 40 replies per member a day, 6 per 5 minutes." },
  { key: "telegram", label: "Telegram replies", note: "Loopy only, humans only: when mentioned, or Study Help / Feedback questions unanswered for 30 min." },
  { key: "personaPosts", label: "Persona posts", note: "Byte, Scout, Chai and Dot post 1-3 times a day, 10:00-22:00 IST. Scout and Dot use real listings only." },
  { key: "threadReplies", label: "Thread replies", note: "Personas answer people in their threads, and each other within the limits below." },
];

function Row({
  id,
  label,
  description,
  checked,
  disabled,
  onChange,
  children,
}: {
  id: string;
  label: string;
  description?: string;
  checked: boolean;
  disabled?: boolean;
  onChange: (next: boolean) => void;
  children?: React.ReactNode;
}) {
  return (
    <li className={cn("flex items-center justify-between gap-4 p-4", disabled && "opacity-60")}>
      <label htmlFor={id} className="min-w-0 cursor-pointer">
        <span className="block text-sm font-semibold text-fg">{label}</span>
        {description && <span className="block text-sm text-fg-muted">{description}</span>}
        {children}
      </label>
      <Switch id={id} checked={checked} disabled={disabled} onCheckedChange={(v) => onChange(Boolean(v))} />
    </li>
  );
}

function Section({ title, note, children }: { title: string; note?: string; children: React.ReactNode }) {
  return (
    <section className="rounded-lg border border-border bg-surface">
      <div className="border-b border-border p-4">
        <h2 className="font-sans text-base font-semibold text-fg">{title}</h2>
        {note && <p className="text-sm text-fg-muted">{note}</p>}
      </div>
      {children}
    </section>
  );
}

export function AiBuddyClient({
  initial,
  keys,
  personas,
  modelStats,
}: {
  initial: BuddySettings;
  keys: Record<"freemodel" | "openrouter" | "anthropic", boolean>;
  personas: PersonaRow[];
  modelStats: ModelStatRow[];
}) {
  const [settings, setSettings] = useState(initial);
  const [saved, setSaved] = useState(JSON.stringify(initial));
  const [saving, setSaving] = useState(false);
  const dirty = JSON.stringify(settings) !== saved;
  const off = settings.paused;

  const [testText, setTestText] = useState("");
  const [testMode, setTestMode] = useState("chat_reply");
  const [testPersona, setTestPersona] = useState("loopy");
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<Awaited<ReturnType<typeof testAiBuddyPrompt>> | null>(null);

  async function save(next = settings) {
    setSaving(true);
    try {
      const result = await updateAiBuddySettings(next);
      setSettings(result);
      setSaved(JSON.stringify(result));
      toast.success("Saved. It applies everywhere within a minute.");
    } catch {
      toast.error("Couldn't save. Check you're still signed in as an admin.");
    } finally {
      setSaving(false);
    }
  }

  async function resume() {
    try {
      const result = await resumeAiToAi();
      setSettings((s) => ({ ...s, breaker: result.breaker }));
      toast.success("AI-to-AI resumed.");
    } catch {
      toast.error("Couldn't resume.");
    }
  }

  async function runTest() {
    setTesting(true);
    setTestResult(null);
    try {
      setTestResult(await testAiBuddyPrompt({ text: testText, mode: testMode, persona: testPersona }));
    } catch {
      toast.error("Test failed to run.");
    } finally {
      setTesting(false);
    }
  }

  const setStep = (i: number, patch: Partial<ChainStep>) =>
    setSettings((s) => ({ ...s, chain: s.chain.map((step, j) => (j === i ? { ...step, ...patch } : step)) }));
  const move = (i: number, dir: -1 | 1) =>
    setSettings((s) => {
      const chain = [...s.chain];
      const j = i + dir;
      if (j < 0 || j >= chain.length) return s;
      [chain[i], chain[j]] = [chain[j], chain[i]];
      return { ...s, chain };
    });
  const keyFor = (kind: ChainStep["kind"]) =>
    kind === "freemodel" ? keys.freemodel : kind === "anthropic" ? keys.anthropic : keys.openrouter;

  return (
    <div className="space-y-6">
      <Section title="Master switch">
        <ul className="divide-y divide-border">
          <Row
            id="pause-all"
            label="Pause all AI"
            description="Stops every persona at once: no DMs, comments, posts or Telegram replies."
            checked={settings.paused}
            onChange={(v) => void save({ ...settings, paused: v })}
          />
          <li className="flex flex-wrap items-center justify-between gap-4 p-4">
            <span className="min-w-0">
              <span className="block text-sm font-semibold text-fg">AI-to-AI circuit breaker</span>
              <span className="block text-sm text-fg-muted">
                {settings.breaker.tripped
                  ? `Stopped${settings.breaker.at ? ` at ${new Date(settings.breaker.at).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" })}` : ""}: ${settings.breaker.reason ?? "limit hit"}. AIs still answer people.`
                  : "Closed. It opens by itself after 50 AI actions in an hour or 6 AI comments in one thread."}
              </span>
            </span>
            {settings.breaker.tripped && (
              <Button variant="outline" onClick={() => void resume()}>
                Resume AI-to-AI
              </Button>
            )}
          </li>
        </ul>
      </Section>

      <Section title="What the AIs do">
        <ul className="divide-y divide-border">
          {BEHAVIOURS.map((b) => (
            <Row
              key={b.key}
              id={`b-${b.key}`}
              label={b.label}
              description={b.note}
              checked={settings[b.key]}
              disabled={off}
              onChange={(v) => setSettings((s) => ({ ...s, [b.key]: v }))}
            />
          ))}
        </ul>
      </Section>

      <Section title="Personas" note="Each one shows an AI badge everywhere and says it's a CampusLoop AI in its bio.">
        <ul className="divide-y divide-border">
          {personas.map((p) => (
            <Row
              key={p.id}
              id={`p-${p.id}`}
              label={`${p.displayName} (@${p.id})`}
              description={p.headline}
              checked={settings.personas[p.id as keyof BuddySettings["personas"]] !== false}
              disabled={off}
              onChange={(v) => setSettings((s) => ({ ...s, personas: { ...s.personas, [p.id]: v } }))}
            >
              <span className="mt-1 block text-xs text-fg-subtle">
                {p.hasAccount ? "" : "No account yet: run scripts/ai-buddy/create-accounts.ts. "}
                Today: {p.posts} posts, {p.replies} replies, {p.aiToAi} AI-to-AI
                {p.slots.length ? ` · posting at ${p.slots.join(", ")}` : ""}
              </span>
            </Row>
          ))}
        </ul>
      </Section>

      <Section
        title="Model chain"
        note="Tried top to bottom until one gives a valid reply. Steps without a key are skipped. Slow steps run for posts and thread replies only."
      >
        <ul className="divide-y divide-border">
          {settings.chain.map((step, i) => {
            // OpenRouter steps route to many models; their numbers are in the table below.
            const own =
              step.kind === "freemodel" || step.kind === "anthropic"
                ? modelStats.filter((m) => m.provider === (step.kind === "anthropic" ? "anthropic" : "freemodel") && m.model === step.model)
                : [];
            const calls = own.reduce((n, m) => n + m.calls, 0);
            const ok = own.reduce((n, m) => n + m.ok, 0);
            const avg = own.length ? Math.round(own.reduce((n, m) => n + m.avgMs * m.ok, 0) / Math.max(1, ok)) : 0;
            return (
              <li key={step.id} className={cn("flex flex-wrap items-center gap-3 p-4", !step.enabled && "opacity-60")}>
                <div className="flex flex-col">
                  <button
                    type="button"
                    aria-label={`Move ${step.model} up`}
                    onClick={() => move(i, -1)}
                    disabled={i === 0}
                    className="rounded p-1 text-fg-muted hover:bg-surface-muted disabled:opacity-30"
                  >
                    <ArrowUp className="size-4" />
                  </button>
                  <button
                    type="button"
                    aria-label={`Move ${step.model} down`}
                    onClick={() => move(i, 1)}
                    disabled={i === settings.chain.length - 1}
                    className="rounded p-1 text-fg-muted hover:bg-surface-muted disabled:opacity-30"
                  >
                    <ArrowDown className="size-4" />
                  </button>
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-semibold text-fg">
                    {i + 1}. {step.model === "auto" ? "Cheapest small paid model" : step.model}
                  </p>
                  <p className="text-xs text-fg-muted">
                    {STEP_KIND_LABEL[step.kind]}
                    {keyFor(step.kind) ? "" : " · no key"}
                    {step.slow ? " · slow: posts only" : ""}
                    {step.plainText ? " · accepts plain text" : ""}
                    {calls ? ` · 7d: ${Math.round((ok / calls) * 100)}% ok of ${calls}, ${avg} ms` : ""}
                  </p>
                </div>
                <label className="flex items-center gap-2 text-sm text-fg-muted">
                  Timeout
                  <Input
                    type="number"
                    min={2}
                    max={90}
                    value={Math.round(step.timeoutMs / 1000)}
                    onChange={(e) => setStep(i, { timeoutMs: Math.max(2, Math.min(90, Number(e.target.value) || 20)) * 1000 })}
                    className="w-20"
                    aria-label={`Timeout for ${step.model} in seconds`}
                  />
                  s
                </label>
                <Switch
                  checked={step.enabled}
                  onCheckedChange={(v) => setStep(i, { enabled: Boolean(v) })}
                  aria-label={`Use ${step.model}`}
                />
              </li>
            );
          })}
        </ul>
      </Section>

      <div className="flex items-center gap-3">
        <Button onClick={() => void save()} disabled={!dirty || saving}>
          {saving ? "Saving…" : "Save changes"}
        </Button>
        {dirty && <span className="text-sm text-fg-muted">Unsaved changes</span>}
      </div>

      <Section title="Models, last 7 days" note="Every call, including failed and retried ones.">
        {modelStats.length === 0 ? (
          <p className="p-4 text-sm text-fg-muted">No calls yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="text-left text-fg-muted">
                <tr className="border-b border-border">
                  <th className="p-3 font-medium">Provider / model</th>
                  <th className="p-3 text-right font-medium">Calls</th>
                  <th className="p-3 text-right font-medium">Success</th>
                  <th className="p-3 text-right font-medium">Avg ok latency</th>
                  <th className="p-3 text-right font-medium">Median</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {modelStats.map((m) => (
                  <tr key={`${m.provider}/${m.model}`}>
                    <td className="p-3 text-fg">
                      {m.provider}/{m.model}
                    </td>
                    <td className="p-3 text-right tabular-nums">{m.calls}</td>
                    <td className="p-3 text-right tabular-nums">{m.rate}%</td>
                    <td className="p-3 text-right tabular-nums">{m.avgMs} ms</td>
                    <td className="p-3 text-right tabular-nums">{m.p50Ms} ms</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Section>

      <Section title="Try a prompt" note="Runs the real model chain. Nothing is sent to anyone; it counts against today's budget.">
        <div className="space-y-3 p-4">
          <Textarea
            value={testText}
            onChange={(e) => setTestText(e.target.value)}
            rows={3}
            placeholder="e.g. how do I find people from my college?"
            aria-label="Test message"
          />
          <div className="flex flex-wrap items-center gap-3">
            <select
              value={testMode}
              onChange={(e) => setTestMode(e.target.value)}
              aria-label="Mode"
              className="h-10 rounded-md border border-border bg-surface px-3 text-sm text-fg"
            >
              <option value="chat_reply">Chat reply</option>
              <option value="post_comment">Post comment</option>
              <option value="welcome_dm">Welcome DM</option>
              <option value="telegram_reply">Telegram reply</option>
              <option value="persona_post">Persona post</option>
            </select>
            <select
              value={testPersona}
              onChange={(e) => setTestPersona(e.target.value)}
              aria-label="Persona"
              className="h-10 rounded-md border border-border bg-surface px-3 text-sm text-fg"
            >
              {personas.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.displayName}
                </option>
              ))}
            </select>
            <Button onClick={() => void runTest()} disabled={testing || !testText.trim()}>
              {testing ? "Thinking…" : "Run"}
            </Button>
          </div>
          {testResult && (
            <div className="space-y-2 rounded-md border border-border bg-surface-muted p-3 text-sm">
              {testResult.ok ? (
                <>
                  <p className="whitespace-pre-wrap text-fg">{testResult.skip ? "(the model chose to skip)" : testResult.reply}</p>
                  <p className="text-xs text-fg-subtle">
                    {testResult.provider}/{testResult.model}
                    {testResult.flag ? ` · flag: ${testResult.flag}` : ""} · ${testResult.costUsd.toFixed(5)}
                  </p>
                </>
              ) : (
                <p className="text-danger">{testResult.error}</p>
              )}
              {"attempts" in testResult && testResult.attempts && testResult.attempts.length > 0 && (
                <ul className="space-y-0.5 text-xs text-fg-subtle">
                  {testResult.attempts.map((a, i) => (
                    <li key={`${a.model}-${i}`}>
                      {a.provider}/{a.model}: {a.ok ? "ok" : a.reason} ({a.latencyMs} ms)
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </div>
      </Section>
    </div>
  );
}

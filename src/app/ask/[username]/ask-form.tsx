"use client";

import { CheckCircle2, Send } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { useHumanCheck } from "@/components/security/use-human-check";
import { Button, buttonVariants } from "@/components/ui/button";
import { ASK_BODY_MAX, askJoinUrl } from "@/lib/ask/rules";
import { cn } from "@/lib/utils";

/** The send box on a public ask page. Works without an account. */
export function AskForm({ username, firstName }: { username: string; firstName: string }) {
  const [body, setBody] = useState("");
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const human = useHumanCheck("ask");

  async function send(e: React.FormEvent) {
    e.preventDefault();
    if (!body.trim() || sending) return;
    setSending(true);
    setError(null);
    try {
      const humanToken = await human.getToken();
      const res = await fetch(`/api/ask/${encodeURIComponent(username)}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ body, humanToken }),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setError(data.error || "That didn't send. Try again.");
        return;
      }
      setSent(true);
      setBody("");
    } catch {
      setError("You're offline. Check your connection and try again.");
    } finally {
      // Used up either way: "Send another message" needs a new one.
      human.reset();
      setSending(false);
    }
  }

  if (sent) {
    return (
      <div className="space-y-4 p-4 text-center" aria-live="polite">
        <CheckCircle2 className="mx-auto size-10 text-success" aria-hidden="true" />
        <div>
          <p className="font-display text-2xl font-extrabold">Sent anonymously</p>
          <p className="mt-1 text-sm text-fg-muted">{firstName} will see your message, not your name.</p>
        </div>
        <Link
          href={askJoinUrl(username)}
          className={cn(buttonVariants({ variant: "primary", size: "lg" }), "w-full font-bold")}
        >
          Get your own anonymous link
        </Link>
        <button
          type="button"
          onClick={() => setSent(false)}
          className="min-h-11 text-sm font-semibold text-brand-text underline-offset-4 hover:underline"
        >
          Send another message
        </button>
      </div>
    );
  }

  const left = ASK_BODY_MAX - body.length;

  return (
    <form onSubmit={send} className="space-y-3 p-4">
      <label htmlFor="ask-body" className="sr-only">
        Your anonymous message to {firstName}
      </label>
      <textarea
        id="ask-body"
        value={body}
        onChange={(e) => setBody(e.target.value.slice(0, ASK_BODY_MAX))}
        maxLength={ASK_BODY_MAX}
        rows={4}
        placeholder={`Send ${firstName} a message...`}
        className="block min-h-32 w-full resize-none rounded-lg border border-border bg-surface-muted px-3 py-3 text-base leading-6 text-fg placeholder:text-fg-subtle focus:border-brand focus:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        aria-describedby="ask-count"
      />
      <div className="flex items-center justify-between gap-3">
        <span id="ask-count" className={cn("text-xs tabular-nums", left < 30 ? "text-warning" : "text-fg-muted")}>
          {left} left
        </span>
        <span className="text-xs text-fg-muted">Your name stays hidden</span>
      </div>
      {human.widget}
      {error && (
        <p role="alert" className="rounded-md bg-danger-subtle px-3 py-2 text-sm text-danger">
          {error}
        </p>
      )}
      <Button type="submit" size="lg" className="w-full font-bold" loading={sending} disabled={!body.trim()}>
        <Send className="size-4" aria-hidden="true" />
        Send
      </Button>
    </form>
  );
}

"use client";

import { BookOpenCheck, ListChecks, Loader2 } from "lucide-react";
import { useState } from "react";
import { LockedPerk } from "@/components/plans/locked-perk";
import type { StudyKind, StudySource } from "@/lib/plans/study";
import { cn } from "@/lib/utils";

const btn =
  "inline-flex min-h-11 items-center gap-1.5 rounded-full border border-border bg-surface px-3.5 text-sm font-semibold text-fg transition-ui hover:bg-surface-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60";

/**
 * Pro "Summarise" and "Quiz me" on a lecture or a note. Non-Pro members see
 * the locked-perk card after tapping, instead of a dead button.
 */
export function StudyTools({ source, id, className }: { source: StudySource; id: string; className?: string }) {
  const [busy, setBusy] = useState<StudyKind | null>(null);
  const [result, setResult] = useState<{ kind: StudyKind; text: string; remaining?: number } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [locked, setLocked] = useState(false);

  async function run(kind: StudyKind) {
    setBusy(kind);
    setError(null);
    try {
      const res = await fetch("/api/plans/study", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ kind, source, id }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        text?: string;
        remaining?: number;
        error?: string;
        code?: string;
      };
      if (data.code === "PRO_ONLY") setLocked(true);
      else if (res.ok && data.text) setResult({ kind, text: data.text, remaining: data.remaining });
      else setError(data.error || "Something went wrong.");
    } catch {
      setError("Couldn't reach Loopy. Check your connection.");
    } finally {
      setBusy(null);
    }
  }

  return (
    <section aria-label="AI study tools" className={cn("space-y-3", className)}>
      <div className="flex flex-wrap gap-2">
        <button type="button" className={btn} disabled={busy !== null} onClick={() => void run("summary")}>
          {busy === "summary" ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <BookOpenCheck className="size-4" aria-hidden />}
          Summarise
        </button>
        <button type="button" className={btn} disabled={busy !== null} onClick={() => void run("quiz")}>
          {busy === "quiz" ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <ListChecks className="size-4" aria-hidden />}
          Quiz me
        </button>
      </div>
      {locked && <LockedPerk perk="ai_study_tools" />}
      {error && (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      )}
      {result && (
        <div className="rounded-lg border border-border bg-surface-muted p-4" aria-live="polite">
          <p className="mb-2 text-xs font-semibold text-fg-muted">
            {result.kind === "summary" ? "Summary" : "Quiz"} by Loopy · check it against your notes
            {typeof result.remaining === "number" ? ` · ${result.remaining} left today` : ""}
          </p>
          <p className="whitespace-pre-wrap text-sm leading-relaxed text-fg">{result.text}</p>
        </div>
      )}
    </section>
  );
}

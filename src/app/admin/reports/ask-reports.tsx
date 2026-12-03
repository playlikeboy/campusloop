"use client";

import { EyeOff, Undo2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { formatTimeAgo } from "@/lib/utils";
import { keepAskMessageHidden, restoreAskMessage } from "./actions";

export interface AskReportRow {
  id: string;
  reason: string;
  createdAt: Date | string;
  messageId: string;
  body: string;
  riskScore: number;
  recipientUsername: string | null;
}

/** Anonymous ask messages reported by the student who received them. */
export function AskReports({ rows }: { rows: AskReportRow[] }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();

  if (rows.length === 0) return null;

  function run(fn: () => Promise<void>, done: string) {
    startTransition(async () => {
      try {
        await fn();
        toast.success(done);
        router.refresh();
      } catch {
        toast.error("That didn't work. Try again.");
      }
    });
  }

  return (
    <section className="space-y-3" aria-labelledby="ask-reports-title">
      <h2 id="ask-reports-title" className="text-base font-semibold text-fg">
        Anonymous messages <span className="font-normal text-fg-muted tabular-nums">{rows.length}</span>
      </h2>
      <ul className="space-y-2">
        {rows.map((r) => (
          <li key={r.id} className="space-y-2 rounded-lg border border-border bg-surface p-4">
            <p className="text-xs text-fg-muted">
              Sent to @{r.recipientUsername ?? "student"} · risk {r.riskScore} · reported {formatTimeAgo(r.createdAt)} ·{" "}
              {r.reason}
            </p>
            <p className="text-sm whitespace-pre-wrap break-words text-fg">{r.body}</p>
            <div className="flex gap-2">
              <Button size="sm" variant="danger" disabled={pending} onClick={() => run(() => keepAskMessageHidden(r.messageId), "Kept hidden")}>
                <EyeOff aria-hidden="true" />
                Keep hidden
              </Button>
              <Button size="sm" variant="outline" disabled={pending} onClick={() => run(() => restoreAskMessage(r.messageId), "Restored to inbox")}>
                <Undo2 aria-hidden="true" />
                Restore
              </Button>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}

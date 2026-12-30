"use client";

import { Check, EyeOff, Trash2, X } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { formatTimeAgo } from "@/lib/utils";
import { deleteReportedComment, dismissReport, hideReportedComment, keepReportedComment } from "./actions";

export interface CommentReportRow {
  id: string;
  reason: string;
  details: string | null;
  createdAt: Date | string;
  commentId: string;
  postId: string;
  body: string;
  status: string;
  isAnonymous: boolean;
  pseudonym: string | null;
  authorUsername: string | null;
}

function authorLabel(row: CommentReportRow) {
  if (row.isAnonymous) return `Anonymous (${row.pseudonym ?? "no handle"})`;
  return row.authorUsername ? `@${row.authorUsername}` : "Unknown author";
}

/** Comments reported by members, with the same four decisions as a reported post. */
export function CommentReports({ rows }: { rows: CommentReportRow[] }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [deleteId, setDeleteId] = useState<string | null>(null);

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
    <section className="space-y-3" aria-labelledby="comment-reports-title">
      <h2 id="comment-reports-title" className="text-lg text-fg">
        Comments <span className="font-normal text-fg-muted tabular-nums">{rows.length}</span>
      </h2>
      <ul className="space-y-2">
        {rows.map((r) => (
          <li key={r.id} className="board-sheet space-y-2 p-4">
            <p className="text-xs text-fg-muted">
              {authorLabel(r)} · reported {formatTimeAgo(r.createdAt)} · {r.reason}
              {r.status !== "PUBLISHED" && " · already off the page"}
            </p>
            <p className="text-sm break-words whitespace-pre-wrap text-fg">{r.body}</p>
            {r.details && <p className="text-sm text-fg-muted">Reporter's note: {r.details}</p>}
            <Link
              href={`/post/${r.postId}/comment/${r.commentId}`}
              target="_blank"
              className="inline-block text-xs font-semibold text-brand-text hover:underline"
            >
              Open comment
            </Link>
            <div className="flex flex-wrap gap-2">
              <Button
                size="sm"
                disabled={pending}
                onClick={() => run(() => keepReportedComment(r.commentId), "Comment kept, its reports are closed")}
              >
                <Check aria-hidden="true" />
                Keep
              </Button>
              <Button
                size="sm"
                variant="outline"
                disabled={pending}
                onClick={() => run(() => hideReportedComment(r.commentId), "Comment hidden")}
              >
                <EyeOff aria-hidden="true" />
                Hide
              </Button>
              <Button size="sm" variant="danger" disabled={pending} onClick={() => setDeleteId(r.commentId)}>
                <Trash2 aria-hidden="true" />
                Delete
              </Button>
              <Button
                size="sm"
                variant="ghost"
                disabled={pending}
                onClick={() => run(() => dismissReport(r.id, "COMMENT"), "Report closed")}
              >
                <X aria-hidden="true" />
                Close report only
              </Button>
            </div>
          </li>
        ))}
      </ul>

      <ConfirmDialog
        isOpen={Boolean(deleteId)}
        title="Delete this comment?"
        description="It disappears from the post and all its open reports are closed."
        confirmText="Delete comment"
        variant="danger"
        isLoading={pending}
        onClose={() => setDeleteId(null)}
        onConfirm={() => {
          if (!deleteId) return;
          run(() => deleteReportedComment(deleteId), "Comment deleted");
          setDeleteId(null);
        }}
      />
    </section>
  );
}

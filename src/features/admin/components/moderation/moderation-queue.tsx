"use client";

import { AlertTriangle, EyeOff, Flag, Ghost, MessageSquare, RotateCcw, Trash2 } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState, useTransition } from "react";
import { toast } from "sonner";
import { Badge } from "@/ui/badge";
import { ConfirmDialog } from "@/ui/confirm-dialog";
import { cn } from "@/lib/utils";
import { settled } from "@/features/admin/lib/settled";
import { type BulkOp, bulkModerate } from "@/server/admin/actions/moderation";
import type { ModItem, ModView } from "@/server/admin/queries/moderation";

const ago = (iso: string) => {
  const m = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
  if (m < 60) return `${Math.max(1, m)}m ago`;
  if (m < 1440) return `${Math.round(m / 60)}h ago`;
  return `${Math.round(m / 1440)}d ago`;
};

const OPS: Record<BulkOp, { label: string; icon: typeof Trash2; variant: "danger" | "warning" | "success" | "info"; needsReason: boolean; help: string }> = {
  hide: { label: "Hide", icon: EyeOff, variant: "warning", needsReason: false, help: "Hidden from everyone; open reports on them are resolved. Restore undoes it." },
  delete: { label: "Delete", icon: Trash2, variant: "danger", needsReason: true, help: "Marked deleted (kept for the record); open reports are resolved. Restore undoes it." },
  restore: { label: "Restore", icon: RotateCcw, variant: "success", needsReason: false, help: "Published again." },
  warn: { label: "Warn author", icon: AlertTriangle, variant: "warning", needsReason: true, help: "Each author gets a notification with your reason. Anonymous authors stay anonymous to you." },
};

export function ModerationQueue({ items, view }: { items: ModItem[]; view: ModView }) {
  const router = useRouter();
  const [picked, setSelected] = useState<Set<string>>(new Set());
  const [op, setOp] = useState<BulkOp | null>(null);
  const [reason, setReason] = useState("");
  const [pending, start] = useTransition();

  // The tabs and filter swap `items` without resetting this component: act only on what is on screen.
  const selected = new Set(items.filter((i) => picked.has(i.key)).map((i) => i.key));
  const allSelected = items.length > 0 && selected.size === items.length;
  const toggle = (k: string) =>
    setSelected((s) => {
      const n = new Set(s);
      if (n.has(k)) n.delete(k);
      else n.add(k);
      return n;
    });
  const ops: BulkOp[] = useMemo(() => (view === "removed" ? ["restore"] : ["hide", "delete", "warn"]), [view]);

  const run = () => {
    if (!op) return;
    const keys = [...selected];
    start(async () => {
      const r = await settled(bulkModerate(keys, op, reason));
      if (r.ok) {
        toast.success(r.message);
        setSelected(new Set());
        setOp(null);
        setReason("");
        router.refresh();
      } else toast.error(r.error);
    });
  };

  if (items.length === 0) {
    return (
      <p className="board-sheet px-4 py-14 text-center text-sm text-fg-muted">
        {view === "reported" ? "Nothing reported right now." : view === "held" ? "No posts waiting for review." : view === "removed" ? "Nothing hidden or deleted." : "No posts or comments match."}
      </p>
    );
  }

  return (
    <div className="board-sheet">
      {/* ds-allow: the admin header is 56px, border included */}
      <div className="sticky top-14 z-10 flex flex-wrap items-center gap-2 border-b border-border bg-surface px-3 py-2">
        <label className="inline-flex min-h-10 items-center gap-2 px-1 text-sm text-fg">
          <input
            type="checkbox"
            className="size-4 accent-brand"
            checked={allSelected}
            onChange={() => setSelected(allSelected ? new Set() : new Set(items.map((i) => i.key)))}
            aria-label="Select all"
          />
          {selected.size > 0 ? `${selected.size} selected` : `${items.length} ${items.length === 1 ? "item" : "items"}`}
        </label>
        <div className="ml-auto flex flex-wrap gap-1.5">
          {ops.map((o) => {
            const Icon = OPS[o].icon;
            return (
              <button
                key={o}
                type="button"
                disabled={selected.size === 0}
                onClick={() => setOp(o)}
                className={cn(
                  "inline-flex h-9 items-center gap-1.5 rounded-full border border-border px-3 text-sm font-medium hover:bg-surface-muted disabled:opacity-40",
                  o === "delete" ? "text-danger" : "text-fg"
                )}
              >
                <Icon className="size-4" aria-hidden /> {OPS[o].label}
              </button>
            );
          })}
        </div>
      </div>
      <ul className="divide-y divide-border">
        {items.map((it) => (
          <li key={it.key} className={cn("flex gap-3 px-3 py-3", selected.has(it.key) && "bg-brand-subtle")}>
            <input type="checkbox" className="mt-1 size-4 shrink-0 accent-brand" checked={selected.has(it.key)} onChange={() => toggle(it.key)} aria-label="Select item" />
            <div className="min-w-0 flex-1">
              <div className="mb-1 flex flex-wrap items-center gap-1.5 text-xs text-fg-muted">
                <Badge variant="outline">
                  {it.kind === "comment" ? <MessageSquare className="size-3" aria-hidden /> : it.isConfession ? <Ghost className="size-3" aria-hidden /> : null}
                  {it.kind === "comment" ? "Comment" : it.isConfession ? "Confession" : "Post"}
                </Badge>
                {it.openReports > 0 ? (
                  <Badge variant="danger">
                    <Flag className="size-3" aria-hidden /> {it.openReports} open
                  </Badge>
                ) : it.totalReports > 0 ? (
                  <Badge variant="neutral">{it.totalReports} past reports</Badge>
                ) : null}
                {it.status !== "PUBLISHED" ? <Badge variant="warning">{it.status.toLowerCase().replace("_", " ")}</Badge> : null}
                {it.riskScore > 0 ? <span>risk {it.riskScore}</span> : null}
                <span>
                  {it.anonymous ? "anonymous" : it.author ? (
                    <Link href={`/admin/users/${it.authorId}`} className="hover:underline">
                      @{it.author}
                    </Link>
                  ) : (
                    "unknown author"
                  )}
                </span>
                {it.college ? <span className="max-w-[12rem] truncate">· {it.college}</span> : null}
                <span>· {ago(it.createdAt)}</span>
              </div>
              <p className="line-clamp-3 whitespace-pre-line text-sm text-fg">{it.body}</p>
              {it.lastReason ? <p className="mt-1 text-xs text-danger">Reported: {it.lastReason}</p> : null}
              <Link href={`/post/${it.postId}`} target="_blank" className="mt-1 inline-block text-xs font-medium text-brand-text hover:underline">
                Open {it.kind === "comment" ? "thread" : "post"}
              </Link>
            </div>
          </li>
        ))}
      </ul>

      {op ? (
        <ConfirmDialog
          isOpen
          title={`${OPS[op].label} ${selected.size} item${selected.size === 1 ? "" : "s"}?`}
          description={OPS[op].help}
          variant={OPS[op].variant}
          confirmText={OPS[op].label}
          isLoading={pending}
          onClose={() => !pending && setOp(null)}
          onConfirm={run}
        >
          <label className="block space-y-1 text-xs text-fg-muted">
            Reason{OPS[op].needsReason ? "" : " (optional)"}
            <textarea
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              rows={2}
              maxLength={300}
              className="w-full rounded-md border border-border bg-surface px-3 py-2 text-sm text-fg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              placeholder={op === "warn" ? "The author sees this" : "Saved in the audit log"}
            />
          </label>
        </ConfirmDialog>
      ) : null}
    </div>
  );
}

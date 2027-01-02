import { CheckIcon, Eye, EyeOff, Trash2, XCircle } from "lucide-react";
import { Button, buttonVariants } from "@/ui/button";
import { istDate } from "@/lib/dates/ist-date";
import type { ReportRow } from "./reports-table";

interface ReportPhoneCardProps {
  report: ReportRow;
  /** Set once an admin has revealed the author (logged). */
  revealedUsername?: string;
  disabled: boolean;
  onReveal: () => void;
  onKeep: () => void;
  onHide: () => void;
  onDelete: () => void;
  onDismiss: () => void;
}

/** One report on a phone. Has every action the desktop table has. */
export function ReportPhoneCard({
  report,
  revealedUsername,
  disabled,
  onReveal,
  onKeep,
  onHide,
  onDelete,
  onDismiss,
}: ReportPhoneCardProps) {
  return (
    <div className="board-sheet p-4 space-y-3">
      <div className="flex items-center justify-between gap-2">
        <span className="font-semibold text-fg text-xs px-2 py-0.5 rounded-full bg-danger-subtle text-danger">
          {report.reason}
        </span>
        <span className="text-xs text-fg-muted">
          {istDate(report.createdAt, { year: true })}
        </span>
      </div>

      <p className="text-xs text-fg leading-relaxed whitespace-pre-wrap line-clamp-4">
        {report.postBody}
      </p>

      {report.details && (
        <p className="text-xs text-fg-muted bg-surface-muted p-2 rounded-lg">
          <span className="font-bold text-fg">Note:</span> {report.details}
        </p>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-border text-xs">
        <div className="text-xs text-fg-muted">
          Author:{" "}
          <span className="font-bold text-fg">
            {revealedUsername ? `@${revealedUsername}` : report.authorDisplayName ?? (report.postPseudonym || "Anonymous")}
          </span>
        </div>

        <div className="flex items-center gap-1.5">
          {report.authorUsername === null && !revealedUsername && (
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label="Reveal author (logged)"
              onClick={onReveal}
              disabled={disabled}
              className="text-brand-text"
            >
              <Eye aria-hidden />
            </Button>
          )}
          <button
            type="button"
            onClick={onKeep}
            disabled={disabled}
            className={buttonVariants({ variant: "primary", size: "sm" })}
          >
            <CheckIcon className="size-3" />
            <span>Keep</span>
          </button>
          <button
            type="button"
            onClick={onHide}
            disabled={disabled}
            className={buttonVariants({ variant: "outline", size: "sm" })}
          >
            <EyeOff className="size-3" />
            <span>Hide</span>
          </button>
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label="Delete"
            onClick={onDelete}
            disabled={disabled}
            className="text-danger hover:bg-danger-subtle"
          >
            <Trash2 aria-hidden />
          </Button>
          <Button variant="ghost" size="icon-sm" aria-label="Close report only" onClick={onDismiss} disabled={disabled}>
            <XCircle aria-hidden />
          </Button>
        </div>
      </div>
    </div>
  );
}

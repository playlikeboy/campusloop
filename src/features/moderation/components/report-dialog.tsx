"use client";

import { AlertTriangle, CheckCircle2, ChevronDown, Loader2, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { OverlayPortal } from "@/ui/overlay-portal";
import { usePresence } from "@/ui/hooks/use-mount-presence";

interface ReportDialogProps {
  postId: string;
  /** Set to report this comment on the post instead of the post itself. */
  commentId?: string;
  isOpen: boolean;
  onClose: () => void;
}

const REPORT_REASONS = [
  { value: "HARASSMENT", label: "Harassment or Bullying" },
  { value: "DOXXING", label: "Doxxing or Personal Info" },
  { value: "HATE_SPEECH", label: "Hate Speech" },
  { value: "SPAM", label: "Spam or Misleading" },
  { value: "OTHER", label: "Other Campus Guideline Violation" },
];

export function ReportDialog({ postId, commentId, isOpen, onClose }: ReportDialogProps) {
  const [reason, setReason] = useState("HARASSMENT");
  const [details, setDetails] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [success, setSuccess] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { mounted, state } = usePresence(isOpen);
  const panelRef = useRef<HTMLDivElement>(null);

  // The comments panel underneath listens for Escape too, so this one hears it first and keeps it.
  useEffect(() => {
    if (!isOpen) return;
    function handleKey(e: KeyboardEvent) {
      if (e.key !== "Escape") return;
      e.stopImmediatePropagation();
      onClose();
    }
    window.addEventListener("keydown", handleKey, true);
    return () => window.removeEventListener("keydown", handleKey, true);
  }, [isOpen, onClose]);

  // Focus goes into the dialog when it opens and back to the button that opened it.
  useEffect(() => {
    if (!isOpen || !mounted) return;
    const opener = document.activeElement;
    panelRef.current?.focus({ preventScroll: true });
    return () => {
      if (opener instanceof HTMLElement && opener.isConnected) opener.focus({ preventScroll: true });
    };
  }, [isOpen, mounted]);

  if (!mounted) return null;

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setIsLoading(true);
    setError(null);

    try {
      const target = commentId ? `/api/posts/${postId}/comments/${commentId}` : `/api/posts/${postId}`;
      const res = await fetch(`${target}/report`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reason, details }),
      });

      if (!res.ok) {
        const data = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(data.error || "Failed to submit report");
      }

      setSuccess(true);
      toast.success("Thank you. The report has been submitted to campus moderators.");
      setTimeout(() => {
        setSuccess(false);
        setDetails("");
        onClose();
      }, 1200);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Something went wrong");
    } finally {
      setIsLoading(false);
    }
  }

  return (
    <OverlayPortal>
      <div
        data-state={state}
        className="cl-overlay fixed inset-0 z-(--z-modal) flex items-center justify-center p-4 bg-overlay"
        onClick={onClose}
      >
        <div
          ref={panelRef}
          role="dialog"
          aria-modal="true"
          aria-labelledby="report-title"
          tabIndex={-1}
          data-state={state}
          className="cl-panel relative w-full max-w-md rounded-lg border border-border bg-surface p-6 shadow-2xl outline-none"
          onClick={(e) => e.stopPropagation()}
        >
          <button
            type="button"
            onClick={onClose}
            className="absolute right-4 top-4 size-8 rounded-full flex items-center justify-center text-fg-muted hover:text-fg hover:bg-surface-muted transition-colors cursor-pointer"
            aria-label="Close"
          >
            <X className="size-4" />
          </button>

          <div className="flex items-center gap-2.5 mb-4">
            <div className="size-9 rounded-xl bg-danger/10 text-danger flex items-center justify-center">
              <AlertTriangle className="size-5" />
            </div>
            <div>
              <h2 id="report-title" className="text-lg text-fg">{commentId ? "Report comment" : "Report post"}</h2>
              <p className="text-xs text-fg-muted">Keep your campus safe and constructive</p>
            </div>
          </div>

          {success ? (
            <div className="py-8 text-center space-y-2">
              <CheckCircle2 className="size-10 text-success mx-auto animate-in zoom-in-75 duration-300 ease-out" />
              <p className="text-sm font-bold text-fg">Report Submitted</p>
              <p className="text-xs text-fg-muted">Our campus safety team will review this shortly.</p>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-4">
              <div className="space-y-1.5">
                <label
                  htmlFor="report-reason"
                  className="text-sm font-semibold text-fg"
                >
                  Reason
                </label>
                <div className="relative">
                  <select
                    id="report-reason"
                    value={reason}
                    onChange={(e) => setReason(e.target.value)}
                    className="w-full appearance-none rounded-sm border border-border bg-surface px-3.5 py-2.5 text-xs text-fg font-semibold outline-none focus-visible:border-brand focus-visible:ring-2 focus-visible:ring-ring/30 cursor-pointer pr-9"
                  >
                    {REPORT_REASONS.map((r) => (
                      <option key={r.value} value={r.value} className="bg-surface text-fg">
                        {r.label}
                      </option>
                    ))}
                  </select>
                  <ChevronDown className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 size-4 text-fg-muted" />
                </div>
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="report-details"
                  className="text-sm font-semibold text-fg"
                >
                  Details (optional)
                </label>
                <textarea
                  id="report-details"
                  value={details}
                  onChange={(e) => setDetails(e.target.value)}
                  rows={3}
                  placeholder="Explain the context for moderators..."
                  className="w-full rounded-sm border border-border bg-surface px-3.5 py-2.5 text-base text-fg placeholder:text-fg-subtle outline-none focus-visible:border-brand focus-visible:ring-2 focus-visible:ring-ring/30 resize-none"
                />
              </div>

              {error && (
                <div role="alert" className="rounded-xl bg-danger/15 p-3 text-xs text-danger border border-danger/20 font-medium">
                  {error}
                </div>
              )}

              <div className="flex gap-2.5 justify-end pt-2">
                <button
                  type="button"
                  onClick={onClose}
                  className="rounded-xl border border-border px-4 py-2 text-xs font-bold text-fg-muted hover:bg-surface-muted hover:text-fg transition-colors cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isLoading}
                  className="rounded-md bg-danger px-5 py-2 text-xs font-bold text-danger-fg hover:bg-danger/90 transition-colors cursor-pointer select-none disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-bg flex items-center gap-1.5"
                >
                  {isLoading ? (
                    <>
                      <Loader2 className="size-3.5 animate-spin" />
                      <span>Submitting...</span>
                    </>
                  ) : (
                    <span>Report</span>
                  )}
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </OverlayPortal>
  );
}

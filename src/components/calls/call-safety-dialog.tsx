"use client";

import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import type { CallPartner, CallType } from "@/lib/calls/call-session";
import { cn } from "@/lib/utils";

/** Same reason codes as post reports, so moderators see one list. */
const REASONS = [
  { value: "HARASSMENT", label: "Harassment or bullying" },
  { value: "SEXUAL", label: "Nudity or sexual behaviour" },
  { value: "HATE_SPEECH", label: "Hate speech" },
  { value: "SPAM", label: "Spam or a scam" },
  { value: "OTHER", label: "Something else" },
] as const;

const ALREADY_REPORTED = 409;
const MAX_DETAILS = 1000;

async function readError(res: Response, fallback: string) {
  const body = (await res.json().catch(() => ({}))) as { error?: string };
  return body.error || fallback;
}

interface CallSafetyDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  partner: CallPartner;
  callType: CallType;
  onHangUp: () => void;
}

/** In-call safety: hang up, report the other person, or block them (which also ends the call). */
export function CallSafetyDialog({ open, onOpenChange, partner, callType, onHangUp }: CallSafetyDialogProps) {
  const [step, setStep] = useState<"menu" | "report">("menu");
  const [confirmBlock, setConfirmBlock] = useState(false);
  const [blocking, setBlocking] = useState(false);
  const userUrl = `/api/users/${encodeURIComponent(partner.id)}`;

  function close() {
    onOpenChange(false);
    setStep("menu");
  }

  async function block() {
    setBlocking(true);
    try {
      const res = await fetch(`${userUrl}/block`, { method: "POST" });
      if (!res.ok) throw new Error(await readError(res, "Couldn't block them. Try again."));
      toast.success(`Blocked ${partner.displayName}`);
      onHangUp();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Couldn't block them. Try again.");
      setBlocking(false);
    }
  }

  return (
    <>
      <Dialog open={open} onOpenChange={(next) => (next ? onOpenChange(true) : close())}>
        <DialogContent className="max-w-sm">
          {step === "menu" ? (
            <>
              <DialogHeader>
                <DialogTitle>Feel unsafe?</DialogTitle>
                <DialogDescription>
                  You can leave at any time. {partner.displayName} isn&apos;t told if you report or block
                  them.
                </DialogDescription>
              </DialogHeader>
              <div className="flex flex-col gap-2">
                <Button variant="danger" onClick={onHangUp}>
                  End call
                </Button>
                <Button
                  variant="secondary"
                  onClick={() => {
                    close();
                    setConfirmBlock(true);
                  }}
                >
                  Block and end call
                </Button>
                <Button variant="secondary" onClick={() => setStep("report")}>
                  Report {partner.displayName}
                </Button>
              </div>
            </>
          ) : (
            <ReportForm url={`${userUrl}/report`} partner={partner} callType={callType} onDone={close} />
          )}
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        isOpen={confirmBlock}
        onClose={() => setConfirmBlock(false)}
        onConfirm={block}
        isLoading={blocking}
        title={`Block ${partner.displayName}?`}
        description="The call ends now. Neither of you can message or call the other. They aren't told. You can unblock from their profile."
        confirmText={blocking ? "Blocking…" : "Block and end call"}
        variant="danger"
      />
    </>
  );
}

function ReportForm({
  url,
  partner,
  callType,
  onDone,
}: {
  url: string;
  partner: CallPartner;
  callType: CallType;
  onDone: () => void;
}) {
  const [reason, setReason] = useState<string>(REASONS[0].value);
  const [details, setDetails] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (sending) return;
    setSending(true);
    setError(null);
    try {
      const res = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          reason,
          details: `During a ${callType === "video" ? "video" : "voice"} call. ${details.trim()}`.trim(),
        }),
      });
      if (res.status === ALREADY_REPORTED) {
        toast.info(`You already reported ${partner.displayName}. We have it.`);
      } else if (!res.ok) {
        throw new Error(await readError(res, "Couldn't send the report. Try again."));
      } else {
        toast.success("Report sent. Our team will look into it.");
      }
      onDone();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't send the report. Try again.");
      setSending(false);
    }
  }

  return (
    <form onSubmit={submit} className="space-y-4">
      <DialogHeader>
        <DialogTitle>Report {partner.displayName}</DialogTitle>
        <DialogDescription>The call goes on until you end it.</DialogDescription>
      </DialogHeader>
      <fieldset className="space-y-1">
        <legend className="pb-1 text-sm font-semibold text-fg">What happened?</legend>
        {REASONS.map((option) => (
          <label
            key={option.value}
            className={cn(
              "flex min-h-11 cursor-pointer items-center gap-3 rounded-md px-3 text-sm font-medium text-fg transition-ui hover:bg-surface-muted",
              reason === option.value && "bg-surface-muted"
            )}
          >
            <input
              type="radio"
              name="call-report-reason"
              value={option.value}
              checked={reason === option.value}
              onChange={() => setReason(option.value)}
              className="size-4 accent-brand"
            />
            {option.label}
          </label>
        ))}
      </fieldset>
      <div className="space-y-1.5">
        <Label htmlFor="call-report-details">Details (optional)</Label>
        <Textarea
          id="call-report-details"
          value={details}
          onChange={(e) => setDetails(e.target.value)}
          maxLength={MAX_DETAILS}
          rows={3}
        />
      </div>
      {error && (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      )}
      <div className="flex gap-2">
        <Button type="button" variant="ghost" className="flex-1" onClick={onDone}>
          Cancel
        </Button>
        <Button type="submit" variant="danger" className="flex-1" loading={sending}>
          Send report
        </Button>
      </div>
    </form>
  );
}

"use client";

import { useEffect, useState } from "react";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { FormField } from "@/components/ui/form-field";
import { Textarea } from "@/components/ui/textarea";
import { cleanRevealReason, REVEAL_REASON_MAX, REVEAL_REASON_MIN } from "../_lib/reveal-reason";

interface RevealAuthorDialogProps {
  isOpen: boolean;
  isLoading?: boolean;
  onClose: () => void;
  onReveal: (reason: string) => void | Promise<void>;
}

/** Asks why before an anonymous author is revealed. The server action refuses without a reason too. */
export function RevealAuthorDialog({ isOpen, isLoading, onClose, onReveal }: RevealAuthorDialogProps) {
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) {
      setReason("");
      setError(null);
    }
  }, [isOpen]);

  function confirm() {
    const cleaned = cleanRevealReason(reason);
    if (!cleaned) {
      setError(`Write at least ${REVEAL_REASON_MIN} characters.`);
      return;
    }
    return onReveal(cleaned);
  }

  return (
    <ConfirmDialog
      isOpen={isOpen}
      title="Reveal the author?"
      description="Only do this for safety or legal reasons. Students post here expecting to stay anonymous."
      confirmText="Reveal author"
      variant="warning"
      isLoading={isLoading}
      onClose={onClose}
      onConfirm={confirm}
    >
      <FormField
        label="Reason"
        required
        error={error}
        hint="Saved in the audit log with your name. For example: threat of violence, report 4821."
      >
        <Textarea
          value={reason}
          rows={3}
          maxLength={REVEAL_REASON_MAX}
          onChange={(e) => {
            setReason(e.target.value);
            setError(null);
          }}
        />
      </FormField>
    </ConfirmDialog>
  );
}

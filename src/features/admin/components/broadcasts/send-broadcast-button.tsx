"use client";

import { Send } from "lucide-react";
import { useState } from "react";
import { Button } from "@/ui/button";
import { ConfirmDialog } from "@/ui/confirm-dialog";

interface SendBroadcastButtonProps {
  /** Who gets it, e.g. "every college" or one college's name. */
  audience: string;
  notifies: boolean;
  isPublishing: boolean;
  /** Checks the draft and tells the admin what is missing. */
  isReady: () => boolean;
  onPublish: () => Promise<void>;
}

/** A broadcast goes out at once and cannot be called back, so it asks before sending. */
export function SendBroadcastButton({ audience, notifies, isPublishing, isReady, onPublish }: SendBroadcastButtonProps) {
  const [open, setOpen] = useState(false);

  return (
    <>
      <Button
        type="button"
        className="w-full"
        loading={isPublishing}
        onClick={() => {
          if (isReady()) setOpen(true);
        }}
      >
        {!isPublishing && <Send aria-hidden />}
        {isPublishing ? "Sending" : "Send broadcast"}
      </Button>
      <ConfirmDialog
        isOpen={open}
        variant="warning"
        title="Send this broadcast?"
        description={`It goes live for ${audience} now.${notifies ? " Each student also gets a notification, which can't be taken back." : ""}`}
        confirmText="Send broadcast"
        isLoading={isPublishing}
        onConfirm={async () => {
          await onPublish();
          setOpen(false);
        }}
        onClose={() => setOpen(false)}
      />
    </>
  );
}

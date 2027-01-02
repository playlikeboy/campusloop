"use client";

import { Copy, CornerUpLeft, Trash2 } from "lucide-react";
import { Button } from "@/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/ui/dialog";
import type { CachedMessage } from "@/features/chat/lib/chat-cache";
import { messageKind } from "@/features/chat/lib/chat-format";
import { ChatReactionBar } from "./chat-reactions";

const ROW =
  "flex min-h-12 w-full cursor-pointer items-center gap-3 rounded-md px-3 text-left text-base font-medium transition-ui outline-none hover:bg-surface-muted focus-visible:bg-surface-muted";

interface OptionsProps {
  msg: CachedMessage | null;
  currentUserId: string;
  onClose: () => void;
  onReact: (msgId: string, emoji: string) => void;
  onReply: (msg: CachedMessage) => void;
  onCopy: (msg: CachedMessage) => void;
  onDelete: (msg: CachedMessage) => void;
}

/** Long-press / "more" sheet for one message: react, reply, copy, and delete for your own. */
export function ChatMessageOptionsDialog({
  msg,
  currentUserId,
  onClose,
  onReact,
  onReply,
  onCopy,
  onDelete,
}: OptionsProps) {
  const deleted = msg ? messageKind(msg.body) === "deleted" : false;
  return (
    <Dialog open={msg !== null} onOpenChange={(open) => !open && onClose()}>
      {msg && (
        <DialogContent className="max-w-sm space-y-3">
          <DialogHeader className="mb-0">
            <DialogTitle>Message</DialogTitle>
          </DialogHeader>
          {!deleted && (
            <ChatReactionBar
              size="md"
              className="shadow-none"
              onPick={(emoji) => {
                onReact(msg.id, emoji);
                onClose();
              }}
            />
          )}
          <div className="space-y-0.5">
            {!deleted && (
              <>
                <button
                  type="button"
                  className={ROW}
                  onClick={() => {
                    onReply(msg);
                    onClose();
                  }}
                >
                  <CornerUpLeft className="size-5 text-fg-muted" /> Reply
                </button>
                <button type="button" className={ROW} onClick={() => onCopy(msg)}>
                  <Copy className="size-5 text-fg-muted" /> Copy text
                </button>
              </>
            )}
            {/* Only the sender can delete a message; the server refuses anyone else. */}
            {!deleted && msg.senderId === currentUserId && (
              <button
                type="button"
                className={`${ROW} text-danger hover:bg-danger-subtle`}
                onClick={() => onDelete(msg)}
              >
                <Trash2 className="size-5" /> Delete
              </button>
            )}
          </div>
        </DialogContent>
      )}
    </Dialog>
  );
}

/** Confirm deleting your own message. The server keeps one copy, so it goes for everyone. */
export function ChatDeleteMessageDialog({
  msg,
  onClose,
  onConfirm,
}: {
  msg: CachedMessage | null;
  onClose: () => void;
  onConfirm: (msgId: string) => void;
}) {
  return (
    <Dialog open={msg !== null} onOpenChange={(open) => !open && onClose()}>
      {msg && (
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>Delete this message?</DialogTitle>
            <DialogDescription>It will be deleted for everyone in this chat.</DialogDescription>
          </DialogHeader>
          <div className="flex flex-col gap-2">
            <Button variant="danger" onClick={() => onConfirm(msg.id)}>
              Delete for everyone
            </Button>
            <Button variant="ghost" onClick={onClose}>
              Cancel
            </Button>
          </div>
        </DialogContent>
      )}
    </Dialog>
  );
}

"use client";

import { ArrowLeft, Ban, Camera, ImageIcon, MoreHorizontal, Move, QrCode, Share2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import useSWR from "swr";
import { Button, buttonVariants } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { fetcher } from "@/lib/api";
import { cn } from "@/lib/utils";

interface ProfileCoverActionsProps {
  isOwnProfile: boolean;
  hasBanner: boolean;
  onShare: () => void;
  onQr: () => void;
  onPickCover: () => void;
  onUploadCover: () => void;
  onRepositionCover: () => void;
  /** Someone else's profile, viewed while signed in: offer Block / Unblock. */
  blockTarget?: { id: string; username: string; displayName: string } | null;
}

/** Block / Unblock for another student's profile, through /api/users/[id]/block. */
function useBlockToggle(target: { id: string; username: string; displayName: string } | null | undefined) {
  const { data, mutate } = useSWR<{ users: { id: string }[] }>(target ? "/api/users/blocked" : null, fetcher, {
    revalidateOnFocus: false,
  });
  const isBlocked = Boolean(target && data?.users?.some((u) => u.id === target.id));
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [pending, setPending] = useState(false);

  async function setBlocked(next: boolean) {
    if (!target) return;
    setPending(true);
    try {
      const res = await fetch(`/api/users/${encodeURIComponent(target.id)}/block`, {
        method: next ? "POST" : "DELETE",
      });
      if (!res.ok) {
        const body = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(body.error || "Something went wrong. Try again.");
      }
      await mutate();
      toast.success(next ? `Blocked @${target.username}` : `Unblocked @${target.username}`);
      setConfirmOpen(false);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Something went wrong. Try again.");
    } finally {
      setPending(false);
    }
  }

  return { isBlocked, confirmOpen, setConfirmOpen, pending, setBlocked };
}

/**
 * Cover buttons: back on the left, share plus a "more" menu on the right.
 * QR code and cover tools live in the menu so the cover stays clear on phones.
 */
export function ProfileCoverActions({
  isOwnProfile,
  hasBanner,
  onShare,
  onQr,
  onPickCover,
  onUploadCover,
  onRepositionCover,
  blockTarget,
}: ProfileCoverActionsProps) {
  const router = useRouter();
  const block = useBlockToggle(isOwnProfile ? null : blockTarget);
  const icon = "shadow-sm";

  return (
    <>
      <Button
        variant="circleIcon"
        size="icon"
        className={icon}
        onClick={() => router.back()}
        aria-label="Go back"
      >
        <ArrowLeft aria-hidden="true" />
      </Button>
      <div className="flex items-center gap-2">
        <Button
          variant="circleIcon"
          size="icon"
          className={icon}
          onClick={onShare}
          aria-label="Share profile"
        >
          <Share2 aria-hidden="true" />
        </Button>
        <DropdownMenu>
          <DropdownMenuTrigger
            aria-label="More profile options"
            className={cn(buttonVariants({ variant: "circleIcon", size: "icon" }), icon)}
          >
            <MoreHorizontal aria-hidden="true" />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem onClick={onQr}>
              <QrCode aria-hidden="true" />
              Show QR code
            </DropdownMenuItem>
            {isOwnProfile && (
              <>
                <DropdownMenuItem onClick={onUploadCover}>
                  <Camera aria-hidden="true" />
                  Upload cover photo
                </DropdownMenuItem>
                <DropdownMenuItem onClick={onPickCover}>
                  <ImageIcon aria-hidden="true" />
                  Pick a cover photo
                </DropdownMenuItem>
                {hasBanner && (
                  <DropdownMenuItem onClick={onRepositionCover}>
                    <Move aria-hidden="true" />
                    Move cover photo
                  </DropdownMenuItem>
                )}
              </>
            )}
            {!isOwnProfile && blockTarget && (
              <>
                <DropdownMenuSeparator />
                {block.isBlocked ? (
                  <DropdownMenuItem disabled={block.pending} onClick={() => void block.setBlocked(false)}>
                    <Ban aria-hidden="true" />
                    Unblock @{blockTarget.username}
                  </DropdownMenuItem>
                ) : (
                  <DropdownMenuItem variant="danger" onClick={() => block.setConfirmOpen(true)}>
                    <Ban aria-hidden="true" />
                    Block @{blockTarget.username}
                  </DropdownMenuItem>
                )}
              </>
            )}
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
      {!isOwnProfile && blockTarget && (
        <ConfirmDialog
          isOpen={block.confirmOpen}
          onClose={() => block.setConfirmOpen(false)}
          onConfirm={() => block.setBlocked(true)}
          isLoading={block.pending}
          title={`Block ${blockTarget.displayName}?`}
          description="Neither of you can message, follow, comment on, reply to or like the other, and their posts leave your feed. They aren't told. You can unblock from this menu."
          confirmText={block.pending ? "Blocking…" : "Block"}
          variant="danger"
        />
      )}
    </>
  );
}

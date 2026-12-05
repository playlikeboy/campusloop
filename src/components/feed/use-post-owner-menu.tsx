"use client";

import { Archive, Edit3 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { archivePost, deletePost } from "@/app/(app)/(main)/post/actions";
import { AnimatedIcon, AnimateTrash2 } from "@/components/ui/animated-icon";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { DropdownMenuItem } from "@/components/ui/dropdown-menu";
import type { FeedPost } from "@/hooks/use-feed";

/**
 * The post owner's menu actions (Edit, Hide from feed, Delete), shared by the
 * feed card and the full-screen post view so both offer the same choices.
 *
 * Returns the menu items (render inside a DropdownMenuContent) and the delete
 * confirmation (render outside the menu, so it survives the menu closing).
 */
export function usePostOwnerMenu(post: Pick<FeedPost, "id" | "status">, options?: { onDeleted?: () => void }) {
  const router = useRouter();
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [isArchiving, setIsArchiving] = useState(false);

  async function handleToggleArchive() {
    setIsArchiving(true);
    try {
      const res = await archivePost(post.id);
      toast.success(res.isArchived ? "Hidden from the feed. Only you can see it." : "Back on the feed");
      router.refresh();
    } catch {
      toast.error("Couldn't update this post. Try again.");
    } finally {
      setIsArchiving(false);
    }
  }

  const items = (
    <>
      <DropdownMenuItem onClick={() => router.push(`/post/${post.id}/edit`)}>
        <Edit3 aria-hidden />
        Edit post
      </DropdownMenuItem>
      <DropdownMenuItem disabled={isArchiving} onClick={handleToggleArchive}>
        <Archive aria-hidden />
        {post.status === "ARCHIVED" ? "Show on feed again" : "Hide from feed"}
      </DropdownMenuItem>
      <DropdownMenuItem variant="danger" onClick={() => setShowDeleteConfirm(true)}>
        <AnimatedIcon icon={AnimateTrash2} animation="shake" size={16} />
        Delete post
      </DropdownMenuItem>
    </>
  );

  const dialog = (
    <ConfirmDialog
      isOpen={showDeleteConfirm}
      onClose={() => setShowDeleteConfirm(false)}
      onConfirm={async () => {
        setIsDeleting(true);
        try {
          await deletePost(post.id);
          toast.success("Post deleted");
          if (options?.onDeleted) options.onDeleted();
          else router.refresh();
        } catch {
          toast.error("Couldn't delete the post. Try again.");
        } finally {
          setIsDeleting(false);
          setShowDeleteConfirm(false);
        }
      }}
      title="Delete post?"
      description="It will be removed from your profile and everyone's feed. You can't undo this."
      confirmText={isDeleting ? "Deleting…" : "Delete"}
      variant="danger"
    />
  );

  return { items, dialog };
}

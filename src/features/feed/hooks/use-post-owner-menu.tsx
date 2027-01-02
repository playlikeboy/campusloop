"use client";

import { Archive, Edit3, Rocket } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { removePostFromFeeds, restorePostToFeeds } from "@/features/feed/lib/feed-mutations";
import { archivePost, deletePost } from "@/server/posts/actions";
import { AnimatedIcon, AnimateTrash2 } from "@/ui/animated-icon";
import { ConfirmDialog } from "@/ui/confirm-dialog";
import { DropdownMenuItem } from "@/ui/dropdown-menu";
import type { FeedPost } from "@/lib/feed/feed-post";

/**
 * The post owner's menu actions (Edit, Hide from feed, Delete), shared by the
 * feed card and the full-screen post view so both offer the same choices.
 *
 * Returns the menu items (render inside a DropdownMenuContent) and the delete
 * confirmation (render outside the menu, so it survives the menu closing).
 */
export function usePostOwnerMenu(
  post: Pick<FeedPost, "id" | "status"> & Partial<Pick<FeedPost, "isAnonymous" | "type" | "boosted">>,
  options?: { onDeleted?: () => void }
) {
  const router = useRouter();
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [isArchiving, setIsArchiving] = useState(false);

  async function handleToggleArchive() {
    setIsArchiving(true);
    try {
      const res = await archivePost(post.id);
      if (res.isArchived) removePostFromFeeds(post.id);
      else restorePostToFeeds(post.id);
      toast.success(res.isArchived ? "Hidden from the feed. Only you can see it." : "Back on the feed");
      router.refresh();
    } catch {
      toast.error("Couldn't update this post. Try again.");
    } finally {
      setIsArchiving(false);
    }
  }

  const [isBoosting, setIsBoosting] = useState(false);
  // Pro weekly boost. Anonymous posts and confessions can't be boosted.
  const canOfferBoost =
    post.status === "PUBLISHED" && !post.isAnonymous && post.type !== "CONFESSION" && post.type !== "ANONYMOUS";

  async function handleBoost() {
    setIsBoosting(true);
    try {
      const res = await fetch("/api/plans/boost", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ postId: post.id }),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string; code?: string };
      if (res.ok) {
        toast.success("Boosted for 24h. It'll show up higher on your campus feed.");
        router.refresh();
      } else if (data.code === "PRO_ONLY") {
        toast("Post boosts come with Pro.", { action: { label: "See Pro", onClick: () => router.push("/pricing") } });
      } else {
        toast.error(data.error || "Couldn't boost this post.");
      }
    } catch {
      toast.error("Couldn't boost this post. Try again.");
    } finally {
      setIsBoosting(false);
    }
  }

  const items = (
    <>
      {canOfferBoost && !post.boosted && (
        <DropdownMenuItem disabled={isBoosting} onClick={() => void handleBoost()}>
          <Rocket aria-hidden />
          {isBoosting ? "Boosting…" : "Boost for 24h"}
        </DropdownMenuItem>
      )}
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
          removePostFromFeeds(post.id);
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

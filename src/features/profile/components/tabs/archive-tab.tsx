"use client";

import { Archive, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { archivePost, deletePost } from "@/server/posts/actions";
import { Button } from "@/ui/button";
import { EmptyState } from "@/ui/empty-state";
import { FeedCard } from "@/features/feed/components/feed-card";
import { Skeleton } from "@/ui/skeleton";
import type { FeedPost } from "@/lib/feed/feed-post";

/** Your archived posts. Only you can see this tab. */
export function ArchiveTab({ currentUserId }: { currentUserId: string }) {
  const router = useRouter();
  const [posts, setPosts] = useState<FeedPost[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  // archivePost is a toggle, so a second tap would archive the post again.
  const [busyId, setBusyId] = useState<string | null>(null);

  const load = useCallback(async () => {
    setIsLoading(true);
    setFailed(false);
    try {
      const res = await fetch("/api/posts/archived");
      if (!res.ok) throw new Error("load failed");
      setPosts((await res.json()) as FeedPost[]);
    } catch {
      setFailed(true);
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function restore(postId: string) {
    setBusyId(postId);
    try {
      await archivePost(postId);
      toast.success("Post is public again");
      setPosts((prev) => prev.filter((p) => p.id !== postId));
      router.refresh();
    } catch {
      toast.error("Couldn't restore the post. Try again.");
    } finally {
      setBusyId(null);
    }
  }

  async function remove(postId: string) {
    if (!window.confirm("Delete this post for good? This can't be undone.")) return;
    setBusyId(postId);
    try {
      await deletePost(postId);
      toast.success("Post deleted");
      setPosts((prev) => prev.filter((p) => p.id !== postId));
      router.refresh();
    } catch {
      toast.error("Couldn't delete the post. Try again.");
    } finally {
      setBusyId(null);
    }
  }

  if (isLoading) {
    return (
      <div className="board-stack" aria-busy="true">
        <Skeleton className="h-32 rounded-lg" />
        <Skeleton className="h-32 rounded-lg" />
      </div>
    );
  }

  if (failed) {
    return (
      <EmptyState
        icon={Archive}
        title="Couldn't load your archive"
        description="Check your connection and try again."
        action={<Button onClick={() => void load()}>Try again</Button>}
      />
    );
  }

  if (posts.length === 0) {
    return (
      <EmptyState
        icon={Archive}
        title="Nothing archived"
        description="Archive a post from its menu to hide it from everyone but you."
      />
    );
  }

  return (
    <div className="board-stack">
      <p className="px-4 text-sm text-fg-muted sm:px-1">Only you can see these posts.</p>
      {posts.map((post) => (
        <article key={post.id} className="space-y-1.5">
          <div className="flex flex-wrap items-center justify-end gap-2 px-4 sm:px-0">
            <Button size="sm" variant="outline" disabled={busyId !== null} onClick={() => restore(post.id)}>
              Make public
            </Button>
            <Button
              size="sm"
              variant="ghost"
              className="text-danger"
              disabled={busyId !== null}
              onClick={() => remove(post.id)}
            >
              <Trash2 aria-hidden="true" />
              Delete
            </Button>
          </div>
          <FeedCard post={post} currentUserId={currentUserId} disableNavigation />
        </article>
      ))}
    </div>
  );
}

"use client";

import { CheckCircle2, ExternalLink, Filter, Ghost, Keyboard, Trash2, XCircle } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { buttonVariants } from "@/ui/button";
import { Chip } from "@/ui/chip";
import { ConfirmDialog } from "@/ui/confirm-dialog";
import { istDate, istTime } from "@/lib/dates/ist-date";
import { cn } from "@/lib/utils";
import { reviewShortcut } from "@/features/admin/lib/review-shortcuts";
import type { PendingPost } from "@/server/admin/queries";
import { approvePendingPost, deletePost, rejectPendingPost } from "@/server/admin/actions/posts";

interface ReviewQueueClientProps {
  initialPosts: PendingPost[];
}

export function ReviewQueueClient({ initialPosts }: ReviewQueueClientProps) {
  const router = useRouter();
  const [posts, setPosts] = useState(initialPosts);
  const [selectedIndex, setSelectedIndex] = useState<number>(0);
  const [riskFilter, setRiskFilter] = useState<"ALL" | "HIGH" | "MEDIUM" | "LOW">("ALL");
  const [isLoading, setIsLoading] = useState(false);
  const [deleteTargetId, setDeleteTargetId] = useState<string | null>(null);

  // Filter posts by risk score
  const filteredPosts = posts.filter((p) => {
    if (riskFilter === "HIGH") return p.riskScore >= 70;
    if (riskFilter === "MEDIUM") return p.riskScore >= 40 && p.riskScore < 70;
    if (riskFilter === "LOW") return p.riskScore < 40;
    return true;
  });

  // Publishing or hiding the last post shortens the list, so keep the selection inside it.
  const activeIndex = Math.min(selectedIndex, Math.max(filteredPosts.length - 1, 0));
  const activePost = filteredPosts[activeIndex] || null;

  async function handleApprove(postId: string) {
    setIsLoading(true);
    try {
      await approvePendingPost(postId);
      setPosts((prev) => prev.filter((p) => p.id !== postId));
      toast.success("Post approved");
      router.refresh();
    } catch (err: any) {
      toast.error(err.message || "Failed to approve post");
    } finally {
      setIsLoading(false);
    }
  }

  async function handleReject(postId: string) {
    setIsLoading(true);
    try {
      await rejectPendingPost(postId);
      setPosts((prev) => prev.filter((p) => p.id !== postId));
      toast.success("Post hidden");
      router.refresh();
    } catch (err: any) {
      toast.error(err.message || "Failed to reject post");
    } finally {
      setIsLoading(false);
    }
  }

  async function confirmDelete() {
    if (!deleteTargetId) return;
    setIsLoading(true);
    try {
      await deletePost(deleteTargetId);
      setPosts((prev) => prev.filter((p) => p.id !== deleteTargetId));
      toast.success("Post deleted");
      setDeleteTargetId(null);
      router.refresh();
    } catch (err: any) {
      toast.error(err.message || "Failed to delete post");
    } finally {
      setIsLoading(false);
    }
  }

  // Keyboard navigation shortcuts
  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      // Don't trigger if typing in form inputs
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.isContentEditable)
      ) {
        return;
      }

      const action = reviewShortcut(e);
      if (!action || !activePost || isLoading || deleteTargetId) return;
      e.preventDefault();
      if (action === "next") setSelectedIndex(Math.min(activeIndex + 1, filteredPosts.length - 1));
      else if (action === "previous") setSelectedIndex(Math.max(activeIndex - 1, 0));
      else if (action === "publish") handleApprove(activePost.id);
      else handleReject(activePost.id);
    }

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [filteredPosts, activeIndex, activePost, isLoading, deleteTargetId]);

  function riskBadge(score: number) {
    if (score >= 70) {
      return (
        <span className="px-2 py-0.5 rounded-full text-xs font-semibold bg-danger-subtle text-danger">
          High risk · {score}
        </span>
      );
    }
    if (score >= 40) {
      return (
        <span className="px-2 py-0.5 rounded-full text-xs font-semibold bg-warning-subtle text-warning">
          Medium risk · {score}
        </span>
      );
    }
    return (
      <span className="px-2 py-0.5 rounded-full text-xs font-semibold bg-surface-muted text-fg-muted">
        Low risk · {score}
      </span>
    );
  }

  return (
    <div className="space-y-4">
      {/* Filter and Keyboard Help Bar */}
      <div className="board-sheet flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3">
        <div className="flex items-center gap-1.5 flex-wrap">
          <span className="text-xs font-bold text-fg-muted mr-1 flex items-center gap-1">
            <Filter className="size-3" /> Filter:
          </span>
          {(["ALL", "HIGH", "MEDIUM", "LOW"] as const).map((filter) => (
            <Chip
              size="sm"
              selected={riskFilter === filter}
              key={filter}
              onClick={() => {
                setRiskFilter(filter);
                setSelectedIndex(0);
              }}
            >
              {filter === "ALL" ? "All" : `${filter.charAt(0)}${filter.slice(1).toLowerCase()} risk`}
            </Chip>
          ))}
          <span className="text-xs font-semibold text-fg-muted ml-2">({filteredPosts.length} {filteredPosts.length === 1 ? "post" : "posts"})</span>
        </div>

        {/* Keyboard shortcut tips */}
        <div className="hidden lg:flex items-center gap-2 text-xs text-fg-muted font-mono">
          <Keyboard className="size-3 text-fg-muted" />
          <span>Shortcuts:</span>
          <span className="px-1.5 py-0.5 bg-surface-muted rounded border border-border text-xs">A</span>
          <span>Publish</span>
          <span className="px-1.5 py-0.5 bg-surface-muted rounded border border-border text-xs">R</span>
          <span>Hide</span>
          <span className="px-1.5 py-0.5 bg-surface-muted rounded border border-border text-xs">J/K</span>
          <span>Next, back</span>
        </div>
      </div>

      {/* Queue Stream */}
      {filteredPosts.length === 0 ? (
        <div className="board-sheet p-12 text-center space-y-2">
          <CheckCircle2 className="size-8 text-success mx-auto" />
          <h2 className="text-lg text-fg">Nothing to review</h2>
          <p className="text-xs text-fg-muted max-w-sm mx-auto">No held posts match this filter.</p>
        </div>
      ) : (
        <div className="space-y-3">
          {filteredPosts.map((post, index) => {
            const isSelected = index === activeIndex;
            return (
              <article
                key={post.id}
                onClick={() => setSelectedIndex(index)}
                className={cn(
                  "board-sheet cursor-pointer space-y-3 p-4 sm:p-5",
                  isSelected && "ring-2 ring-ring"
                )}
              >
                {/* Meta Row */}
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 flex-wrap">
                    {riskBadge(post.riskScore)}
                    <span className="px-2 py-0.5 rounded-full text-xs font-semibold bg-surface-muted text-fg">
                      {post.type}
                    </span>
                    {post.isAnonymous ? (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-semibold text-fg-muted bg-surface-muted">
                        <Ghost className="size-3" />
                        <span>{post.pseudonym || "Anonymous"}</span>
                      </span>
                    ) : (
                      <span className="text-xs font-semibold text-fg-muted">With name</span>
                    )}
                  </div>

                  <span className="text-xs text-fg-muted font-medium">
                    {post.institutionName?.split(",")[0] || "No college"} ·{" "}
                    {istDate(post.createdAt, { year: true })}, {istTime(post.createdAt)}
                  </span>
                </div>

                {/* Body Content */}
                <p className="text-sm text-fg leading-relaxed whitespace-pre-wrap">{post.body}</p>

                {/* Actions Row */}
                <div className="flex items-center justify-between gap-2 pt-2 border-t border-border flex-wrap">
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={isLoading}
                      onClick={(e) => {
                        e.stopPropagation();
                        handleApprove(post.id);
                      }}
                      className={buttonVariants({ variant: "primary", size: "sm" })}
                    >
                      <CheckCircle2 className="size-3.5" />
                      <span>Publish</span>
                    </button>

                    <button
                      type="button"
                      disabled={isLoading}
                      onClick={(e) => {
                        e.stopPropagation();
                        handleReject(post.id);
                      }}
                      className={buttonVariants({ variant: "danger", size: "sm" })}
                    >
                      <XCircle className="size-3.5" />
                      <span>Hide</span>
                    </button>

                    <button
                      type="button"
                      disabled={isLoading}
                      onClick={(e) => {
                        e.stopPropagation();
                        setDeleteTargetId(post.id);
                      }}
                      className={buttonVariants({ variant: "outline", size: "sm" })}
                    >
                      <Trash2 className="size-3.5" />
                      <span>Delete</span>
                    </button>
                  </div>

                  <Link
                    href={`/post/${post.id}`}
                    target="_blank"
                    onClick={(e) => e.stopPropagation()}
                    className="inline-flex items-center gap-1 text-xs font-semibold text-brand-text hover:underline ml-auto"
                  >
                    <span>View post</span>
                    <ExternalLink className="size-3" />
                  </Link>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Delete Confirmation Modal */}
      <ConfirmDialog
        isOpen={Boolean(deleteTargetId)}
        onClose={() => setDeleteTargetId(null)}
        title="Delete this post?"
        description="It will be deleted for good."
        confirmText="Delete post"
        variant="danger"
        isLoading={isLoading}
        onConfirm={confirmDelete}
      />
    </div>
  );
}

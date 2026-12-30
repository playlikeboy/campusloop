"use client";

import Link from "next/link";
import useSWR from "swr";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";
import { fetcher } from "@/lib/api";
import { initialOf } from "@/lib/utils";

interface Liker {
  id: string;
  displayName: string;
  username: string;
  avatarUrl: string | null;
}

interface StoryLikersDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  storyId: string;
}

/** Who liked your story. The list is private to the author; the API checks that. */
export function StoryLikersDialog({ open, onOpenChange, storyId }: StoryLikersDialogProps) {
  const { data, error, isLoading, mutate } = useSWR<{ likers: Liker[] }>(
    open ? `/api/stories/${storyId}/like` : null,
    fetcher,
    { revalidateOnFocus: false }
  );
  const likers = data?.likers ?? [];

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-sm">
        <DialogHeader>
          <DialogTitle>Liked by</DialogTitle>
          <DialogDescription>Only you can see this list.</DialogDescription>
        </DialogHeader>

        {isLoading ? (
          <div className="space-y-2" aria-busy="true">
            <Skeleton className="h-12 w-full rounded-md" />
            <Skeleton className="h-12 w-full rounded-md" />
          </div>
        ) : error ? (
          <div className="space-y-3">
            <p role="alert" className="text-sm text-fg-muted">
              Couldn&apos;t load the list. Check your connection and try again.
            </p>
            <Button variant="secondary" onClick={() => void mutate()}>
              Try again
            </Button>
          </div>
        ) : likers.length === 0 ? (
          <p className="text-sm text-fg-muted">No likes yet.</p>
        ) : (
          <ul className="max-h-80 space-y-0.5 overflow-y-auto">
            {likers.map((liker) => (
              <li key={liker.id}>
                <Link
                  href={`/@${liker.username}`}
                  className="flex min-h-12 items-center gap-3 rounded-md px-2 transition-ui hover:bg-surface-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <Avatar className="size-9 shrink-0">
                    <AvatarImage src={liker.avatarUrl || ""} alt="" />
                    <AvatarFallback className="bg-surface-muted text-sm font-semibold text-fg">
                      {initialOf(liker.displayName)}
                    </AvatarFallback>
                  </Avatar>
                  <span className="min-w-0">
                    <span className="block truncate text-sm font-semibold text-fg">{liker.displayName}</span>
                    <span className="block truncate text-xs text-fg-muted">@{liker.username}</span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </DialogContent>
    </Dialog>
  );
}

"use client";

import { Bookmark, Plus } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import useSWR from "swr";
import { StoryArchiveModal } from "./story-archive-modal";

interface HighlightItem {
  id: string;
  title: string;
  coverUrl: string | null;
  storiesCount?: number;
  stories?: any[];
}

const fetcher = async (url: string): Promise<HighlightItem[]> => {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Highlights request failed with status ${res.status}`);
  return res.json() as Promise<HighlightItem[]>;
};

interface ProfileHighlightsProps {
  userId: string;
  username: string;
  isOwnProfile: boolean;
}

export function ProfileHighlights({ userId, isOwnProfile }: ProfileHighlightsProps) {
  const router = useRouter();
  const [showArchiveModal, setShowArchiveModal] = useState(false);

  const { data: highlights, mutate: mutateHighlights } = useSWR<HighlightItem[]>(
    `/api/highlights?userId=${userId}`,
    fetcher
  );

  function handleOpenHighlight(h: HighlightItem) {
    if (h.stories && h.stories.length > 0) {
      router.push(`/story/${h.stories[0].id}`);
    } else {
      toast.info(`"${h.title}" has no stories yet.`);
    }
  }

  const hasHighlights = highlights && highlights.length > 0;

  if (!hasHighlights && !isOwnProfile) {
    return null;
  }

  const archiveModal = showArchiveModal && (
    <StoryArchiveModal
      isOpen={showArchiveModal}
      onClose={() => setShowArchiveModal(false)}
      onHighlightCreated={() => {
        mutateHighlights();
        setShowArchiveModal(false);
      }}
    />
  );

  // Nothing pinned yet: one short row instead of an empty strip.
  if (!hasHighlights) {
    return (
      <div className="board-sheet overflow-clip">
        <button
          type="button"
          onClick={() => setShowArchiveModal(true)}
          className="flex min-h-12 w-full cursor-pointer items-center gap-3 px-4 text-left text-sm font-semibold text-fg transition-ui outline-none hover:bg-surface-muted focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
        >
          <Plus aria-hidden="true" className="size-5 text-brand-text" />
          Pin a story to your profile
        </button>
        {archiveModal}
      </div>
    );
  }

  return (
    <div className="board-sheet">
      <ul className="no-scrollbar flex items-start gap-3 overflow-x-auto px-4 py-3" aria-label="Highlights">
        {isOwnProfile && (
          <li className="flex shrink-0 flex-col items-center gap-1">
            <button
              type="button"
              onClick={() => setShowArchiveModal(true)}
              className="flex size-16 cursor-pointer items-center justify-center rounded-full border border-dashed border-border-strong text-fg-muted transition-ui hover:border-brand hover:text-brand-text active:scale-95"
              aria-label="Make a new highlight"
            >
              <Plus aria-hidden="true" className="size-5" />
            </button>
            <span className="text-xs text-fg-muted">New</span>
          </li>
        )}

        {highlights.map((h) => (
          <li key={h.id} className="flex shrink-0 flex-col items-center gap-1">
            <button
              type="button"
              onClick={() => handleOpenHighlight(h)}
              className="size-16 cursor-pointer rounded-full border-2 border-brand p-0.5 transition-ui active:scale-95"
              aria-label={`Open highlight ${h.title}`}
            >
              <span className="flex size-full items-center justify-center overflow-hidden rounded-full bg-surface-muted">
                {h.coverUrl ? (
                  <img src={h.coverUrl} alt="" className="size-full object-cover" />
                ) : (
                  <Bookmark aria-hidden="true" className="size-5 text-fg-muted" />
                )}
              </span>
            </button>
            <span className="max-w-16 truncate text-center text-xs text-fg">{h.title}</span>
          </li>
        ))}
      </ul>

      {archiveModal}
    </div>
  );
}

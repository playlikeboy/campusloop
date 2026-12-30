"use client";

import { Plus } from "lucide-react";
import { useRouter } from "next/navigation";
import { StoryAvatarItem } from "./story-avatar-item";
import { areAllSeen, isStorySeen, useSeenStories } from "@/features/stories/lib/story-seen";
import { useProfile } from "@/features/session/hooks/use-profile";
import { formatTimeAgo } from "@/lib/utils";

interface Story {
  id: string;
  mediaUrl?: string | null;
  text: string | null;
  backgroundColor: string | null;
  createdAt: string;
  expiresAt: string;
}

interface UserWithStories {
  id: string;
  displayName: string;
  username: string;
  avatarUrl: string | null;
  stories: Story[];
  isFriend?: boolean;
}

interface StoryRingProps {
  users: UserWithStories[];
  mutateStories?: () => void;
}

export function StoryRing({ users }: StoryRingProps) {
  const { profile } = useProfile();
  const router = useRouter();
  useSeenStories();

  const myStoryGroup = users.find((u) => u.id === profile?.id);
  // Unseen trays first (stable sort keeps the server's closeness order within each half).
  const otherUsers = users
    .filter((u) => u.id !== profile?.id)
    .map((u, idx) => ({ u, idx, seen: areAllSeen(u.stories) }))
    .sort((a, b) => Number(a.seen) - Number(b.seen) || a.idx - b.idx)
    .map(({ u }) => u);

  // The viewer marks each story as seen when it shows it.
  function handleOpenStory(storyId: string) {
    router.push(`/story/${storyId}`);
  }

  function handleCreateStory() {
    router.push("/stories/new");
  }

  return (
    <div className="no-scrollbar flex w-full min-w-0 items-start gap-1 overflow-x-auto px-2.5 py-1.5 select-none sm:px-0">
      <div className="flex w-18 shrink-0 flex-col items-center gap-1.5">
        <button
          type="button"
          onClick={handleCreateStory}
          className="flex size-15 cursor-pointer items-center justify-center rounded-full border-2 border-dashed border-border-strong text-fg transition-ui hover:border-brand hover:text-brand-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-bg active:scale-95"
          aria-label="Add story"
        >
          <Plus className="size-6" strokeWidth={2.5} aria-hidden="true" />
        </button>
        <span className="max-w-full truncate text-xs font-medium text-fg-muted">Add story</span>
      </div>

      {myStoryGroup && myStoryGroup.stories.length > 0 && (
        <StoryAvatarItem
          displayName="You"
          avatarUrl={profile?.avatarUrl ?? null}
          subtitle={formatTimeAgo(myStoryGroup.stories[0].createdAt)}
          hasUnseen={!areAllSeen(myStoryGroup.stories)}
          onClick={() => handleOpenStory(myStoryGroup.stories[0].id)}
        />
      )}

      {otherUsers.map((userGroup) => {
        const firstStory = userGroup.stories[0];
        if (!firstStory) return null;

        const allSeen = areAllSeen(userGroup.stories);
        const timeAgo = formatTimeAgo(firstStory.createdAt);
        // Resume at the first story not yet watched.
        const startStory = userGroup.stories.find((s) => !isStorySeen(s.id)) ?? firstStory;

        return (
          <StoryAvatarItem
            key={userGroup.id}
            displayName={userGroup.displayName.split(" ")[0]}
            avatarUrl={userGroup.avatarUrl}
            subtitle={timeAgo}
            isFriend={userGroup.isFriend}
            hasUnseen={!allSeen}
            onClick={() => handleOpenStory(startStory.id)}
          />
        );
      })}
    </div>
  );
}

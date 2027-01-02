"use client";

import { UserPlus } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import useSWR from "swr";
import { useHydrated } from "@/ui/hooks/use-hydrated";
import { useSmartInterval } from "@/ui/hooks/use-smart-interval";
import { type CachedConversation, getCachedConversations, setCachedConversations } from "@/features/chat/lib/chat-cache";
import { haptics } from "@/lib/browser/haptics";
import { cn } from "@/lib/utils";
import { isGroupConversation } from "@/features/chat/lib/chat-format";
import { ChatInboxHeader, type InboxFilter } from "./chat-inbox-header";
import { ChatActiveNow, ChatInboxList, ChatPeopleResults } from "./chat-inbox-list";
import { ConversationActionModal } from "./conversation-action-modal";
import { CreateGroupModal } from "./create-group-modal";
import { CHAT_SHEET } from "./chat-skeletons";
import { MessengerPane } from "./messenger-pane";
import { usePeopleSearch } from "@/features/chat/hooks/use-people-search";

const fetcher = async <T,>(url: string): Promise<T> => {
  const res = await fetch(url);
  if (!res.ok) throw new Error("Failed to fetch");
  return res.json() as Promise<T>;
};

interface MessengerViewProps {
  currentUserId: string;
  initialTargetUserId?: string;
  initialConversationId?: string;
}

/** Change marker for the inbox: order, last messages and unread counts. */
function inboxSignature(list: CachedConversation[] | undefined): string {
  if (!list?.length) return "0";
  return list.map((c) => `${c.id}:${c.lastMessage?.id ?? ""}:${c.unreadCount ?? 0}`).join("|");
}

/** Two-pane messenger: inbox on the left, open chat on the right (one pane at a time on phones). */
export function MessengerView({
  currentUserId,
  initialTargetUserId,
  initialConversationId,
}: MessengerViewProps) {
  const [activeId, setActiveId] = useState<string | null>(initialConversationId || null);
  const [searchQuery, setSearchQuery] = useState("");
  const [filter, setFilter] = useState<InboxFilter>("ALL");
  const [actionConv, setActionConv] = useState<CachedConversation | null>(null);
  const [showCreateGroup, setShowCreateGroup] = useState(false);
  const [startingId, setStartingId] = useState<string | null>(null);

  const people = usePeopleSearch(searchQuery);

  // Keep state in sync when the route changes to another /chat/[id].
  useEffect(() => {
    if (initialConversationId) setActiveId(initialConversationId);
  }, [initialConversationId]);

  // Cached inbox renders right after hydration (the server HTML has no cache to match), then SWR
  // polls so new messages show up.
  const initialCache = useHydrated() ? getCachedConversations() : null;
  const {
    data: conversations,
    error,
    isLoading,
    mutate,
  } = useSWR<CachedConversation[]>("/api/chat", fetcher, {
    fallbackData: initialCache || undefined,
    revalidateOnFocus: true,
    onSuccess: (data) => {
      if (data) setCachedConversations(data);
    },
  });

  // Inbox poll: 4s while conversations are changing, backing off to 30s when
  // quiet, paused on hidden tabs.
  useSmartInterval(
    async () => {
      const before = inboxSignature(conversations);
      const fresh = await mutate();
      if (!fresh) return false;
      return inboxSignature(fresh) !== before;
    },
    { baseMs: 8000, maxMs: 30000 }
  );

  // On desktop, opening /chat selects the newest chat.
  useEffect(() => {
    if (initialConversationId || activeId || !conversations?.length || window.innerWidth < 768) return;
    const firstId = conversations[0].id;
    setActiveId(firstId);
    window.history.replaceState(null, "", `/chat/${firstId}`);
  }, [conversations, activeId, initialConversationId]);

  // Browser back / forward.
  useEffect(() => {
    const onPop = () => {
      const match = window.location.pathname.match(/(?:\/app)?\/chat\/([^/]+)/);
      setActiveId(match ? match[1] : null);
    };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);

  const selectConversation = useCallback((convId: string) => {
    setActiveId(convId);
    window.history.pushState(null, "", `/chat/${convId}`);
  }, []);

  const backToInbox = useCallback(() => {
    setActiveId(null);
    window.history.pushState(null, "", "/chat");
  }, []);

  // Off the list before leaving it, or desktop would reopen the deleted chat as the newest one.
  const forgetConversation = useCallback(
    (convId: string) => {
      void mutate((prev) => prev?.filter((c) => c.id !== convId), false);
      if (activeId === convId) backToInbox();
      void mutate();
    },
    [activeId, backToInbox, mutate]
  );

  const startConversation = useCallback(
    async (participantId: string) => {
      setStartingId(participantId);
      try {
        const res = await fetch("/api/chat", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ participantId }),
        });
        if (!res.ok) throw new Error("Failed to create conversation");
        const data = (await res.json()) as { id: string };
        setSearchQuery("");
        selectConversation(data.id);
        mutate();
      } catch {
        toast.error("Couldn't open this chat. Check your connection and try again.");
      } finally {
        setStartingId(null);
      }
    },
    [mutate, selectConversation]
  );

  // ?userId= opens (or starts) a chat with that person once.
  const handledTargetRef = useRef<string | null>(null);
  useEffect(() => {
    if (!initialTargetUserId || !conversations) return;
    if (handledTargetRef.current === initialTargetUserId) return;
    handledTargetRef.current = initialTargetUserId;
    const existing = conversations.find((c) => c.otherParticipant?.id === initialTargetUserId);
    if (existing) selectConversation(existing.id);
    else void startConversation(initialTargetUserId);
  }, [initialTargetUserId, conversations, startConversation, selectConversation]);

  // One row per direct participant; archived chats live in their own filter.
  const { visible, unreadCount, archivedCount } = useMemo(() => {
    const seen = new Set<string>();
    const deduped = (conversations || []).filter((c) => {
      if (isGroupConversation(c)) return true;
      const pid = c.otherParticipant?.id;
      if (!pid) return true;
      if (seen.has(pid)) return false;
      seen.add(pid);
      return true;
    });
    const active = deduped.filter((c) => !c.isArchived && c.otherParticipant);
    const byFilter: Record<InboxFilter, CachedConversation[]> = {
      ALL: active,
      UNREAD: active.filter((c) => (c.unreadCount || 0) > 0),
      GROUPS: active.filter(isGroupConversation),
      CAMPUS: active.filter((c) => Boolean(c.otherParticipant?.institutionId) && !isGroupConversation(c)),
      ARCHIVED: deduped.filter((c) => Boolean(c.isArchived) && c.otherParticipant),
    };
    return {
      visible: byFilter[filter],
      unreadCount: byFilter.UNREAD.length,
      archivedCount: byFilter.ARCHIVED.length,
    };
  }, [conversations, filter]);

  const openCreateGroup = useCallback(() => {
    haptics.medium();
    setShowCreateGroup(true);
  }, []);

  const activeConv = conversations?.find((c) => c.id === activeId);
  const searching = searchQuery.trim().length > 0;

  return (
    <div className="flex h-full w-full overflow-hidden md:gap-3 md:p-3">
      <aside
        aria-label="Chats"
        className={cn(
          "relative h-full w-full shrink-0 flex-col overflow-hidden md:w-80 lg:w-96",
          CHAT_SHEET,
          activeId ? "hidden md:flex" : "flex"
        )}
      >
        <ChatInboxHeader
          searchQuery={searchQuery}
          onSearchChange={setSearchQuery}
          filter={filter}
          onFilterChange={setFilter}
          unreadCount={unreadCount}
          archivedCount={archivedCount}
        >
          {!searching && filter === "ALL" && conversations && (
            <ChatActiveNow conversations={conversations} onSelect={selectConversation} />
          )}
        </ChatInboxHeader>

        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
          {searching ? (
            <ChatPeopleResults
              query={searchQuery}
              results={people.results}
              loading={people.loading}
              failed={people.failed}
              startingId={startingId}
              onPick={(id) => void startConversation(id)}
            />
          ) : (
            <ChatInboxList
              conversations={visible}
              loading={!conversations && isLoading}
              failed={Boolean(error)}
              filter={filter}
              activeId={activeId}
              currentUserId={currentUserId}
              onSelect={selectConversation}
              onOpenActions={setActionConv}
              onRetry={() => mutate()}
              onShowAll={() => setFilter("ALL")}
              onFindPeople={() => document.getElementById("chat-search-input")?.focus()}
              onNewGroup={openCreateGroup}
            />
          )}
        </div>

        <button
          type="button"
          onClick={openCreateGroup}
          className="fab-bubble absolute right-4 bottom-[calc(1rem+var(--nav-mobile-h,0px)+env(safe-area-inset-bottom))] z-20 flex h-13 cursor-pointer items-center gap-2 px-5 text-sm font-semibold outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 lg:bottom-5"
        >
          <UserPlus className="size-5" aria-hidden="true" />
          <span>New group</span>
        </button>
      </aside>

      <section
        aria-label="Conversation"
        className={cn(
          "h-full min-w-0 flex-1 flex-col overflow-hidden",
          CHAT_SHEET,
          activeId ? "flex" : "hidden md:flex"
        )}
      >
        <MessengerPane
          conversationId={activeId}
          otherParticipant={activeConv ? activeConv.otherParticipant : null}
          currentUserId={currentUserId}
          isMuted={Boolean(activeConv?.isMuted)}
          onBack={backToInbox}
          onDeleted={() => activeId && forgetConversation(activeId)}
        />
      </section>

      <ConversationActionModal
        isOpen={actionConv !== null}
        onClose={() => setActionConv(null)}
        conversation={actionConv}
        currentUserId={currentUserId}
        onActionComplete={() => mutate()}
        onDeleteConversation={forgetConversation}
      />

      <CreateGroupModal
        isOpen={showCreateGroup}
        onClose={() => setShowCreateGroup(false)}
        currentUserId={currentUserId}
        onGroupCreated={(newConvId: string, createdConv?: CachedConversation) => {
          if (createdConv) {
            mutate((prev) => [createdConv, ...(prev || []).filter((c) => c.id !== newConvId)], false);
          } else {
            mutate();
          }
          selectConversation(newConvId);
        }}
      />
    </div>
  );
}

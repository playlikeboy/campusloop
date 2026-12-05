"use client";

import { ArrowDown, MessageCircle, SearchX } from "lucide-react";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { toast } from "sonner";
import useSWR, { useSWRConfig } from "swr";
import { ActiveCallOverlay } from "@/components/calls/active-call-overlay";
import { IncomingCallModal } from "@/components/calls/incoming-call-modal";
import { VoiceRecorderModal } from "@/components/media/voice-recorder-modal";
import { EmptyState } from "@/components/ui/empty-state";
import { GifPickerModal } from "@/components/ui/gif-picker-modal";
import { Spinner } from "@/components/ui/spinner";
import { StickerPickerModal } from "@/components/ui/sticker-picker-modal";
import { triggerBrowserNotification } from "@/hooks/use-push-notifications";
import { useSmartInterval } from "@/hooks/use-smart-interval";
import { trackChatSend } from "@/lib/analytics/ga4";
import {
  type CachedMessage,
  getCachedMessages,
  setCachedMessages,
  updateCachedConversationLastMessage,
} from "@/lib/chat-cache";
import { confirmSent, mergeServerPage, prependOlder } from "@/lib/chat-merge";
import { haptics } from "@/lib/haptics";
import { sounds } from "@/lib/sounds";
import { ChatComposer } from "./chat-composer";
import {
  buildReplyBody,
  type ChatParticipant,
  DELETED_FOR_EVERYONE_BODY,
  DELETED_FOR_ME_BODY,
  previewText,
  splitQuote,
} from "./chat-format";
import { ChatDeleteMessageDialog, ChatMessageOptionsDialog } from "./chat-message-dialogs";
import { AiTypingIndicator, useAiTyping } from "./ai-typing-indicator";
import { ChatMessageList, ChatThreadEmpty } from "./chat-message-list";
import { ThreadBubblesSkeleton, ThreadSkeleton } from "./chat-skeletons";
import { ChatThreadHeader } from "./chat-thread-header";
import { ChatUserInfoDrawer } from "./chat-user-info-drawer";
import { useChatCalls } from "./use-chat-calls";
import { useChatMedia } from "./use-chat-media";

const PAGE = 35;

/** Within this distance of the bottom the thread counts as "at the latest message". */
const NEAR_BOTTOM_PX = 96;

const messagesUrl = (conversationId: string) => `/api/chat/${conversationId}/messages?limit=${PAGE}`;

let tempCounter = 0;

const fetcher = async <T,>(url: string): Promise<T> => {
  const res = await fetch(url);
  if (!res.ok) throw new Error("Failed to fetch");
  return res.json() as Promise<T>;
};

interface MessengerPaneProps {
  conversationId: string | null;
  otherParticipant: ChatParticipant | null;
  currentUserId: string;
  /** Whether this chat is muted, from the inbox row. */
  isMuted?: boolean;
  onBack?: () => void;
}

/** The open conversation: header, messages, composer, plus calls and message dialogs. */
export function MessengerPane({
  conversationId,
  otherParticipant,
  currentUserId,
  isMuted = false,
  onBack,
}: MessengerPaneProps) {
  const [replyingTo, setReplyingTo] = useState<CachedMessage | null>(null);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [optionsMsg, setOptionsMsg] = useState<CachedMessage | null>(null);
  const [deleteMsg, setDeleteMsg] = useState<CachedMessage | null>(null);
  const [showInfo, setShowInfo] = useState(false);
  const [showGif, setShowGif] = useState(false);
  const [showStickers, setShowStickers] = useState(false);
  const [showVoice, setShowVoice] = useState(false);
  const [showJump, setShowJump] = useState(false);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [hasOlder, setHasOlder] = useState(true);

  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const scrollRef = useRef<HTMLDivElement | null>(null);
  // The element that grows with the messages; watched so the thread stays at the bottom.
  const [contentEl, setContentEl] = useState<HTMLDivElement | null>(null);
  // True while the reader is at the latest message. New content only follows when this is set.
  const pinnedRef = useRef(true);
  const lastScrollTop = useRef(0);
  // Scroll position saved just before an older page is added above.
  const prependAnchor = useRef<{ height: number; top: number } | null>(null);
  // Sends go out one at a time so messages are saved in the order they were typed.
  const sendQueue = useRef<Promise<void>>(Promise.resolve());
  const lastSeenMsgId = useRef<string | null>(null);

  // Fetch the conversation header when the inbox didn't pass the participant (deep link).
  const { data: convData } = useSWR<{ otherParticipant: ChatParticipant }>(
    conversationId && !otherParticipant ? `/api/chat/${conversationId}` : null,
    fetcher,
    { dedupingInterval: 8000 }
  );
  const participant = otherParticipant || convData?.otherParticipant || null;
  const isGroupChat = Boolean(participant?.isGroup || participant?.isCommunity);

  const { cache, mutate: mutateKey } = useSWRConfig();

  // Every fetch returns only the newest page. It is merged into the list on screen, so older
  // pages, messages still being sent and unchanged rows all survive a poll.
  const {
    data: messages,
    error: messagesError,
    isLoading,
    mutate,
  } = useSWR<CachedMessage[]>(
    conversationId ? messagesUrl(conversationId) : null,
    async (url: string) => {
      const page = await fetcher<CachedMessage[]>(url);
      return mergeServerPage(cache.get(url)?.data as CachedMessage[] | undefined, page, PAGE);
    },
    {
      fallbackData: (conversationId && getCachedMessages(conversationId)) || undefined,
      // The poll below already refetches the moment the tab is visible again.
      revalidateOnFocus: false,
      onSuccess: (data) => {
        if (conversationId && data && getCachedMessages(conversationId) !== data) {
          setCachedMessages(conversationId, data);
        }
      },
    }
  );

  // Poll for new messages: 3s while the chat is active, backing off to 15s when
  // quiet, paused on hidden tabs. Sending a message resets it to 3s.
  const { reset: resetMessagePoll } = useSmartInterval(
    async () => {
      const before = messages;
      const fresh = await mutate();
      if (!fresh) return false;
      // The merge returns the same array when nothing changed.
      return fresh !== before;
    },
    { baseMs: 3000, maxMs: 15000, enabled: Boolean(conversationId) }
  );

  // Loopy and the other CampusLoop AIs answer a few seconds after you write.
  const aiTyping = useAiTyping({ participant, messages, currentUserId, isGroupChat });

  const calls = useChatCalls({
    currentUserId,
    conversationId,
    receiverId: participant && !isGroupChat ? participant.id : null,
  });

  // A newly opened chat starts at the latest message.
  useLayoutEffect(() => {
    pinnedRef.current = true;
    prependAnchor.current = null;
  }, [conversationId]);

  useEffect(() => {
    setHasOlder(true);
    setLoadingOlder(false);
    setShowJump(false);
    setReplyingTo(null);
    setSearchOpen(false);
    setSearchQuery("");
  }, [conversationId]);

  const sendMessage = useCallback(
    async (text: string) => {
      if (!text.trim() || !conversationId) return;
      // Keyed to this chat, so a reply that lands after the reader switched chats still updates the right one.
      const key = messagesUrl(conversationId);
      const body = buildReplyBody(replyingTo, text);
      tempCounter += 1;
      const tempId = `temp-${Date.now()}-${tempCounter}`;
      const optimistic: CachedMessage = {
        id: tempId,
        conversationId,
        senderId: currentUserId,
        body,
        readAt: null,
        reactions: [],
        createdAt: new Date(),
        updatedAt: new Date(),
        optimistic: true,
      } as CachedMessage;

      setReplyingTo(null);
      sounds.send();
      haptics.success();
      // Your own message always brings the thread back to the bottom.
      pinnedRef.current = true;
      void mutateKey<CachedMessage[]>(
        key,
        (prev) => [
          ...(prev ?? getCachedMessages(conversationId)?.filter((m) => !m.optimistic) ?? []),
          optimistic,
        ],
        { revalidate: false }
      );
      updateCachedConversationLastMessage(conversationId, {
        id: optimistic.id,
        body,
        senderId: currentUserId,
        createdAt: new Date().toISOString(),
      });

      const post = async () => {
        try {
          const res = await fetch(`/api/chat/${conversationId}/messages`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ body }),
          });
          if (!res.ok) throw new Error("send failed");
          const saved = (await res.json()) as CachedMessage;
          // Swap the optimistic copy for the saved one in place: same row, no flicker.
          await mutateKey<CachedMessage[]>(
            key,
            (prev) => {
              const next = confirmSent(prev, tempId, saved);
              setCachedMessages(conversationId, next);
              return next;
            },
            { revalidate: false }
          );
          trackChatSend({ scope: isGroupChat ? "group" : "dm" });
        } catch {
          toast.error("Message didn't send. Check your connection and try again.");
          await mutateKey<CachedMessage[]>(key, (prev) => prev?.filter((m) => m.id !== tempId), {
            revalidate: false,
          });
        }
      };
      const queued = sendQueue.current.then(post);
      sendQueue.current = queued;
      await queued;
      void mutateKey(key);
      resetMessagePoll();
    },
    [conversationId, currentUserId, replyingTo, mutateKey, resetMessagePoll, isGroupChat]
  );

  const media = useChatMedia(conversationId, sendMessage);

  const loadOlder = useCallback(async () => {
    if (!conversationId || loadingOlder || !hasOlder || !messages?.length) return;
    setLoadingOlder(true);
    try {
      const before = new Date(messages[0].createdAt).toISOString();
      const res = await fetch(
        `/api/chat/${conversationId}/messages?limit=${PAGE}&before=${encodeURIComponent(before)}`
      );
      if (!res.ok) return;
      const older = (await res.json()) as CachedMessage[];
      if (older.length < PAGE) setHasOlder(false);
      if (older.length === 0) return;
      // Remember where the reader is; the layout effect below restores it once the page is in.
      const container = scrollRef.current;
      prependAnchor.current = container ? { height: container.scrollHeight, top: container.scrollTop } : null;
      // Add to the live list, not the one captured before the request, so nothing that arrived meanwhile is lost.
      void mutate((prev) => prependOlder(prev ?? messages, older), false);
    } catch {
      // Scrolling up again retries.
    } finally {
      setLoadingOlder(false);
    }
  }, [conversationId, loadingOlder, hasOlder, messages, mutate]);

  // Scrolls the thread itself (never the page, which would shift the whole screen on phones).
  const scrollToBottom = useCallback((behavior: ScrollBehavior = "smooth") => {
    const el = scrollRef.current;
    if (!el) return;
    pinnedRef.current = true;
    el.scrollTo({ top: el.scrollHeight, behavior });
    setShowJump(false);
  }, []);

  const onScroll = useCallback(() => {
    const el = scrollRef.current;
    if (!el) return;
    const fromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    // Only scrolling up lets go of the bottom, so content growing below never does.
    if (fromBottom <= NEAR_BOTTOM_PX) pinnedRef.current = true;
    else if (el.scrollTop < lastScrollTop.current) pinnedRef.current = false;
    lastScrollTop.current = el.scrollTop;
    setShowJump(fromBottom > NEAR_BOTTOM_PX);
    if (el.scrollTop < 60 && (messages?.length || 0) >= PAGE) void loadOlder();
  }, [loadOlder, messages]);

  // Before paint: hold the reader's place when an older page lands, otherwise stay at the bottom
  // while pinned (first open, new messages, a search filter).
  useLayoutEffect(() => {
    const el = scrollRef.current;
    const anchor = prependAnchor.current;
    prependAnchor.current = null;
    if (!el) return;
    if (anchor) el.scrollTop = el.scrollHeight - anchor.height + anchor.top;
    else if (pinnedRef.current) el.scrollTop = el.scrollHeight;
  }, [messages, searchQuery]);

  // Stay at the bottom when the thread changes size without new messages: a photo finishing
  // loading, the keyboard opening, the composer growing.
  useLayoutEffect(() => {
    const el = scrollRef.current;
    if (!el || !contentEl || typeof ResizeObserver === "undefined") return;
    const pin = () => {
      if (pinnedRef.current) el.scrollTop = el.scrollHeight;
    };
    const observer = new ResizeObserver(pin);
    observer.observe(contentEl);
    observer.observe(el);
    pin();
    return () => observer.disconnect();
  }, [contentEl]);

  // Sound + browser notification when a new message arrives from the other side.
  useEffect(() => {
    if (!messages?.length) return;
    const last = messages[messages.length - 1];
    if (lastSeenMsgId.current && lastSeenMsgId.current !== last.id && last.senderId !== currentUserId) {
      sounds.pop();
      haptics.light();
      if (document.visibilityState === "hidden") {
        triggerBrowserNotification(participant?.displayName || "New message", {
          body: previewText(last.body),
          url: `/chat/${conversationId}`,
        });
      }
    }
    lastSeenMsgId.current = last.id;
  }, [messages, currentUserId, participant, conversationId]);

  const toggleReaction = useCallback(
    async (msgId: string, emoji: string) => {
      if (!conversationId) return;
      sounds.pop();
      haptics.medium();
      mutate(
        (prev) =>
          prev?.map((m) => {
            if (m.id !== msgId) return m;
            const current = m.reactions || [];
            const exists = current.some((r) => r.userId === currentUserId && r.emoji === emoji);
            const reactions = exists
              ? current.filter((r) => !(r.userId === currentUserId && r.emoji === emoji))
              : [...current.filter((r) => r.userId !== currentUserId), { emoji, userId: currentUserId }];
            return { ...m, reactions };
          }),
        false
      );
      try {
        const res = await fetch(`/api/chat/${conversationId}/messages/${msgId}/react`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ emoji }),
        });
        if (!res.ok) throw new Error("react failed");
      } catch {
        toast.error("Reaction didn't save. Try again.");
      } finally {
        mutate();
      }
    },
    [conversationId, currentUserId, mutate]
  );

  const deleteMessage = useCallback(
    async (msgId: string, scope: "everyone" | "me") => {
      if (!conversationId) return;
      sounds.pop();
      haptics.heavy();
      setDeleteMsg(null);
      mutate(
        (prev) =>
          prev?.map((m) =>
            m.id === msgId
              ? {
                  ...m,
                  body: scope === "everyone" ? DELETED_FOR_EVERYONE_BODY : DELETED_FOR_ME_BODY,
                  reactions: [],
                }
              : m
          ),
        false
      );
      try {
        const res = await fetch(`/api/chat/${conversationId}/messages/${msgId}?deleteFor=${scope}`, {
          method: "DELETE",
        });
        if (!res.ok) throw new Error("delete failed");
        toast.success(scope === "everyone" ? "Deleted for everyone" : "Deleted for you");
      } catch {
        toast.error("Couldn't delete that message. Try again.");
      } finally {
        mutate();
      }
    },
    [conversationId, mutate]
  );

  const copyMessage = useCallback((msg: CachedMessage) => {
    void navigator.clipboard?.writeText(splitQuote(msg.body).text).then(
      () => toast.success("Copied"),
      () => toast.error("Couldn't copy. Long-press the text to select it instead.")
    );
    setOptionsMsg(null);
  }, []);

  const startReply = useCallback((msg: CachedMessage) => {
    setReplyingTo(msg);
    textareaRef.current?.focus();
  }, []);

  const startCall = (type: "audio" | "video") => {
    if (!participant) return;
    void calls.startCall(type, {
      id: participant.id,
      displayName: participant.displayName || "Student",
      avatarUrl: participant.avatarUrl,
      username: participant.username || undefined,
    });
  };

  // Calls render in a portal so they still show while this pane is hidden (phone inbox view).
  const callUi =
    (calls.incomingCall || calls.activeCall) && typeof document !== "undefined"
      ? createPortal(
          <>
            {calls.incomingCall && !calls.activeCall && (
              <IncomingCallModal
                incomingCall={calls.incomingCall}
                onAccept={calls.acceptIncoming}
                onDecline={() => void calls.declineIncoming()}
              />
            )}
            {calls.activeCall && (
              <ActiveCallOverlay
                callId={calls.activeCall.callId}
                isCaller={calls.activeCall.isCaller}
                type={calls.activeCall.type}
                partner={calls.activeCall.partner}
                remotePeerId={calls.activeCall.remotePeerId}
                onCallEnded={calls.endActiveCall}
              />
            )}
          </>,
          document.body
        )
      : null;

  if (!conversationId) {
    return (
      <>
        <EmptyState
          className="h-full"
          icon={MessageCircle}
          title="Pick a chat"
          description="Choose someone on the left, or search to start a new chat."
        />
        {callUi}
      </>
    );
  }

  if (!participant) {
    return (
      <>
        <ThreadSkeleton />
        {callUi}
      </>
    );
  }

  const query = searchQuery.trim().toLowerCase();
  const shown = query ? messages?.filter((m) => m.body.toLowerCase().includes(query)) : messages;
  const replyName =
    replyingTo?.senderId === currentUserId
      ? "yourself"
      : replyingTo?.sender?.displayName || participant.displayName;

  let content: React.ReactNode;
  if (!messages && (isLoading || !messagesError)) {
    content = <ThreadBubblesSkeleton />;
  } else if (!messages && messagesError) {
    content = (
      <EmptyState
        icon={MessageCircle}
        title="Messages didn't load"
        description="Check your connection. We'll keep trying."
      />
    );
  } else if (query && shown?.length === 0) {
    content = (
      <EmptyState
        size="compact"
        icon={SearchX}
        title="No messages match"
        description="Try a different word."
      />
    );
  } else if (!shown?.length) {
    content = <ChatThreadEmpty name={participant.displayName} onSend={(t) => void sendMessage(t)} />;
  } else {
    content = (
      <ChatMessageList
        messages={shown}
        currentUserId={currentUserId}
        isGroupChat={isGroupChat}
        onReact={toggleReaction}
        onReply={startReply}
        onOptions={setOptionsMsg}
      />
    );
  }

  return (
    <div className="chat-surface relative flex h-full w-full flex-col overflow-hidden">
      <ChatThreadHeader
        participant={participant}
        onBack={onBack}
        onOpenInfo={() => setShowInfo(true)}
        onStartCall={startCall}
        searchOpen={searchOpen}
        onToggleSearch={setSearchOpen}
        searchQuery={searchQuery}
        onSearchChange={setSearchQuery}
      />

      <div className="relative flex min-h-0 flex-1 flex-col">
        <div
          ref={scrollRef}
          onScroll={onScroll}
          onDragOver={(e) => e.preventDefault()}
          onDrop={media.handleDrop}
          className="min-h-0 flex-1 overflow-x-hidden overflow-y-auto overscroll-contain px-3 py-3 sm:px-6"
        >
          <div ref={setContentEl} className="mx-auto flex min-h-full w-full max-w-4xl flex-col justify-end">
            {content}
            {aiTyping && <AiTypingIndicator name={participant.displayName} />}
          </div>
        </div>

        {/* Floats over the thread so it never pushes the messages down. */}
        {loadingOlder && (
          <div
            role="status"
            className="pointer-events-none absolute inset-x-0 top-2 z-10 mx-auto flex w-fit items-center gap-2 rounded-full border border-border bg-surface-raised px-3 py-1.5 text-xs text-fg-muted shadow-xs"
          >
            <Spinner size="xs" /> Loading older messages
          </div>
        )}

        {showJump && (
          <button
            type="button"
            onClick={() => scrollToBottom()}
            aria-label="Jump to latest messages"
            className="absolute right-4 bottom-3 z-10 flex size-11 cursor-pointer items-center justify-center rounded-full border border-border bg-surface-raised text-fg shadow-lg transition-ui outline-none hover:bg-surface-muted focus-visible:ring-2 focus-visible:ring-ring"
          >
            <ArrowDown className="size-5" />
          </button>
        )}
      </div>

      <ChatComposer
        key={conversationId}
        textareaRef={textareaRef}
        onSend={(t) => void sendMessage(t)}
        onPaste={media.handlePaste}
        uploading={media.uploading}
        replyingTo={replyingTo}
        replyName={replyName}
        onCancelReply={() => setReplyingTo(null)}
        onImage={(f) => void media.sendImage(f)}
        onVideo={(f) => void media.sendVideo(f)}
        onDocument={(f) => void media.sendDocument(f)}
        onGif={() => setShowGif(true)}
        onSticker={() => setShowStickers(true)}
        onVoice={() => {
          setShowVoice(true);
        }}
      />

      <ChatMessageOptionsDialog
        msg={optionsMsg}
        onClose={() => setOptionsMsg(null)}
        onReact={toggleReaction}
        onReply={startReply}
        onCopy={copyMessage}
        onDelete={(m) => {
          setOptionsMsg(null);
          setDeleteMsg(m);
        }}
      />
      <ChatDeleteMessageDialog
        msg={deleteMsg}
        currentUserId={currentUserId}
        onClose={() => setDeleteMsg(null)}
        onConfirm={(id, scope) => void deleteMessage(id, scope)}
      />

      <GifPickerModal
        isOpen={showGif}
        onClose={() => setShowGif(false)}
        onSelectGif={(url) => void sendMessage(url)}
      />
      <StickerPickerModal
        isOpen={showStickers}
        onClose={() => setShowStickers(false)}
        onSelectSticker={(sticker) => void sendMessage(sticker.url)}
      />
      <VoiceRecorderModal
        isOpen={showVoice}
        onClose={() => setShowVoice(false)}
        onAudioRecorded={(url, duration) => void media.sendVoiceNote(url, duration)}
      />

      <ChatUserInfoDrawer
        isOpen={showInfo}
        onClose={() => setShowInfo(false)}
        otherParticipant={participant}
        conversationId={conversationId}
        messages={messages || []}
        currentUserId={currentUserId}
        isMuted={isMuted}
        onSearchClick={() => setSearchOpen(true)}
        onClearChat={() => mutate(undefined, true)}
        onDeleteChat={onBack}
        onStartCall={startCall}
      />

      {callUi}
    </div>
  );
}

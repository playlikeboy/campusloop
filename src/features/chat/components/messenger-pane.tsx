"use client";

import { ArrowDown, MessageCircle, SearchX } from "lucide-react";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { toast } from "sonner";
import useSWR, { useSWRConfig } from "swr";
import { ActiveCallOverlay } from "@/features/calls/components/active-call-overlay";
import { IncomingCallModal } from "@/features/calls/components/incoming-call-modal";
import { VoiceRecorderModal } from "@/features/media/components/voice-recorder-modal";
import { EmptyState } from "@/ui/empty-state";
import { GifPickerModal } from "@/features/media/components/gif-picker-modal";
import { Spinner } from "@/ui/spinner";
import { StickerPickerModal } from "@/features/media/components/sticker-picker-modal";
import { triggerBrowserNotification } from "@/features/notifications/hooks/use-push-notifications";
import { useSmartInterval } from "@/ui/hooks/use-smart-interval";
import { trackChatSend } from "@/lib/browser/ga4";
import {
  type CachedMessage,
  getCachedMessages,
  setCachedMessages,
  updateCachedConversationLastMessage,
} from "@/features/chat/lib/chat-cache";
import { confirmSent, mergeServerPage, prependOlder } from "@/features/chat/lib/chat-merge";
import { withDeleted, withReaction } from "@/features/chat/lib/chat-merge";
import { postMessage } from "@/features/chat/lib/chat-send";
import { fetcher } from "@/lib/browser/api";
import { haptics } from "@/lib/browser/haptics";
import { sounds } from "@/lib/browser/sounds";
import { restoreDraft } from "@/features/chat/lib/chat-drafts";
import { ChatComposer } from "./chat-composer";
import {
  buildReplyBody,
  type ChatParticipant,
  messageKind,
  previewText,
  splitQuote,
} from "@/features/chat/lib/chat-format";
import { ChatDeleteMessageDialog, ChatMessageOptionsDialog } from "./chat-message-dialogs";
import { AiTypingIndicator, useAiTyping } from "./ai-typing-indicator";
import { ChatMessageList, ChatThreadEmpty } from "./chat-message-list";
import { ThreadBubblesSkeleton, ThreadSkeleton, ThreadUnavailable } from "./chat-skeletons";
import { ChatThreadHeader } from "./chat-thread-header";
import { ChatUserInfoDrawer } from "./chat-user-info-drawer";
import { useChatCalls } from "@/features/chat/hooks/use-chat-calls";
import { useChatMedia } from "@/features/chat/hooks/use-chat-media";

const PAGE = 35;

/** Within this distance of the bottom the thread counts as "at the latest message". */
const NEAR_BOTTOM_PX = 96;

const messagesUrl = (conversationId: string) => `/api/chat/${conversationId}/messages?limit=${PAGE}`;

let tempCounter = 0;

interface MessengerPaneProps {
  conversationId: string | null;
  otherParticipant: ChatParticipant | null;
  currentUserId: string;
  /** Whether this chat is muted, from the inbox row. */
  isMuted?: boolean;
  onBack?: () => void;
  /** The open chat was deleted or left. */
  onDeleted?: () => void;
}

/** The open conversation: header, messages, composer, plus calls and message dialogs. */
export function MessengerPane({
  conversationId,
  otherParticipant,
  currentUserId,
  isMuted = false,
  onBack,
  onDeleted = onBack,
}: MessengerPaneProps) {
  const [replyingTo, setReplyingTo] = useState<CachedMessage | null>(null);
  const failedReplies = useRef(new Map<string, CachedMessage>());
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
  // The chat on screen now, for work that finishes after the reader switched chats.
  const openIdRef = useRef(conversationId);

  // Fetch the conversation header when the inbox didn't pass the participant (deep link).
  const { data: convData, error: convError } = useSWR<{ otherParticipant: ChatParticipant }>(
    conversationId && !otherParticipant ? `/api/chat/${conversationId}` : null,
    fetcher,
    // Off here and below: the app-wide default would show the last chat's person and messages.
    { dedupingInterval: 8000, keepPreviousData: false }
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
      keepPreviousData: false,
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
      const fresh = await mutate();
      // The merge returns the same array when nothing changed.
      return Boolean(fresh) && fresh !== messages;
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
    openIdRef.current = conversationId;
    lastSeenMsgId.current = null;
  }, [conversationId]);

  useEffect(() => {
    setHasOlder(true);
    setLoadingOlder(false);
    setShowJump(false);
    // A reply that failed while another chat was open gets its quote back, like its text.
    setReplyingTo((conversationId && failedReplies.current.get(conversationId)) || null);
    if (conversationId) failedReplies.current.delete(conversationId);
    setSearchOpen(false);
    setSearchQuery("");
  }, [conversationId]);

  const sendMessage = useCallback(
    async function send(text: string): Promise<void> {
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
          const saved = await postMessage(conversationId, body);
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
          // The inbox row shows this message now, not at its next poll.
          void mutateKey("/api/chat");
        } catch (err) {
          const reason = (err as Error).message;
          if (messageKind(text) === "text") {
            // Nothing typed is lost: it goes back in this chat's message box.
            restoreDraft(`${currentUserId}:${conversationId}`, text);
            if (replyingTo && openIdRef.current === conversationId) setReplyingTo(replyingTo);
            else if (replyingTo) failedReplies.current.set(conversationId, replyingTo);
            toast.error(reason);
          } else {
            toast.error(reason, { action: { label: "Try again", onClick: () => void send(text) } });
          }
          await mutateKey<CachedMessage[]>(key, (prev) => prev?.filter((m) => m.id !== tempId), false);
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
      if (openIdRef.current !== conversationId) return;
      if (older.length < PAGE) setHasOlder(false);
      if (older.length === 0) return;
      // The layout effect below puts the reader back here once the page is in.
      const container = scrollRef.current;
      prependAnchor.current = container ? { height: container.scrollHeight, top: container.scrollTop } : null;
      // Add to the live list, not the one captured before the request, so nothing that arrived meanwhile is lost.
      void mutateKey<CachedMessage[]>(
        messagesUrl(conversationId),
        (prev) => prependOlder(prev ?? messages, older),
        false
      );
    } catch {
      // Scrolling up again retries.
    } finally {
      if (openIdRef.current === conversationId) setLoadingOlder(false);
    }
  }, [conversationId, loadingOlder, hasOlder, messages, mutateKey]);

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
      const key = messagesUrl(conversationId);
      void mutateKey<CachedMessage[]>(key, (prev) => withReaction(prev, msgId, emoji, currentUserId), false);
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
        void mutateKey(key);
      }
    },
    [conversationId, currentUserId, mutateKey]
  );

  const deleteMessage = useCallback(
    async (msgId: string) => {
      if (!conversationId) return;
      sounds.pop();
      haptics.heavy();
      setDeleteMsg(null);
      const key = messagesUrl(conversationId);
      void mutateKey<CachedMessage[]>(key, (prev) => withDeleted(prev, msgId), false);
      try {
        const res = await fetch(`/api/chat/${conversationId}/messages/${msgId}?deleteFor=everyone`, {
          method: "DELETE",
        });
        if (!res.ok) throw new Error("delete failed");
        toast.success("Deleted for everyone");
      } catch {
        toast.error("Couldn't delete that message. Try again.");
      } finally {
        void mutateKey(key);
      }
    },
    [conversationId, mutateKey]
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
    calls.startCall(type, {
      id: participant.id,
      displayName: participant.displayName || "Student",
      avatarUrl: participant.avatarUrl,
      username: participant.username || undefined,
    });
  };

  // Calls render in a portal so they still show while this pane is hidden (phone inbox view).
  const callUi =
    (calls.incomingCall || calls.session) && typeof document !== "undefined"
      ? createPortal(
          <>
            {calls.incomingCall && !calls.session && (
              <IncomingCallModal
                incomingCall={calls.incomingCall}
                onAccept={calls.acceptIncoming}
                onDecline={() => void calls.declineIncoming()}
              />
            )}
            {calls.session && <ActiveCallOverlay session={calls.session} />}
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
        {convError ? (
          <ThreadUnavailable
            missing={convError.status === 404}
            onBack={onBack}
            onRetry={() => void mutateKey(`/api/chat/${conversationId}`)}
          />
        ) : (
          <ThreadSkeleton />
        )}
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
        draftKey={`${currentUserId}:${conversationId}`}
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
        onVoice={() => setShowVoice(true)}
      />

      <ChatMessageOptionsDialog
        msg={optionsMsg}
        currentUserId={currentUserId}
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
        onClose={() => setDeleteMsg(null)}
        onConfirm={(id) => void deleteMessage(id)}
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
        onDeleteChat={onDeleted}
        onStartCall={startCall}
      />

      {callUi}
    </div>
  );
}

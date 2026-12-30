"use client";

import { useEffect, useState } from "react";
import { AiBadge } from "@/features/ai-buddy/components/ai-badge";
import { isAiProfile } from "@/lib/ai-buddy/config";

/** How long after your message the indicator may show. Loopy replies within 2-8 s plus model time. */
const WINDOW_MS = 30_000;

type Msg = { senderId: string; createdAt: string | Date };

/**
 * True while a CampusLoop AI is preparing a reply: the chat is a DM with an AI,
 * your message is the latest, and it was sent in the last 30 s. The reply is
 * really being generated in that window, so this is an honest "typing".
 */
export function useAiTyping({
  participant,
  messages,
  currentUserId,
  isGroupChat,
}: {
  participant: { isAi?: boolean | null; username?: string | null } | null;
  messages: Msg[] | undefined;
  currentUserId: string;
  isGroupChat: boolean;
}): boolean {
  const [now, setNow] = useState(() => Date.now());
  const last = messages?.at(-1);
  const isAi = !isGroupChat && isAiProfile(participant);
  const sentAt = last ? new Date(last.createdAt).getTime() : 0;
  const waiting = isAi && last?.senderId === currentUserId && now - sentAt < WINDOW_MS;

  useEffect(() => {
    if (!isAi || last?.senderId !== currentUserId) return;
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [isAi, last?.senderId, currentUserId]);

  return waiting;
}

export function AiTypingIndicator({ name }: { name: string }) {
  return (
    <div role="status" aria-live="polite" className="mt-2 flex items-center gap-2 px-1 text-xs text-fg-muted">
      <span className="inline-flex items-center gap-1 rounded-lg bg-surface px-3 py-2 shadow-(--sheet-shadow)">
        <span className="size-1.5 animate-bounce rounded-full bg-fg-subtle [animation-delay:-0.3s]" />
        <span className="size-1.5 animate-bounce rounded-full bg-fg-subtle [animation-delay:-0.15s]" />
        <span className="size-1.5 animate-bounce rounded-full bg-fg-subtle" />
      </span>
      <span>
        {name} is typing <AiBadge user={{ isAi: true }} size="xs" className="ml-1 align-middle" />
      </span>
    </div>
  );
}

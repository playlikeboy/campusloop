import type { CachedMessage } from "./chat-cache";
import { DELETED_FOR_EVERYONE_BODY } from "./chat-format";

/** React key for a message row: stays the same when an optimistic copy becomes the saved message. */
export function messageKey(msg: CachedMessage): string {
  return msg.clientKey ?? msg.id;
}

function time(value: string | Date | null | undefined): number {
  return value ? new Date(value).getTime() : 0;
}

/** True when nothing a row renders has changed, so the old object (and its memoized row) can be reused. */
function sameMessage(a: CachedMessage, b: CachedMessage): boolean {
  return (
    a.body === b.body &&
    time(a.readAt) === time(b.readAt) &&
    time(a.updatedAt) === time(b.updatedAt) &&
    JSON.stringify(a.reactions ?? []) === JSON.stringify(b.reactions ?? []) &&
    a.sender?.displayName === b.sender?.displayName &&
    a.sender?.username === b.sender?.username &&
    a.sender?.avatarUrl === b.sender?.avatarUrl
  );
}

/**
 * Merges a poll result (the newest `pageSize` messages, oldest first) into the list on screen.
 *
 * - Older pages the reader loaded stay, as long as the server page overlaps what is on screen.
 *   No overlap means messages were missed in between, so the server page replaces the list.
 * - A page shorter than `pageSize` is the whole thread, so anything else on screen is dropped.
 * - Messages still being sent stay at the end until their saved copy arrives, and the saved copy
 *   keeps the same React key.
 * - Unchanged messages keep their object identity. When nothing changed at all, `current` itself
 *   is returned, so nothing re-renders.
 */
export function mergeServerPage(
  current: CachedMessage[] | undefined,
  server: CachedMessage[],
  pageSize: number
): CachedMessage[] {
  if (!current?.length) return server;

  const known = new Map(current.map((m) => [m.id, m]));
  const pending = current.filter((m) => m.optimistic);
  const serverIds = new Set(server.map((m) => m.id));
  const overlaps = server.some((m) => known.has(m.id));
  const oldestOnPage = server.length ? time(server[0].createdAt) : 0;
  const newestKnown = current.reduce((max, m) => (m.optimistic ? max : Math.max(max, time(m.createdAt))), 0);

  const older =
    overlaps && server.length >= pageSize
      ? current.filter((m) => !m.optimistic && !serverIds.has(m.id) && time(m.createdAt) <= oldestOnPage)
      : [];

  const page = server.map((m) => {
    const existing = known.get(m.id);
    if (existing) {
      if (sameMessage(existing, m)) return existing;
      return existing.clientKey ? { ...m, clientKey: existing.clientKey } : m;
    }
    // A new message with the same sender and text as one still being sent is its saved copy.
    if (time(m.createdAt) <= newestKnown) return m;
    const twin = pending.findIndex((p) => p.senderId === m.senderId && p.body === m.body);
    if (twin === -1) return m;
    const [sent] = pending.splice(twin, 1);
    return { ...m, clientKey: messageKey(sent) };
  });

  const next = [...older, ...page, ...pending];
  const unchanged = next.length === current.length && next.every((m, i) => m === current[i]);
  return unchanged ? current : next;
}

/** Swaps the optimistic copy `tempId` for the message the server saved, keeping its place and React key. */
export function confirmSent(
  current: CachedMessage[] | undefined,
  tempId: string,
  saved: CachedMessage
): CachedMessage[] {
  const list = current ?? [];
  const temp = list.find((m) => m.id === tempId);
  // A poll already delivered the saved copy.
  if (list.some((m) => m.id === saved.id)) return temp ? list.filter((m) => m.id !== tempId) : list;
  if (!temp) return [...list, saved];
  return list.map((m) => (m.id === tempId ? { ...saved, clientKey: messageKey(temp) } : m));
}

/** Adds an older page above the list, skipping messages already on screen. */
export function prependOlder(current: CachedMessage[] | undefined, older: CachedMessage[]): CachedMessage[] {
  const list = current ?? [];
  const ids = new Set(list.map((m) => m.id));
  return [...older.filter((m) => !ids.has(m.id)), ...list];
}

/** Adds your reaction to a message, or takes it off when you pick the same one again. One per person. */
export function withReaction(list: CachedMessage[] | undefined, msgId: string, emoji: string, userId: string) {
  return list?.map((m) => {
    if (m.id !== msgId) return m;
    const others = (m.reactions || []).filter((r) => r.userId !== userId);
    const had = m.reactions?.some((r) => r.userId === userId && r.emoji === emoji);
    return { ...m, reactions: had ? others : [...others, { emoji, userId }] };
  });
}

/** Shows a message as deleted right away, the same way the server stores it. */
export function withDeleted(list: CachedMessage[] | undefined, msgId: string) {
  return list?.map((m) => (m.id === msgId ? { ...m, body: DELETED_FOR_EVERYONE_BODY, reactions: [] } : m));
}

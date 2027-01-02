import type { CachedMessage } from "./chat-cache";

const SEND_FAILED = "Message didn't send. Check your connection and try again.";

/** Saves a message. Throws an error whose text can be shown to the sender as it is. */
export async function postMessage(conversationId: string, body: string): Promise<CachedMessage> {
  const res = await fetch(`/api/chat/${conversationId}/messages`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ body }),
  }).catch(() => null);
  if (res?.ok) return (await res.json()) as CachedMessage;
  // A refusal says why ("You can't message this person"); anything else is worth a retry.
  const refusal =
    res && res.status >= 400 && res.status < 500
      ? ((await res.json().catch(() => null)) as { error?: string } | null)
      : null;
  throw new Error(refusal?.error || SEND_FAILED);
}

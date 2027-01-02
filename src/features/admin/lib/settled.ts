/**
 * Waits for a server action that answers `{ ok }`. A dropped connection or a server crash
 * comes back as a normal failed result, so loading states end and the admin sees a message.
 */
export function settled<T>(
  action: Promise<T>,
  error = "Couldn't reach the server. Check your connection and try again."
): Promise<T | { ok: false; error: string }> {
  return action.catch((cause: unknown) => {
    console.error("[admin] action failed:", cause);
    return { ok: false as const, error };
  });
}

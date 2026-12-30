/** A reveal needs a reason someone can read later in the audit log. */
export const REVEAL_REASON_MIN = 10;
export const REVEAL_REASON_MAX = 500;

/** The trimmed reason, or null when it is missing or too short. Used by the dialog and the server action. */
export function cleanRevealReason(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const reason = raw.replace(/\s+/g, " ").trim().slice(0, REVEAL_REASON_MAX);
  return reason.length >= REVEAL_REASON_MIN ? reason : null;
}

/** Most members a student-created group chat may start with (creator included). */
export const MAX_GROUP_PARTICIPANTS = 50;
export const MAX_GROUP_TITLE_CHARS = 80;
/** Same cap as a normal chat message (POST /api/chat/[id]/messages). */
export const MAX_MESSAGE_CHARS = 4000;

/** Stable key for a DIRECT chat between two profiles, independent of who started it. */
export function directKeyFor(a: string, b: string): string {
  return a < b ? `${a}:${b}` : `${b}:${a}`;
}

/** Returns an error message for an invalid group-create request, or null when it is fine. */
export function groupCreateError(input: {
  allParticipantIds: string[];
  title: string;
  content?: string | null;
}): string | null {
  if (input.allParticipantIds.length < 2) return "A group must have at least 2 members";
  if (input.allParticipantIds.length > MAX_GROUP_PARTICIPANTS) {
    return `A group can have at most ${MAX_GROUP_PARTICIPANTS} members`;
  }
  if (input.title.length > MAX_GROUP_TITLE_CHARS) {
    return `Group name cannot exceed ${MAX_GROUP_TITLE_CHARS} characters`;
  }
  return openingMessageError(input.content);
}

/** Error for an opening message over the normal message cap, else null. */
export function openingMessageError(content?: string | null): string | null {
  if (typeof content === "string" && content.trim().length > MAX_MESSAGE_CHARS) {
    return `Message cannot exceed ${MAX_MESSAGE_CHARS} characters`;
  }
  return null;
}

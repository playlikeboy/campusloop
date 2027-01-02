import type { VersusPair } from "@/lib/polls/college-versus";

/** The composer's unposted draft, kept on this device for a week. */

export type PostType = "NORMAL" | "MEME" | "CONFESSION" | "POLL" | "QUESTION";

const DRAFT_KEY = "campusloop_composer_draft_v1";
const DRAFT_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;

export interface SavedDraft {
  text: string;
  type: PostType;
  /** Posting anonymously was on. Kept so a restored draft never shows the name by mistake. */
  anonymous?: boolean;
  pollOptions?: string[];
  /** The two colleges of a "College vs college" poll. */
  versus?: VersusPair;
  /** Only uploaded (https) images: local previews die with the tab. */
  images?: string[];
  savedAt: number;
}

export function readDraft(): SavedDraft | null {
  try {
    const raw = localStorage.getItem(DRAFT_KEY);
    if (!raw) return null;
    const draft = JSON.parse(raw) as SavedDraft;
    if (!draft || typeof draft.text !== "string" || Date.now() - draft.savedAt > DRAFT_MAX_AGE_MS) {
      localStorage.removeItem(DRAFT_KEY);
      return null;
    }
    return draft;
  } catch {
    return null;
  }
}

/** Returns false when the device would not store it (full or blocked storage). */
export function writeDraft(draft: SavedDraft): boolean {
  try {
    localStorage.setItem(DRAFT_KEY, JSON.stringify(draft));
    return true;
  } catch {
    return false;
  }
}

export function clearDraft() {
  try {
    localStorage.removeItem(DRAFT_KEY);
  } catch {
    // Blocked storage: there is no draft to clear.
  }
}

/**
 * Plain text as an editor document. The editor reads a plain string as HTML, which
 * joins the lines into one and drops anything that looks like a tag ("a < b").
 * The reverse of the editor's own getText(): a blank line between paragraphs.
 */
export function textToDoc(text: string) {
  return {
    type: "doc",
    content: text
      .replace(/\r\n?/g, "\n")
      .split("\n\n")
      .map((paragraph) => ({
        type: "paragraph",
        content: paragraph.split("\n").flatMap((line, index) => [
          ...(index > 0 ? [{ type: "hardBreak" }] : []),
          ...(line ? [{ type: "text", text: line }] : []),
        ]),
      })),
  };
}

/** Draft copies kept in this browser, so a failed save or a closed tab loses nothing. */

const NEW_DRAFT_KEY = "campusloop_article_draft";

export interface ArticleDraft {
  articleId?: string | null;
  slug?: string | null;
  title: string;
  subtitle: string;
  content: string;
  coverImageUrl: string;
  category: string;
  tags: string[];
  /** When the server version these edits started from was last saved. */
  basedOn?: string | null;
}

/** True when the article was saved elsewhere since, so this copy would undo newer work. */
export function isOutdated(copy: Partial<ArticleDraft>, updatedAt: string | null | undefined): boolean {
  return (copy.basedOn ?? null) !== (updatedAt ?? null);
}

/** A new article and every article being edited each keep their own copy. */
export function draftKey(editingId: string | null): string {
  return editingId ? `${NEW_DRAFT_KEY}:${editingId}` : NEW_DRAFT_KEY;
}

/**
 * Autosave writes the article as a draft. Doing that to a live article would take it off the site,
 * so edits to anything but a draft stay in this browser until the writer publishes.
 */
export function autosavesToServer(status: string | null | undefined): boolean {
  return !status || status === "DRAFT";
}

export function readLocalDraft(editingId: string | null): Partial<ArticleDraft> | null {
  try {
    const raw = localStorage.getItem(draftKey(editingId));
    return raw ? (JSON.parse(raw) as Partial<ArticleDraft>) : null;
  } catch {
    return null;
  }
}

/** Returns false in private mode or when storage is full. */
export function writeLocalDraft(editingId: string | null, draft: ArticleDraft): boolean {
  try {
    localStorage.setItem(draftKey(editingId), JSON.stringify(draft));
    return true;
  } catch {
    return false;
  }
}

/** Drops this article's copy, and the "new article" copy when it is the same article. */
export function clearLocalDraft(editingId: string | null) {
  try {
    localStorage.removeItem(draftKey(editingId));
    if (editingId && readLocalDraft(null)?.articleId === editingId) localStorage.removeItem(NEW_DRAFT_KEY);
  } catch {
    // Nothing to clear when storage is blocked.
  }
}

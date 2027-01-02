"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { SaveStatus } from "@/features/articles/components/editor/editor-parts";
import {
  type ArticleDraft,
  autosavesToServer,
  clearLocalDraft,
  writeLocalDraft,
} from "@/features/articles/lib/article-draft";

const AUTOSAVE_DELAY_MS = 2500;

interface SavedArticle {
  id: string;
  slug: string;
}

interface AutosaveOptions {
  draft: ArticleDraft;
  /** Id of the article opened for editing; null while writing a new one. */
  editingId: string | null;
  initialSlug: string | null;
  status?: string | null;
  /** When the opened article was last saved on the server. */
  updatedAt?: string | null;
}

/** Debounced draft saves, one at a time, with a copy in this browser when the server can't take it. */
export function useArticleAutosave({ draft, editingId, initialSlug, status, updatedAt }: AutosaveOptions) {
  const [saveStatus, setSaveStatus] = useState<SaveStatus>("saved");
  const [editCount, setEditCount] = useState(0);
  const draftRef = useRef(draft);
  const savedRef = useRef<{ articleId: string | null; slug: string | null }>({
    articleId: editingId,
    slug: initialSlug,
  });
  const versionRef = useRef(0);
  const isDirtyRef = useRef(false);
  const isPausedRef = useRef(false);
  const queueRef = useRef<Promise<void>>(Promise.resolve());

  useEffect(() => {
    draftRef.current = draft;
  }, [draft]);

  const markDirty = useCallback(() => {
    versionRef.current += 1;
    isDirtyRef.current = true;
    setSaveStatus("unsaved");
    setEditCount((count) => count + 1);
  }, []);

  const keepLocalCopy = useCallback(() => {
    const isKept = writeLocalDraft(editingId, { ...draftRef.current, ...savedRef.current, basedOn: updatedAt });
    setSaveStatus(isKept ? "error" : "unsaved");
  }, [editingId, updatedAt]);

  const save = useCallback(async () => {
    const current = draftRef.current;
    const version = versionRef.current;
    if (isPausedRef.current || !isDirtyRef.current) return;
    if (!current.title.trim() && !current.content.trim()) return;
    if (!autosavesToServer(status)) {
      keepLocalCopy();
      return;
    }

    setSaveStatus("saving");
    const { slug } = savedRef.current;
    try {
      const res = await fetch(slug ? `/api/articles/${slug}` : "/api/articles", {
        method: slug ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: current.title.trim() || "Untitled draft",
          subtitle: current.subtitle.trim() || null,
          content: current.content.trim() || "...",
          coverImageUrl: current.coverImageUrl || null,
          category: current.category,
          tags: current.tags,
          status: "DRAFT",
        }),
      });
      // The draft was deleted elsewhere: the next save starts a new one.
      if (res.status === 404 && !editingId) savedRef.current = { articleId: null, slug: null };
      if (!res.ok) throw new Error(`Autosave failed with ${res.status}`);

      const { article } = (await res.json()) as { article?: SavedArticle };
      if (article) savedRef.current = { articleId: article.id, slug: article.slug };
      if (editingId) clearLocalDraft(editingId);
      else writeLocalDraft(null, { ...current, ...savedRef.current });

      // Typing during the save keeps the draft dirty; that edit has its own timer.
      const isCurrent = version === versionRef.current;
      if (isCurrent) isDirtyRef.current = false;
      setSaveStatus(isCurrent ? "saved" : "unsaved");
    } catch (err) {
      console.warn("Autosave error:", err);
      keepLocalCopy();
    }
  }, [editingId, keepLocalCopy, status]);

  useEffect(() => {
    if (editCount === 0) return;
    const timer = setTimeout(() => {
      queueRef.current = queueRef.current.then(save);
    }, AUTOSAVE_DELAY_MS);
    return () => clearTimeout(timer);
  }, [editCount, save]);

  useEffect(() => {
    function handleBeforeUnload(e: BeforeUnloadEvent) {
      if (!isDirtyRef.current) return;
      e.preventDefault();
      e.returnValue = "";
    }
    window.addEventListener("beforeunload", handleBeforeUnload);
    return () => window.removeEventListener("beforeunload", handleBeforeUnload);
  }, []);

  /** Stops autosave and waits for the one in flight, so it can't undo the publish. Returns the slug. */
  const pause = useCallback(async () => {
    isPausedRef.current = true;
    await queueRef.current;
    return savedRef.current.slug;
  }, []);

  const resume = useCallback(() => {
    isPausedRef.current = false;
    if (!isDirtyRef.current) return;
    keepLocalCopy();
    setEditCount((count) => count + 1);
  }, [keepLocalCopy]);

  const finish = useCallback(() => {
    isDirtyRef.current = false;
    clearLocalDraft(editingId);
    setSaveStatus("saved");
  }, [editingId]);

  /** Points later saves at the server draft a restored copy belongs to. */
  const adopt = useCallback((articleId: string | null, slug: string | null) => {
    savedRef.current = { articleId, slug };
  }, []);

  return { saveStatus, setSaveStatus, markDirty, pause, resume, finish, adopt };
}

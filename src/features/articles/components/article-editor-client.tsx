"use client";

import { ArrowLeft, Eye, PenLine, Send } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import {
  ArticlePreview,
  CoverPicker,
  SaveStatusLabel,
} from "@/features/articles/components/editor/editor-parts";
import { PublishDialog } from "@/features/articles/components/editor/publish-dialog";
import { NovelMarkdownEditor } from "@/features/articles/components/editor/novel-markdown-editor";
import { useArticleAutosave } from "@/features/articles/hooks/use-article-autosave";
import { type ArticleDraft, isOutdated, readLocalDraft } from "@/features/articles/lib/article-draft";
import { BOARD_COLUMN } from "@/features/shell/components/board-page";
import { Button } from "@/ui/button";
import { SegmentedControl } from "@/ui/segmented-control";
import { haptics } from "@/lib/browser/haptics";
import { sounds } from "@/lib/browser/sounds";
import { uploadImageToImgBB } from "@/features/media/lib/upload";
import { cn } from "@/lib/utils";

interface ArticleEditorClientProps {
  initialArticle?: {
    id: string;
    slug: string;
    title: string;
    subtitle?: string | null;
    content: string;
    coverImageUrl?: string | null;
    category?: string | null;
    tags?: string[] | null;
    status?: string | null;
    updatedAt?: string | null;
  };
  currentProfile?: any | null;
  isEditing?: boolean;
}

export function ArticleEditorClient({
  initialArticle,
  currentProfile,
  isEditing = false,
}: ArticleEditorClientProps) {
  const router = useRouter();

  // Core article fields
  const [title, setTitle] = useState(initialArticle?.title || "");
  const [subtitle, setSubtitle] = useState(initialArticle?.subtitle || "");
  const [content, setContent] = useState(initialArticle?.content || "");
  const [coverImageUrl, setCoverImageUrl] = useState(initialArticle?.coverImageUrl || "");
  const [category, setCategory] = useState(initialArticle?.category || "GENERAL");
  const [tags, setTags] = useState<string[]>(initialArticle?.tags || []);

  // Editor mode & drawer
  const [activeTab, setActiveTab] = useState<"write" | "preview">("write");
  const [showPublishModal, setShowPublishModal] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const editingId = initialArticle?.id ?? null;
  const draft = useMemo(
    () => ({ title, subtitle, content, coverImageUrl, category, tags }),
    [title, subtitle, content, coverImageUrl, category, tags]
  );
  const { saveStatus, setSaveStatus, markDirty, pause, resume, finish, adopt } = useArticleAutosave({
    draft,
    editingId,
    initialSlug: initialArticle?.slug ?? null,
    status: initialArticle?.status,
    updatedAt: initialArticle?.updatedAt,
  });
  // The editor reads its content once, so a restored draft needs a fresh one.
  const [editorKey, setEditorKey] = useState(0);

  // Cover image uploading
  const coverImageInputRef = useRef<HTMLInputElement | null>(null);
  const [isUploadingCover, setIsUploadingCover] = useState(false);

  // Bring back a copy this browser kept: an unfinished new article, or edits the server never got.
  useEffect(() => {
    const saved = readLocalDraft(editingId);
    if (!saved) return;
    const fill = (values: Partial<ArticleDraft>) => {
      setTitle(values.title || "");
      setSubtitle(values.subtitle || "");
      setContent(values.content || "");
      setCoverImageUrl(values.coverImageUrl || "");
      setCategory(values.category || "GENERAL");
      setTags(values.tags || []);
      setEditorKey((key) => key + 1);
    };
    if (!editingId) {
      fill(saved);
      adopt(saved.articleId ?? null, saved.slug ?? null);
      return;
    }
    if (isOutdated(saved, initialArticle?.updatedAt)) {
      toast.info("This article was saved somewhere else since your last edits here.", {
        duration: Number.POSITIVE_INFINITY,
        action: {
          label: "Use my edits",
          onClick: () => {
            fill(saved);
            markDirty();
          },
        },
      });
      return;
    }
    fill(saved);
    setSaveStatus("error");
    toast.info("Brought back the changes you hadn't published.", {
      duration: Number.POSITIVE_INFINITY,
      action: {
        label: "Discard",
        onClick: () => {
          finish();
          fill({
            title: initialArticle?.title,
            subtitle: initialArticle?.subtitle ?? "",
            content: initialArticle?.content,
            coverImageUrl: initialArticle?.coverImageUrl ?? "",
            category: initialArticle?.category ?? "GENERAL",
            tags: initialArticle?.tags ?? [],
          });
        },
      },
    });
    // Once, when the editor opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function handleTitleChange(val: string) {
    setTitle(val);
    markDirty();
  }

  function handleSubtitleChange(val: string) {
    setSubtitle(val);
    markDirty();
  }

  function handleContentChange(val: string) {
    setContent(val);
    markDirty();
  }

  const wordCount = content.trim().split(/\s+/).filter(Boolean).length;
  const readingTime = Math.max(1, Math.ceil(wordCount / 200));

  async function handleCoverUpload(file: File) {
    if (!file) return;
    setIsUploadingCover(true);
    const toastId = toast.loading("Uploading cover…");

    try {
      const { displayUrl } = await uploadImageToImgBB(file);
      setCoverImageUrl(displayUrl);
      markDirty();
      toast.success("Cover added", { id: toastId });
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "Couldn't upload the cover. Try a smaller JPG or PNG.",
        { id: toastId }
      );
    } finally {
      setIsUploadingCover(false);
      if (coverImageInputRef.current) coverImageInputRef.current.value = "";
    }
  }

  function generateArtworkCover() {
    const styles = ["shapes", "identicon", "lorelei"];
    const selectedStyle = styles[Math.floor(Math.random() * styles.length)];
    const seed = Math.random().toString(36).substring(2, 9);
    // Loop Violet family, as URL params for the pattern service.
    const colors = ["6b3df5", "5a2be0", "24164f", "d0c0ff"];
    const bg = colors[Math.floor(Math.random() * colors.length)];
    const url = `https://api.dicebear.com/7.x/${selectedStyle}/svg?seed=${seed}&backgroundColor=${bg}`;
    setCoverImageUrl(url);
    markDirty();
  }

  async function handleFinalPublish() {
    if (!title.trim()) {
      toast.error("Add a title before you publish.");
      return;
    }
    if (!content.trim()) {
      toast.error("Write something before you publish.");
      return;
    }

    setIsSubmitting(true);
    haptics.medium();

    try {
      const slug = await pause();
      const endpoint = slug ? `/api/articles/${slug}` : "/api/articles";
      const method = slug ? "PATCH" : "POST";

      const res = await fetch(endpoint, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: title.trim(),
          subtitle: subtitle.trim() || null,
          content: content.trim(),
          coverImageUrl: coverImageUrl || null,
          category,
          tags,
          status: "PUBLISHED",
        }),
      });

      const data = (await res.json().catch(() => ({}))) as {
        article?: { id: string; slug: string };
        error?: string;
      };
      if (!res.ok) {
        throw new Error(data.error || "Couldn't publish. Your draft is saved, so try again.");
      }

      finish();

      sounds.pop();
      toast.success(isEditing ? "Changes published" : "Published. You earned 15 Loop Points.");

      const publishedSlug = data.article?.slug || slug;
      setTimeout(() => {
        router.push(`/articles/${publishedSlug}`);
      }, 700);
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "Couldn't publish. Your draft is saved, so try again."
      );
      resume();
      setIsSubmitting(false);
    }
  }

  return (
    <div className={cn(BOARD_COLUMN, "min-h-dvh max-w-4xl pb-28")}>
      <input
        ref={coverImageInputRef}
        type="file"
        accept="image/png,image/jpeg,image/webp"
        className="hidden"
        aria-hidden
        tabIndex={-1}
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) handleCoverUpload(file);
        }}
      />

      <header className="sticky top-(--app-bar-h) z-40 flex h-16 items-center justify-between gap-2 bg-bg pr-4 pl-1.5 sm:px-0">
        <div className="flex min-w-0 items-center gap-2">
          <Button variant="ghost" size="icon" onClick={() => router.back()} aria-label="Go back">
            <ArrowLeft className="size-5" />
          </Button>
          <div className="min-w-0">
            <h1 className="sr-only truncate text-sm font-semibold text-fg sm:not-sr-only sm:truncate">
              {isEditing ? "Edit article" : "New article"}
            </h1>
            <SaveStatusLabel status={saveStatus} />
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-2">
          <SegmentedControl
            size="sm"
            value={activeTab}
            onChange={setActiveTab}
            options={[
              { value: "write", label: "Write", icon: <PenLine className="hidden size-3.5 sm:block" /> },
              { value: "preview", label: "Preview", icon: <Eye className="hidden size-3.5 sm:block" /> },
            ]}
          />
          <Button size="sm" onClick={() => setShowPublishModal(true)}>
            <Send className="size-4" />
            <span className="hidden sm:inline">{isEditing ? "Publish changes" : "Publish"}</span>
            <span className="sm:hidden">Publish</span>
          </Button>
        </div>
      </header>

      {activeTab === "write" ? (
        <div className="space-y-4 board-sheet px-4 py-5 sm:p-8">
          <CoverPicker
            url={coverImageUrl}
            uploading={isUploadingCover}
            onPick={() => coverImageInputRef.current?.click()}
            onRemove={() => {
              setCoverImageUrl("");
              markDirty();
            }}
          />
          <label htmlFor="article-title" className="sr-only">
            Title
          </label>
          <input
            id="article-title"
            type="text"
            placeholder="Title"
            value={title}
            onChange={(e) => handleTitleChange(e.target.value)}
            className="w-full border-none bg-transparent font-display text-3xl leading-tight font-extrabold text-fg outline-none placeholder:text-fg-subtle sm:text-5xl"
          />
          <label htmlFor="article-subtitle" className="sr-only">
            Subtitle
          </label>
          <input
            id="article-subtitle"
            type="text"
            placeholder="One line on what it's about (optional)"
            value={subtitle}
            onChange={(e) => handleSubtitleChange(e.target.value)}
            className="w-full border-none bg-transparent text-lg text-fg-muted outline-none placeholder:text-fg-subtle"
          />
          <div className="pt-2">
            <NovelMarkdownEditor
              key={editorKey}
              initialContent={content}
              onChange={handleContentChange}
              placeholder="Start writing. Type / for headings, lists, code and more."
            />
          </div>
        </div>
      ) : (
        <ArticlePreview
          title={title}
          subtitle={subtitle}
          content={content}
          coverImageUrl={coverImageUrl}
          category={category}
          tags={tags}
          readingTime={readingTime}
          author={currentProfile}
        />
      )}

      <PublishDialog
        open={showPublishModal}
        onOpenChange={setShowPublishModal}
        isEditing={isEditing}
        category={category}
        onCategoryChange={(value) => {
          setCategory(value);
          markDirty();
        }}
        tags={tags}
        onTagsChange={(next) => {
          setTags(next);
          markDirty();
        }}
        coverImageUrl={coverImageUrl}
        onCoverChange={(url) => {
          setCoverImageUrl(url);
          markDirty();
        }}
        onUploadCover={() => coverImageInputRef.current?.click()}
        onGenerateCover={generateArtworkCover}
        onPublish={handleFinalPublish}
        publishing={isSubmitting}
      />
    </div>
  );
}

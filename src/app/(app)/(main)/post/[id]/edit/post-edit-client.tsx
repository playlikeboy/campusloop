"use client";

import {
  ArrowLeft,
  Bold,
  Code,
  Edit3,
  Eye,
  Globe,
  HelpCircle,
  Italic,
  Laugh,
  Link2,
  List,
  type LucideIcon,
  MessageSquare,
  Quote,
  RotateCcw,
  School,
  VenetianMask,
} from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Input } from "@/components/ui/input";
import { RichText } from "@/components/ui/rich-text";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { Textarea } from "@/components/ui/textarea";
import { MAX_POST_CHARS } from "@/constants/feed";
import type { Institution, Post, UserProfile } from "@/db/schema";
import { updatePost } from "@/lib/api";
import { hasAttachedVideoContent } from "@/lib/embeds";
import { haptics } from "@/lib/haptics";
import { sounds } from "@/lib/sounds";
import { cn, formatTimeAgo, getAvatarUrl, getCollegeShortName } from "@/lib/utils";

/** The counter turns amber once this many characters are left. */
const LOW_CHARS = 150;

const TYPE_TAGS: Record<string, { label: string; icon: LucideIcon } | undefined> = {
  CONFESSION: { label: "Confession", icon: VenetianMask },
  QUESTION: { label: "Question", icon: HelpCircle },
  MEME: { label: "Meme", icon: Laugh },
  NORMAL: { label: "Post", icon: MessageSquare },
};

const FORMATS: { label: string; icon: LucideIcon; before: string; after?: string }[] = [
  { label: "Bold", icon: Bold, before: "**", after: "**" },
  { label: "Italic", icon: Italic, before: "*", after: "*" },
  { label: "Code", icon: Code, before: "`", after: "`" },
  { label: "Quote", icon: Quote, before: "> " },
  { label: "List", icon: List, before: "- " },
  { label: "Link", icon: Link2, before: "[", after: "](https://)" },
];

interface PostEditClientProps {
  post: Omit<Post, "createdAt" | "updatedAt"> & {
    createdAt: string | Date;
    updatedAt: string | Date;
    author?: UserProfile | null;
    institution?: Institution | null;
    community?: { id: string; name: string } | null;
  };
  currentUserId?: string;
}

export function PostEditClient({ post, currentUserId }: PostEditClientProps) {
  const router = useRouter();

  const [title, setTitle] = useState(post.title || "");
  const [body, setBody] = useState(post.body || "");
  const [scope, setScope] = useState<"CAMPUS" | "GLOBAL">(post.scope as "CAMPUS" | "GLOBAL");
  const [activeTab, setActiveTab] = useState<"write" | "preview">("write");
  const [isSaving, setIsSaving] = useState(false);
  const [showDiscardDialog, setShowDiscardDialog] = useState(false);

  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  const isDirty = body !== post.body || (title || "") !== (post.title || "") || scope !== post.scope;

  const charCount = body.length;
  const isOverLimit = charCount > MAX_POST_CHARS;
  const charRemaining = MAX_POST_CHARS - charCount;

  // Auto-resize textarea as content changes
  useEffect(() => {
    if (textareaRef.current) {
      textareaRef.current.style.height = "auto";
      textareaRef.current.style.height = `${Math.max(220, textareaRef.current.scrollHeight)}px`;
    }
  }, [body, activeTab]);

  // Warn user on window beforeunload if dirty
  useEffect(() => {
    function handleBeforeUnload(e: BeforeUnloadEvent) {
      if (isDirty) {
        e.preventDefault();
        e.returnValue = "";
      }
    }
    window.addEventListener("beforeunload", handleBeforeUnload);
    return () => window.removeEventListener("beforeunload", handleBeforeUnload);
  }, [isDirty]);

  // Insert markdown helper tokens
  function insertFormatting(prefix: string, suffix: string = "") {
    const textarea = textareaRef.current;
    if (!textarea) return;

    const start = textarea.selectionStart;
    const end = textarea.selectionEnd;
    const selectedText = body.substring(start, end);
    const replacement = `${prefix}${selectedText || "text"}${suffix}`;

    const newBody = body.substring(0, start) + replacement + body.substring(end);
    setBody(newBody);

    setTimeout(() => {
      textarea.focus();
      textarea.setSelectionRange(start + prefix.length, start + prefix.length + (selectedText.length || 4));
    }, 50);
  }

  // Handle Save
  async function handleSave() {
    if (isSaving) return;
    if (!body.trim()) {
      toast.error("Write something before saving.");
      return;
    }
    if (isOverLimit) {
      toast.error(`Keep it under ${MAX_POST_CHARS} characters.`);
      return;
    }

    setIsSaving(true);
    haptics.medium();

    const saveToastId = toast.loading("Saving…");

    try {
      await updatePost(post.id, {
        body: body.trim(),
        title: title.trim() || null,
        scope,
      });

      sounds.pop();
      haptics.success();
      toast.success("Saved", { id: saveToastId });

      // Navigate back to post details with refresh
      router.push(`/post/${post.id}`);
      router.refresh();
    } catch (err) {
      console.error("Failed to update post:", err);
      toast.error(err instanceof Error ? err.message : "Couldn't save. Try again.", { id: saveToastId });
    } finally {
      setIsSaving(false);
    }
  }

  // Keyboard shortcut: Cmd+Enter or Ctrl+Enter to save
  function handleKeyDown(e: React.KeyboardEvent<HTMLTextAreaElement>) {
    if ((e.metaKey || e.ctrlKey) && e.key === "Enter") {
      e.preventDefault();
      if (isDirty && !isOverLimit) {
        handleSave();
      }
    }
  }

  const authorName = post.isAnonymous
    ? post.pseudonym || "Anonymous Student"
    : post.author?.displayName || "Student";
  const authorHandle = post.isAnonymous ? "anonymous" : post.author?.username || "campusloop";
  const collegeName = getCollegeShortName(post.institution);
  const typeTag = TYPE_TAGS[post.type];

  return (
    <div className="flex flex-col min-h-dvh">
      {/* ─── Sticky Editor Header ─── */}
      <header className="sticky top-(--app-bar-h) z-30 flex h-14 items-center justify-between gap-2 bg-bg pr-4 pl-1.5 sm:px-0">
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => {
              if (isDirty) {
                setShowDiscardDialog(true);
              } else {
                router.back();
              }
            }}
            className="flex size-11 cursor-pointer items-center justify-center rounded-full text-fg-muted transition-ui hover:bg-surface-muted hover:text-fg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            aria-label="Go back"
          >
            <ArrowLeft className="size-5" />
          </button>

          <div>
            <div className="flex items-center gap-2">
              <h1 className="sticker-caption pb-0.5 text-2xl text-fg">Edit post</h1>
              {post.isEdited && (
                <span className="text-sm text-fg-muted">edited before</span>
              )}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {isDirty && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => {
                setTitle(post.title || "");
                setBody(post.body || "");
                setScope(post.scope as "CAMPUS" | "GLOBAL");
                toast.info("Changes undone");
              }}
              disabled={isSaving}
              className="text-xs text-muted-foreground hover:text-foreground hidden sm:flex items-center gap-1.5"
            >
              <RotateCcw className="size-3.5" />
              <span>Reset</span>
            </Button>
          )}

          <Button
            type="button"
            onClick={handleSave}
            disabled={isSaving || !isDirty || !body.trim() || isOverLimit}
            size="sm"
            loading={isSaving}
          >
            {isSaving ? "Saving…" : "Save"}
          </Button>
        </div>
      </header>

      <div className="board-stack flex-1">
        <section className="board-sheet space-y-4 px-4 py-4 sm:px-5" aria-label="Post">
          <div className="flex min-w-0 items-center gap-3">
            {post.isAnonymous ? (
              <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-surface-muted text-fg-muted">
                <VenetianMask className="size-5" aria-hidden />
              </span>
            ) : (
              <Avatar className="size-10 shrink-0">
                <AvatarImage src={getAvatarUrl(post.author?.avatarUrl, authorHandle)} alt="" />
                <AvatarFallback className="bg-surface-muted text-sm font-bold text-fg">
                  {authorName.slice(0, 2).toUpperCase()}
                </AvatarFallback>
              </Avatar>
            )}
            <div className="min-w-0 flex-1 leading-tight">
              <p className="truncate text-[0.9375rem] font-semibold text-fg">{authorName}</p>
              <p className="flex min-w-0 items-center gap-2 pt-0.5 text-sm text-fg-muted">
                {collegeName && <span className="truncate">{collegeName}</span>}
                <span className="shrink-0">{formatTimeAgo(post.createdAt)}</span>
              </p>
            </div>
            {typeTag && (
              <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-surface-muted px-2.5 py-1 text-xs font-medium text-fg-muted">
                <typeTag.icon className="size-3.5" aria-hidden />
                {typeTag.label}
              </span>
            )}
          </div>

          <div className="space-y-1.5">
            <label htmlFor="post-title" className="text-sm font-semibold text-fg">
              Title <span className="font-normal text-fg-subtle">(optional)</span>
            </label>
            <Input
              id="post-title"
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Add a title"
              maxLength={120}
            />
          </div>

          <div className="flex items-center justify-between gap-3">
            <SegmentedControl
              size="sm"
              value={activeTab}
              onChange={setActiveTab}
              aria-label="Write or preview"
              options={[
                { value: "write", label: "Write", icon: <Edit3 className="size-4" aria-hidden /> },
                { value: "preview", label: "Preview", icon: <Eye className="size-4" aria-hidden /> },
              ]}
            />
            <span
              className={cn(
                "text-sm tabular-nums",
                isOverLimit
                  ? "font-semibold text-danger"
                  : charRemaining < LOW_CHARS
                    ? "font-semibold text-warning"
                    : "text-fg-subtle"
              )}
            >
              {charCount.toLocaleString()} / {MAX_POST_CHARS.toLocaleString()}
            </span>
          </div>

          {activeTab === "write" ? (
            <div className="space-y-2">
              <div className="-mx-1.5 flex flex-wrap items-center" role="toolbar" aria-label="Formatting">
                {FORMATS.map(({ label, icon: Icon, before, after }) => (
                  <button
                    key={label}
                    type="button"
                    onClick={() => insertFormatting(before, after)}
                    title={label}
                    aria-label={label}
                    className="flex size-10 cursor-pointer items-center justify-center rounded-full text-fg-muted transition-ui hover:bg-surface-muted hover:text-fg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring pointer-coarse:size-11"
                  >
                    <Icon className="size-4.5" aria-hidden />
                  </button>
                ))}
              </div>
              <Textarea
                ref={textareaRef}
                value={body}
                onChange={(e) => setBody(e.target.value)}
                onKeyDown={handleKeyDown}
                placeholder="Write something"
                aria-label="Post text"
                aria-invalid={isOverLimit || undefined}
                className="min-h-60 resize-none text-base leading-relaxed"
              />
              <p className="flex items-center justify-between gap-3 text-xs text-fg-muted">
                <span>Markdown, #tags and links work here.</span>
                <span className="hidden sm:inline">Ctrl or Cmd + Enter to save</span>
              </p>
            </div>
          ) : (
            <div className="min-h-60 border-t border-border pt-4">
              {title && <h2 className="sticker-caption mb-3 text-2xl leading-[1.1] text-fg">{title}</h2>}
              {body.trim() ? (
                <RichText content={body} collegeName={collegeName} hasAttachedVideo={hasAttachedVideoContent(body)} />
              ) : (
                <p className="py-10 text-center text-sm text-fg-muted">Nothing to preview yet. Write something first.</p>
              )}
            </div>
          )}
        </section>

        <section className="board-sheet space-y-3 px-4 py-4 sm:px-5" aria-labelledby="edit-audience">
          <h2 id="edit-audience" className="text-base text-fg">
            Who can see it
          </h2>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {[
              {
                id: "CAMPUS" as const,
                icon: School,
                label: "My college only",
                note: `Only ${collegeName || "your college"} students see it`,
              },
              { id: "GLOBAL" as const, icon: Globe, label: "All colleges", note: "Everyone on CampusLoop sees it" },
            ].map(({ id, icon: Icon, label, note }) => {
              const selected = scope === id;
              return (
                <button
                  key={id}
                  type="button"
                  aria-pressed={selected}
                  onClick={() => setScope(id)}
                  className={cn(
                    "flex min-h-14 cursor-pointer items-center gap-3 rounded-md border p-3 text-left transition-ui focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                    selected ? "border-brand bg-brand-subtle" : "border-border hover:bg-surface-muted"
                  )}
                >
                  <Icon className={cn("size-5 shrink-0", selected ? "text-brand-text" : "text-fg-muted")} aria-hidden />
                  <span className="min-w-0">
                    <span className="block text-sm font-semibold text-fg">{label}</span>
                    <span className="block truncate text-sm text-fg-muted">{note}</span>
                  </span>
                </button>
              );
            })}
          </div>
        </section>
      </div>

      <ConfirmDialog
        isOpen={showDiscardDialog}
        onClose={() => setShowDiscardDialog(false)}
        onConfirm={() => {
          setShowDiscardDialog(false);
          router.back();
        }}
        title="Leave without saving?"
        description="Your edits to this post will be lost."
        confirmText="Leave"
        variant="danger"
      />
    </div>
  );
}

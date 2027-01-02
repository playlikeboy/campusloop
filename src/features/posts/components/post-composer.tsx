"use client";

import { EditorContent, useEditor } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import {
  AlertTriangle,
  ArrowLeft,
  ArrowUpRight,
  BarChart3,
  CalendarPlus,
  Check,
  FileText,
  Globe,
  HelpCircle,
  Laugh,
  Loader2,
  Mic,
  Smile,
  Type,
  VenetianMask,
  Video,
  X,
} from "lucide-react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import useSWR from "swr";
import { PostEmbedRenderer } from "@/features/embeds/components/post-embed-renderer";
import { AudioPlayer } from "@/features/media/components/audio-player";
import { DocumentCard } from "@/features/media/components/document-card";
import { VideoPlayer } from "@/features/media/components/video-player";
import { VoiceRecorderModal } from "@/features/media/components/voice-recorder-modal";
import { ComposerAudience } from "./composer-audience";
import { ComposerOverflowMenu } from "./composer-overflow-menu";
import { PollOptionsEditor } from "./poll-options-editor";
import { composerPrompts, dayPartIST } from "@/features/posts/lib/composer-prompts";
import { PostComposerToolbar } from "./post-composer-toolbar";
import { AnimateImage, AnimateZap } from "@/ui/animated-icon";
import { Avatar, AvatarFallback, AvatarImage } from "@/ui/avatar";
import { Button } from "@/ui/button";
import { Chip } from "@/ui/chip";
import { GifPickerModal } from "@/features/media/components/gif-picker-modal";
import {
  detectMentionTrigger,
  MentionSuggestions,
  type TriggerContext,
} from "./mention-autocomplete";
import { StickerPickerModal } from "@/features/media/components/sticker-picker-modal";
import { useTrust } from "@/features/trust/components/trust-provider";
import { useCommunities } from "@/features/communities/hooks/use-communities";
import type { FeedPost } from "@/lib/feed/feed-post";
import { useKeyboardInset } from "@/ui/hooks/use-keyboard-inset";
import { useProfile } from "@/features/session/hooks/use-profile";
import { trackPostCreate } from "@/lib/browser/ga4";
import { fetcher } from "@/lib/browser/api";
import { extractEmbedsFromText } from "@/lib/content/embeds";
import { confirmOptimisticPost, optimisticAddPost, revertOptimisticPost } from "@/features/feed/lib/feed-mutations";
import { clearDraft, type PostType, readDraft, type SavedDraft, textToDoc, writeDraft } from "@/features/posts/lib/composer-draft";
import { haptics } from "@/lib/browser/haptics";
import { wordLabel } from "@/lib/content/local-words";
import { useLocalWords } from "@/features/posts/hooks/use-local-words";
import { type VersusPair, versusLabels } from "@/lib/polls/college-versus";
import { sounds } from "@/lib/browser/sounds";
import type { TrendingHashtag } from "@/server/feed/trending-hashtags";
import { uploadImageToImgBB, uploadMediaFile } from "@/features/media/lib/upload";
import { cn, getCollegeShortName, initialOf } from "@/lib/utils";

export type { PostType };

const MAX_CHARS = 2000;
/** The count appears only this close to the limit; before that it is noise. */
const COUNT_FROM = 200;

const POST_TYPES: { id: PostType; label: string; icon: React.ElementType; accent: string }[] = [
  { id: "NORMAL", label: "Text", icon: Type, accent: "text-fg-muted" },
  { id: "POLL", label: "Poll", icon: BarChart3, accent: "text-fg-muted" },
  { id: "QUESTION", label: "Question", icon: HelpCircle, accent: "text-fg-muted" },
  { id: "CONFESSION", label: "Confession", icon: VenetianMask, accent: "text-fg-muted" },
  { id: "MEME", label: "Meme", icon: Laugh, accent: "text-fg-muted" },
];

// Shown directly in the action bar; everything else lives under "More".
// Three plus "More" so tools, the count and Post share one row at 360px.
const PRIMARY_ACTION_IDS = ["photo", "gif", "anon"];

interface PostComposerProps {
  communityId?: string;
  allowAnonymous?: boolean;
  /** "page" is the full /post/new screen; "modal" embeds it in a dialog. */
  variant?: "page" | "modal";
  /**
   * Preselects the composer type, so the "Confess" button on /confessions
   * lands on a confession rather than a blank post.
   */
  initialType?: PostType;
  /** Pre-filled text to initialize the composer (e.g. from quick composer draft) */
  initialContent?: string;
  /** Initial feed scope: "GLOBAL" across India or "CAMPUS" for verified college hub */
  initialScope?: "CAMPUS" | "GLOBAL";
  /** Community name to lock the composer to, hiding the audience picker. */
  lockedCommunityName?: string;
  onPublished?: (post: FeedPost) => void;
  /**
   * Fired when the server settles the publish, so embedders can reconcile their
   * own list: the confirmed post on success, or null when it was reverted.
   */
  onPublishConfirmed?: (tempId: string, realPost: FeedPost | null) => void;
  onCancel?: () => void;
}

export function PostComposer({
  communityId: initialCommunityId,
  allowAnonymous = true,
  variant = "page",
  initialType,
  initialContent,
  initialScope,
  lockedCommunityName,
  onPublished,
  onPublishConfirmed,
  onCancel,
}: PostComposerProps) {
  const router = useRouter();
  const { gate } = useTrust();
  const isModal = variant === "modal";

  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showGifPicker, setShowGifPicker] = useState(false);
  const [showStickerPicker, setShowStickerPicker] = useState(false);
  const [showFormatting, setShowFormatting] = useState(false);

  const [postType, setPostType] = useState<PostType>(initialType ?? "NORMAL");
  const [scope, setScope] = useState<"CAMPUS" | "GLOBAL">(initialScope ?? "GLOBAL");
  const [selectedCommunityId, setSelectedCommunityId] = useState<string>(initialCommunityId || "NONE");
  const [pollOptions, setPollOptions] = useState<string[]>(["", ""]);
  /** Set while the poll is "College vs college". */
  const [versus, setVersus] = useState<VersusPair | null>(null);
  const [isAnonymous, setIsAnonymous] = useState(false);
  const [charCount, setCharCount] = useState(0);
  const [draftSavedAt, setDraftSavedAt] = useState<number | null>(null);
  const reduceMotion = useReducedMotion();
  const keyboardInset = useKeyboardInset(!isModal);

  interface UploadedVideoItem {
    localUrl: string;
    remoteUrl?: string;
    name: string;
  }

  const [uploadedImages, setUploadedImages] = useState<string[]>([]);
  const [uploadedVideos, setUploadedVideos] = useState<UploadedVideoItem[]>([]);
  const [uploadedAudios, setUploadedAudios] = useState<{ url: string; title: string }[]>([]);
  const [uploadedDocs, setUploadedDocs] = useState<{ url: string; name: string; size: number }[]>([]);
  const [isUploadingMedia, setIsUploadingMedia] = useState(false);
  const [showVoiceRecorder, setShowVoiceRecorder] = useState(false);
  const [dismissedUrls, setDismissedUrls] = useState<string[]>([]);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const videoInputRef = useRef<HTMLInputElement | null>(null);
  const docInputRef = useRef<HTMLInputElement | null>(null);

  const { communities } = useCommunities();
  const { profile } = useProfile();
  const words = useLocalWords();

  // A poll between two colleges needs votes from both, so it always goes to everyone.
  // The picked audience is kept, and comes back when the writer turns this off.
  const isVersus = postType === "POLL" && versus !== null;
  const postScope = isVersus ? "GLOBAL" : scope;
  const postCommunityId = isVersus || selectedCommunityId === "NONE" ? null : selectedCommunityId;

  const { data: trendingHashtagsData } = useSWR<{ trending: TrendingHashtag[] }>(
    "/api/hashtags/trending?limit=14",
    fetcher,
    { dedupingInterval: 30000 }
  );
  const trendingTags = trendingHashtagsData?.trending || [];

  const firstName = profile?.displayName?.split(" ")[0];
  const [mentionTrigger, setMentionTrigger] = useState<TriggerContext | null>(null);

  // Client-side search params resolution for c/{slug} when navigating directly
  useEffect(() => {
    if (typeof window === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    const targetC = params.get("c") || params.get("slug") || params.get("community");
    if (targetC && selectedCommunityId === "NONE" && communities.length > 0) {
      const clean = targetC.replace(/^c\//, "").toLowerCase();
      const match = communities.find(
        (comm) => comm.id === clean || comm.slug?.toLowerCase() === clean || comm.name.toLowerCase() === clean
      );
      if (match) {
        setSelectedCommunityId(match.id);
      }
    }
  }, [communities, selectedCommunityId]);

  const uploadedVideosRef = useRef(uploadedVideos);
  uploadedVideosRef.current = uploadedVideos;
  useEffect(() => {
    return () => {
      for (const item of uploadedVideosRef.current) {
        if (item.localUrl?.startsWith("blob:")) {
          try {
            URL.revokeObjectURL(item.localUrl);
          } catch {}
        }
      }
    };
  }, []);

  async function handleUploadFiles(files: File[]) {
    const validImageFiles = files.filter((f) => f.type.startsWith("image/"));
    if (validImageFiles.length === 0) return;

    // Optimistic update: show local image previews immediately
    const optimisticPairs = validImageFiles.map((file) => ({
      file,
      localUrl: URL.createObjectURL(file),
    }));

    setUploadedImages((prev) => [...prev, ...optimisticPairs.map((p) => p.localUrl)]);
    setIsUploadingMedia(true);

    try {
      toast.loading(
        validImageFiles.length > 1
          ? `Optimizing & uploading ${validImageFiles.length} photos...`
          : "Uploading photo...",
        { id: "img-upload" }
      );

      for (const pair of optimisticPairs) {
        try {
          const uploaded = await uploadImageToImgBB(pair.file, (progress) => {
            if (progress.percent > 0 && progress.percent < 100) {
              toast.loading(`Uploading photo… ${progress.percent}%`, { id: "img-upload" });
            }
          });
          const finalUrl = uploaded.displayUrl || uploaded.url;
          // Swap optimistic local preview with the permanent remote URL.
          setUploadedImages((prev) => prev.map((url) => (url === pair.localUrl ? finalUrl : url)));
          URL.revokeObjectURL(pair.localUrl);
        } catch (uploadErr) {
          // Revert this specific optimistic image if upload fails
          setUploadedImages((prev) => prev.filter((url) => url !== pair.localUrl));
          URL.revokeObjectURL(pair.localUrl);
          throw uploadErr;
        }
      }

      sounds.pop();
      haptics.success();
      toast.success(validImageFiles.length > 1 ? "Photos attached" : "Photo attached", {
        id: "img-upload",
      });
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "Couldn't upload the photo. Try again or pick a smaller one.",
        {
          id: "img-upload",
        }
      );
    } finally {
      setIsUploadingMedia(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  }

  async function handleUploadVideos(files: File[]) {
    const validVideos = files.filter(
      (f) => f.type.startsWith("video/") || f.name.match(/\.(mp4|webm|mov)$/i)
    );
    if (validVideos.length === 0) return;

    setIsUploadingMedia(true);
    try {
      toast.loading("Uploading video…", { id: "video-upload" });
      for (const file of validVideos) {
        const localPreview = URL.createObjectURL(file);
        const newItem: UploadedVideoItem = {
          localUrl: localPreview,
          remoteUrl: undefined,
          name: file.name,
        };
        // Optimistically show video using local object URL for zero-buffering preview
        setUploadedVideos((prev) => [...prev, newItem]);

        try {
          const res = await uploadMediaFile(file, "video", file.name, (progress) => {
            if (progress.percent > 0 && progress.percent < 100) {
              toast.loading(`Uploading video… ${progress.percent}%`, { id: "video-upload" });
            }
          });
          // Attach remote URL for publishing while keeping local preview active
          setUploadedVideos((prev) =>
            prev.map((u) => (u.localUrl === localPreview ? { ...u, remoteUrl: res.url } : u))
          );
        } catch (vidErr) {
          URL.revokeObjectURL(localPreview);
          setUploadedVideos((prev) => prev.filter((u) => u.localUrl !== localPreview));
          throw vidErr;
        }
      }
      sounds.pop();
      haptics.success();
      toast.success("Video attached", { id: "video-upload" });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Couldn't upload the video. Try a shorter clip.", {
        id: "video-upload",
      });
    } finally {
      setIsUploadingMedia(false);
      if (videoInputRef.current) videoInputRef.current.value = "";
    }
  }

  async function handleUploadDocs(files: File[]) {
    if (files.length === 0) return;

    setIsUploadingMedia(true);
    try {
      toast.loading("Uploading file…", { id: "doc-upload" });
      for (const file of files) {
        const res = await uploadMediaFile(file, "document", file.name, (progress) => {
          if (progress.percent > 0 && progress.percent < 100) {
            toast.loading(`Uploading file… ${progress.percent}%`, { id: "doc-upload" });
          }
        });
        setUploadedDocs((prev) => [...prev, { url: res.url, name: file.name, size: file.size }]);
      }
      sounds.pop();
      haptics.success();
      toast.success("File attached", { id: "doc-upload" });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Couldn't upload the file. Try again.", {
        id: "doc-upload",
      });
    } finally {
      setIsUploadingMedia(false);
      if (docInputRef.current) docInputRef.current.value = "";
    }
  }

  function handleAudioRecorded(url: string, duration: number) {
    setUploadedAudios((prev) => [...prev, { url, title: `Voice Memo (${duration}s)` }]);
  }

  const editor = useEditor({
    extensions: [StarterKit],
    content: initialContent ? textToDoc(initialContent) : "",
    // The page exists to write: put the caret in the box straight away.
    autofocus: isModal ? false : "end",
    editorProps: {
      attributes: {
        "aria-label": "Post text",
        "aria-multiline": "true",
        role: "textbox",
        class: cn(
          "w-full outline-none prose dark:prose-invert max-w-none select-text",
          "px-4 py-3 text-lg leading-relaxed text-fg sm:text-xl",
          isModal ? "min-h-[120px]" : "min-h-32 sm:min-h-40"
        ),
      },
      handlePaste: (_view, event) => {
        const clipboardData = event.clipboardData;
        if (!clipboardData) return false;

        // 1. Direct Files (e.g. Gboard sticker / mobile keyboard pasted photo)
        const files = Array.from(clipboardData.files || []);
        const directImageFiles = files.filter((f) => f.type.startsWith("image/"));
        if (directImageFiles.length > 0) {
          event.preventDefault();
          handleUploadFiles(directImageFiles);
          return true;
        }

        // 2. Clipboard Items
        const items = Array.from(clipboardData.items || []);
        const itemImageFiles = items
          .filter((item) => item.type.startsWith("image/"))
          .map((item) => item.getAsFile())
          .filter((f): f is File => f !== null);

        if (itemImageFiles.length > 0) {
          event.preventDefault();
          handleUploadFiles(itemImageFiles);
          return true;
        }

        // 3. HTML Content / Web Sticker / GIF
        const html = clipboardData.getData("text/html");
        if (html) {
          const imgRegex = new RegExp("<" + 'img[^>]+src="([^">]+)"', "i");
          const match = html.match(imgRegex);
          if (match && match[1] && /^https?:\/\//i.test(match[1])) {
            const imgSrc = match[1];
            if (
              /\.(png|jpe?g|gif|webp)(\?.*)?$/i.test(imgSrc) ||
              imgSrc.includes("giphy.com") ||
              imgSrc.includes("tenor.com")
            ) {
              event.preventDefault();
              setUploadedImages((prev) => [...prev, imgSrc]);
              toast.success("Added");
              return true;
            }
          }
        }
        return false;
      },
      handleDrop: (_view, event) => {
        const files = Array.from(event.dataTransfer?.files || []);
        const imageFiles = files.filter((f) => f.type.startsWith("image/"));
        if (imageFiles.length > 0) {
          event.preventDefault();
          handleUploadFiles(imageFiles);
          return true;
        }
        return false;
      },
    },
    onUpdate: ({ editor }) => {
      setCharCount(editor.getText().length);
      const { from } = editor.state.selection;
      const textBefore = editor.state.doc.textBetween(0, from, "\n");
      setMentionTrigger(detectMentionTrigger(textBefore, textBefore.length));
    },
  });

  // Text handed over by a link. Until someone edits it, it must not replace their saved draft.
  const prefillRef = useRef<string | null>(null);

  useEffect(() => {
    if (!editor) return;
    const searchParamText =
      typeof window !== "undefined" ? new URLSearchParams(window.location.search).get("text") : null;
    let sessionDraft: string | null = null;
    try {
      sessionDraft = typeof window !== "undefined" ? sessionStorage.getItem("campusloop_draft_post") : null;
    } catch {}

    const textToRestore = initialContent || searchParamText || sessionDraft;

    // Nothing handed over: bring back the last unposted draft from this device.
    if (!textToRestore && !isModal && !editor.getText().trim()) {
      const saved = readDraft();
      const savedPoll = saved?.pollOptions?.some((o) => o.trim()) || saved?.versus?.some(Boolean);
      if (saved && (saved.text.trim() || saved.images?.length || savedPoll)) {
        editor.commands.setContent(textToDoc(saved.text));
        setCharCount(saved.text.length);
        if (saved.anonymous) setIsAnonymous(true);
        if (!initialType && saved.type) setPostType(saved.type);
        if (saved.pollOptions?.length) setPollOptions(saved.pollOptions);
        if (saved.versus?.length === 2) setVersus(saved.versus);
        if (saved.images?.length) setUploadedImages(saved.images);
        setDraftSavedAt(saved.savedAt);
        editor.commands.focus("end");
        toast("Picked up your draft", {
          id: "draft-restored",
          duration: 8000,
          action: {
            label: "Start fresh",
            onClick: () => {
              clearDraft();
              editor.commands.clearContent();
              setCharCount(0);
              setUploadedImages([]);
              setPollOptions(["", ""]);
              setVersus(null);
              setDraftSavedAt(null);
            },
          },
        });
      }
      return;
    }

    if (textToRestore && !editor.getText().trim()) {
      if (!initialContent && searchParamText) prefillRef.current = searchParamText.trim();
      editor.commands.setContent(textToDoc(textToRestore));
      setCharCount(textToRestore.length);
      // Only notify if restoring an unposted draft from a prior interrupted session
      if (!initialContent && !searchParamText && sessionDraft) {
        toast.success("We kept your draft", { id: "draft-restored" });
      }
      try {
        sessionStorage.removeItem("campusloop_draft_post");
      } catch {}
    } else if (textToRestore && editor.getText().trim()) {
      setCharCount(editor.getText().length);
      try {
        sessionStorage.removeItem("campusloop_draft_post");
      } catch {}
    }
    // Runs once per editor: restoring is a mount-time decision.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editor, initialContent]);

  // Autosave the draft on this device (page only), a moment after typing stops.
  // Stops once the post is sent, so a published post never comes back as a draft.
  const isSentRef = useRef(false);
  useEffect(() => {
    if (isModal || !editor || isLoading || isSentRef.current) return;
    const text = editor.getText();
    const images = uploadedImages.filter((u) => u.startsWith("https://"));
    const hasPoll = postType === "POLL" && (pollOptions.some((o) => o.trim()) || Boolean(versus?.some(Boolean)));
    if (prefillRef.current !== null && text.trim() === prefillRef.current && images.length === 0 && !hasPoll) return;
    const timer = setTimeout(() => {
      if (!text.trim() && images.length === 0 && !hasPoll) {
        clearDraft();
        setDraftSavedAt(null);
        return;
      }
      const draft = currentDraft(text);
      if (writeDraft(draft)) setDraftSavedAt(draft.savedAt);
    }, 700);
    return () => clearTimeout(timer);
  }, [isModal, editor, isLoading, charCount, postType, isAnonymous, pollOptions, versus, uploadedImages]);

  function currentDraft(text: string): SavedDraft {
    return {
      text,
      type: postType,
      anonymous: isAnonymous || undefined,
      pollOptions: postType === "POLL" ? pollOptions : undefined,
      versus: postType === "POLL" && versus ? versus : undefined,
      images: uploadedImages.filter((u) => u.startsWith("https://")),
      savedAt: Date.now(),
    };
  }

  function handleSelectSuggestion(replacement: string, trigger: TriggerContext) {
    if (!editor) return;
    const { from } = editor.state.selection;
    const lengthToReplace = trigger.query.length + 1; // including @ or #
    const rangeStart = Math.max(0, from - lengthToReplace);
    editor.chain().focus().deleteRange({ from: rangeStart, to: from }).insertContent(replacement).run();
    setMentionTrigger(null);
  }

  function handleImageFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const files = Array.from(e.target.files || []);
    if (files.length === 0) return;
    handleUploadFiles(files);
  }

  function handleRemoveImage(index: number) {
    setUploadedImages((prev) => prev.filter((_, i) => i !== index));
  }

  const isConfession = allowAnonymous && postType === "CONFESSION";
  const anonActive = allowAnonymous && (isAnonymous || isConfession);
  const overLimit = charCount > MAX_CHARS;

  // Real-time link and media embed extraction
  const detectedEmbeds = useMemo(() => {
    const text = editor?.getText() || "";
    if (!text) return [];
    return extractEmbedsFromText(text);
  }, [editor, charCount]);

  const hasAttachedVideo = uploadedVideos.length > 0;

  const visibleEmbeds = useMemo(() => {
    return detectedEmbeds.filter((e) => {
      if (dismissedUrls.includes(e.rawUrl)) return false;
      if (hasAttachedVideo && e.type === "opengraph") return false;
      return true;
    });
  }, [detectedEmbeds, dismissedUrls, hasAttachedVideo]);

  const hasContent =
    charCount > 0 ||
    uploadedImages.length > 0 ||
    uploadedVideos.length > 0 ||
    uploadedAudios.length > 0 ||
    uploadedDocs.length > 0;
  const canPost = hasContent && !overLimit && !isLoading && !isUploadingMedia;

  async function handleSubmit(e?: React.FormEvent) {
    if (e) e.preventDefault();
    if (isLoading || overLimit) return;

    // Unverified members: locked actions open "Verify to unlock" instead of failing later.
    const anon = allowAnonymous ? isAnonymous || postType === "CONFESSION" : false;
    if (!gate("post") || (anon && !gate("anonymous_post"))) return;

    setIsLoading(true);
    setError(null);

    let body = editor?.getText() || "";

    // Legacy attachment markers are retained only for database backwards compatibility;
    // renderers must strip them and display real media components.
    if (uploadedImages.some((url) => url.startsWith("blob:"))) {
      setError("Please wait for the photo upload to finish before publishing.");
      setIsLoading(false);
      return;
    }

    if (uploadedImages.length > 0) {
      const imageMarkdown = uploadedImages.map((img) => `\n\n![Image](${img})`).join("");
      body = `${body.trim()}${imageMarkdown}`;
    }

    if (uploadedVideos.some((item) => !item.remoteUrl && item.localUrl.startsWith("blob:"))) {
      setError("Please wait for the video upload to finish before publishing.");
      setIsLoading(false);
      return;
    }

    if (uploadedVideos.length > 0) {
      const readyVideos = uploadedVideos.map((vid) => vid.remoteUrl || vid.localUrl);
      const videoMarkdown = readyVideos.map((vid) => `\n\n![video:Campus Video Clip](${vid})`).join("");
      body = `${body.trim()}${videoMarkdown}`;
    }

    if (uploadedAudios.length > 0) {
      const audioMarkdown = uploadedAudios.map((aud) => `\n\n![voice:${aud.title}](${aud.url})`).join("");
      body = `${body.trim()}${audioMarkdown}`;
    }

    if (uploadedDocs.length > 0) {
      const docMarkdown = uploadedDocs
        .map((doc) => `\n\n![document:${doc.name}:${doc.size}](${doc.url})`)
        .join("");
      body = `${body.trim()}${docMarkdown}`;
    }

    if (!body.trim()) {
      setError("Post content cannot be empty.");
      setIsLoading(false);
      return;
    }

    let options: string[] = [];
    if (postType === "POLL" && versus) {
      const labels = versusLabels(versus);
      if (!labels) {
        setError("Pick two different colleges.");
        setIsLoading(false);
        return;
      }
      options = labels;
    } else if (postType === "POLL") {
      options = pollOptions.filter((opt) => opt.trim().length > 0);
      if (options.length < 2) {
        setError("Polls must have at least 2 options.");
        setIsLoading(false);
        return;
      }
    }

    const tempId = `temp_${Date.now()}`;
    const optimisticPost: FeedPost = {
      id: tempId,
      authorId: profile?.id || "temp_author",
      institutionId: profile?.institutionId || "inst_global",
      body,
      type: postType,
      scope: postScope,
      isAnonymous: anon,
      pseudonym: anon ? profile?.anonymousUsername || "Anonymous Student" : null,
      title: null,
      status: "PUBLISHED",
      riskScore: 0,
      isEdited: false,
      isSeeded: false,
      repostOfId: null,
      repostComment: null,
      communityId: postCommunityId,
      createdAt: new Date(),
      updatedAt: new Date(),
      votesCount: 0,
      commentsCount: 0,
      userVote: 0,
      author: (anon ? null : profile) as unknown as FeedPost["author"],
      institution: (profile?.institution || {
        id: profile?.institutionId || "inst_global",
        name: "Campus",
      }) as unknown as FeedPost["institution"],
      pollOptions:
        postType === "POLL"
          ? options.map((text, i) => ({ id: `opt_${i}`, text, votesCount: 0, userVoted: false }))
          : undefined,
    };

    // Show it at the top of the feed straight away
    optimisticAddPost(optimisticPost);
    sounds.pop();
    haptics.success();

    const toastId = `publish_${tempId}`;
    toast.loading("Posting…", { id: toastId });

    try {
      sessionStorage.removeItem("campusloop_draft_post");
    } catch {}
    const sentDraft = currentDraft(editor?.getText() || "");
    if (!isModal) {
      isSentRef.current = true;
      clearDraft();
    }

    if (isModal) {
      onPublished?.(optimisticPost);
    } else {
      router.push("/feeds");
    }

    fetch("/api/posts", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        body,
        type: postType,
        scope: postScope,
        isAnonymous: anon,
        options: postType === "POLL" ? options : undefined,
        communityId: postCommunityId ?? undefined,
      }),
    })
      .then(async (res) => {
        if (!res.ok) {
          const errData = (await res.json().catch(() => ({}))) as { error?: string };
          throw new Error(errData?.error || "Couldn't post. Try again.");
        }
        const serverPost = (await res.json()) as { id: string; createdAt?: string | Date; status?: string };

        if (serverPost.status === "PENDING_REVIEW") {
          // Held for review (the spam check or the safety filter): not in the feed yet.
          revertOptimisticPost(tempId);
          onPublishConfirmed?.(tempId, null);
          toast.success("Sent for review", {
            id: toastId,
            description: "A moderator checks it first. It goes live once approved.",
          });
          return;
        }

        const confirmed = {
          ...optimisticPost,
          id: serverPost.id,
          createdAt: new Date(serverPost.createdAt || Date.now()),
        };
        confirmOptimisticPost(tempId, confirmed);
        onPublishConfirmed?.(tempId, confirmed);
        trackPostCreate({ content_type: postType === "CONFESSION" ? "confession" : postType === "POLL" ? "poll" : "post", anonymous: anon, feature: "composer" });

        // Only now do we have a real id to link to.
        toast.success(anon ? "Posted anonymously" : "Posted", {
          id: toastId,
          icon: <PostedMark />,
          description: "It's live at the top of your feed.",
          action: {
            label: "View post",
            onClick: () => router.push(`/post/${serverPost.id}`),
          },
        });
      })
      .catch((err) => {
        console.error("Post publishing error:", err);
        revertOptimisticPost(tempId);
        onPublishConfirmed?.(tempId, null);
        // The page has already moved on to the feed: keep the words, and say where they are.
        isSentRef.current = false;
        const isKept = !isModal && !readDraft() && writeDraft(sentDraft);
        toast.error(err instanceof Error ? err.message : "Couldn't post. Check your internet and try again.", {
          id: toastId,
          description: isKept ? "Your post is saved as a draft." : undefined,
          action: isKept ? { label: "Open draft", onClick: () => router.push("/post/new") } : undefined,
        });
      })
      .finally(() => {
        setIsLoading(false);
      });
  }

  function handleOptionChange(index: number, value: string) {
    setPollOptions((prev) => {
      const copy = [...prev];
      copy[index] = value;
      return copy;
    });
  }

  function addPollOption() {
    if (pollOptions.length >= 6) return;
    setPollOptions((prev) => [...prev, ""]);
  }

  function removePollOption(index: number) {
    if (pollOptions.length <= 2) return;
    setPollOptions((prev) => prev.filter((_, i) => i !== index));
  }

  function openFilePicker() {
    fileInputRef.current?.click();
  }

  function openVideoPicker() {
    videoInputRef.current?.click();
  }

  function openDocPicker() {
    docInputRef.current?.click();
  }

  function insertTag(tag: string) {
    editor?.commands.focus();
    editor?.commands.insertContent(`${tag} `);
  }

  function selectPostType(next: PostType) {
    haptics.light();
    setPostType((current) => {
      const resolved = current === next && next !== "NORMAL" ? "NORMAL" : next;
      if (resolved === "CONFESSION") setIsAnonymous(true);
      return resolved;
    });
  }

  // ── Characters left (shown only near the limit) ──
  const remaining = MAX_CHARS - charCount;

  const mediaActions = [
    {
      id: "photo",
      label: "Photo",
      icon: AnimateImage,
      color: "text-brand-text",
      onClick: openFilePicker,
      disabled: isUploadingMedia,
      loading: isUploadingMedia,
    },
    {
      id: "video",
      label: "Video",
      icon: Video,
      color: "text-brand-text",
      onClick: openVideoPicker,
      disabled: isUploadingMedia,
      loading: isUploadingMedia,
    },
    {
      id: "voice",
      label: "Voice note",
      icon: Mic,
      color: "text-brand-text",
      onClick: () => setShowVoiceRecorder(true),
      disabled: isUploadingMedia,
    },
    {
      id: "document",
      label: "PDF or notes",
      icon: FileText,
      color: "text-brand-text",
      onClick: openDocPicker,
      disabled: isUploadingMedia,
      loading: isUploadingMedia,
    },
    {
      id: "gif",
      label: "GIF",
      icon: AnimateZap,
      color: "text-brand-text",
      onClick: () => setShowGifPicker(true),
    },
    {
      id: "sticker",
      label: "Sticker",
      icon: Smile,
      color: "text-brand-text",
      onClick: () => setShowStickerPicker(true),
    },
    {
      id: "format",
      label: "Formatting",
      icon: Type,
      color: cn("hover:bg-surface-muted", showFormatting ? "text-fg" : "text-fg-muted"),
      onClick: () => setShowFormatting((s) => !s),
    },
    ...(allowAnonymous
      ? [
          {
            id: "anon",
            label: anonActive ? "Anonymous on" : "Go anonymous",
            icon: VenetianMask,
            color: cn(
              "hover:bg-brand-hover/10",
              anonActive ? "text-brand-text" : "text-fg-muted hover:text-brand-text"
            ),
            onClick: () => {
              if (!isConfession) {
                haptics.light();
                setIsAnonymous((a) => !a);
              }
            },
            disabled: isConfession,
          },
        ]
      : []),
  ];
  const primaryActions = mediaActions.filter((action) => PRIMARY_ACTION_IDS.includes(action.id));
  const overflowActions = mediaActions.filter((action) => !PRIMARY_ACTION_IDS.includes(action.id));

  function handleAddStory() {
    if (isUploadingMedia || uploadedImages.some((url) => url.startsWith("blob:"))) {
      toast.warning("Wait for the photo upload to finish before adding it to a story.");
      return;
    }

    const params = new URLSearchParams();
    const currentText = (editor?.getText() || "").trim();
    if (currentText) params.set("text", currentText.slice(0, 160));

    const storyImage = uploadedImages.find((url) => url.startsWith("https://"));
    if (storyImage) params.set("media", storyImage);

    const query = params.toString();
    router.push(query ? `/stories/new?${query}` : "/stories/new");
  }

  // ── Rotating writing prompts for the empty box ──
  const campusShort = profile?.institution?.name
    ? getCollegeShortName({ name: profile.institution.name }) || profile.institution.name.split(",")[0]
    : null;
  const [dayPart, setDayPart] = useState<ReturnType<typeof dayPartIST> | null>(null);
  useEffect(() => setDayPart(dayPartIST()), []);
  const prompts = useMemo(
    () =>
      composerPrompts({
        type: postType,
        firstName,
        campus: campusShort,
        dayPart: dayPart ?? "afternoon",
        words,
        versus: isVersus,
      }),
    [postType, firstName, campusShort, dayPart, words, isVersus]
  );
  const [promptIndex, setPromptIndex] = useState(0);
  useEffect(() => setPromptIndex(0), [postType]);
  useEffect(() => {
    if (charCount > 0 || reduceMotion || prompts.length < 2) return;
    const timer = setInterval(() => setPromptIndex((i) => (i + 1) % prompts.length), 3800);
    return () => clearInterval(timer);
  }, [charCount, reduceMotion, prompts.length]);
  const placeholder = prompts[promptIndex % prompts.length];

  const title = lockedCommunityName
    ? `Post to c/${lockedCommunityName}`
    : isConfession
      ? "New confession"
      : postType === "POLL"
        ? "New poll"
        : postType === "QUESTION"
          ? "New question"
          : postType === "MEME"
            ? "New meme"
            : "New post";
  const showCount = remaining <= COUNT_FROM;

  function handleContainerPaste(e: React.ClipboardEvent) {
    const items = Array.from(e.clipboardData?.items || []);
    const imageFiles = items
      .filter((item) => item.type.startsWith("image/"))
      .map((item) => item.getAsFile())
      .filter((f): f is File => f !== null);

    if (imageFiles.length > 0) {
      e.preventDefault();
      handleUploadFiles(imageFiles);
    }
  }

  return (
    <form onSubmit={handleSubmit} onPaste={handleContainerPaste} className="select-none">
      <input
        ref={fileInputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp,image/gif"
        multiple
        className="hidden"
        onChange={handleImageFileChange}
      />
      <input
        ref={videoInputRef}
        type="file"
        accept="video/mp4,video/webm,video/quicktime"
        multiple
        className="hidden"
        onChange={(e) => {
          const files = Array.from(e.target.files || []);
          if (files.length > 0) handleUploadVideos(files);
        }}
      />
      <input
        ref={docInputRef}
        type="file"
        accept="application/pdf,.pdf,.docx,.doc,.zip,.txt"
        multiple
        className="hidden"
        onChange={(e) => {
          const files = Array.from(e.target.files || []);
          if (files.length > 0) handleUploadDocs(files);
        }}
      />

      <div
        className={cn(
          "flex flex-col",
          isModal
            ? "overflow-hidden rounded-xl bg-surface-raised shadow-lg"
            : "min-h-dvh lg:min-h-[calc(100dvh-var(--app-bar-h))] lg:pb-6"
        )}
      >
        {/* ─── Top bar: close, what you're making, draft state ─── */}
        <div
          className={cn(
            "sticky top-0 z-30 flex h-14 shrink-0 items-center gap-1 px-1.5",
            isModal ? "border-b border-border bg-surface-raised" : "bg-bg sm:px-0",
            // The app bar steps aside for this page on phones only.
            !isModal && "lg:top-(--app-bar-h)"
          )}
        >
          <button
            type="button"
            onClick={() => (onCancel ? onCancel() : router.back())}
            className="flex size-11 shrink-0 cursor-pointer items-center justify-center rounded-full text-fg-muted transition-ui hover:bg-surface-muted hover:text-fg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            aria-label={isModal ? "Close" : "Go back"}
          >
            {isModal ? <X className="size-5" aria-hidden /> : <ArrowLeft className="size-5" aria-hidden />}
          </button>
          <h1 className="sticker-caption min-w-0 flex-1 truncate pb-0.5 text-2xl text-fg">
            {title}
          </h1>
          {!isModal && (
            <span aria-live="polite" className="shrink-0 pr-2 text-xs text-fg-subtle">
              {draftSavedAt && hasContent ? "Draft saved" : ""}
            </span>
          )}
        </div>

        {/* ─── The sheet: who's posting, the text, attachments, then the tools at the bottom ─── */}
        <div className={cn("flex min-w-0 flex-1 flex-col", !isModal && "board-sheet")}>
          <div className="flex items-center gap-3 px-4 pt-4">
            <Avatar className={cn("size-10 shrink-0 transition-[filter]", anonActive && "grayscale")}>
              <AvatarImage src={anonActive ? "" : profile?.avatarUrl || ""} alt="" />
              <AvatarFallback className="flex items-center justify-center bg-surface-muted text-xs font-bold text-fg-muted">
                {anonActive ? <VenetianMask className="size-4" aria-hidden /> : initialOf(profile?.displayName, "U")}
              </AvatarFallback>
            </Avatar>
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-semibold text-fg">
                {anonActive
                  ? profile?.anonymousUsername
                    ? `@${profile.anonymousUsername}`
                    : "Anonymous"
                  : profile?.displayName || "Student"}
                {anonActive && <span className="ml-1.5 font-normal text-fg-muted">· name hidden</span>}
              </p>
              <div className="mt-1">
                {isVersus ? (
                  <span className="inline-flex h-9 items-center gap-1.5 rounded-full bg-surface-muted px-3 text-sm font-medium text-fg-muted">
                    <Globe className="size-3.5" aria-hidden />
                    Posting to all colleges
                  </span>
                ) : (
                  <ComposerAudience
                    scope={scope}
                    onScopeChange={setScope}
                    communityId={selectedCommunityId}
                    onCommunityChange={setSelectedCommunityId}
                    campusName={campusShort}
                    lockedCommunityName={lockedCommunityName}
                  />
                )}
              </div>
            </div>
          </div>

          {/* ─── The writing box: big, focused, with a prompt that fits the moment ─── */}
          {/* biome-ignore lint/a11y/noStaticElementInteractions: tapping the empty area just moves the caret into the editor, which stays keyboard reachable */}
          <div
            className={cn("relative", !isModal && "cursor-text")}
            onClick={(e) => {
              if (e.target === e.currentTarget) editor?.commands.focus("end");
            }}
          >
            <MentionSuggestions
              trigger={mentionTrigger}
              onSelect={handleSelectSuggestion}
              onClose={() => setMentionTrigger(null)}
              className="top-12 left-5"
            />
            {charCount === 0 && (
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-x-4 top-3 overflow-hidden text-lg leading-relaxed text-fg-subtle select-none sm:text-xl"
              >
                <AnimatePresence mode="wait" initial={false}>
                  <motion.span
                    key={placeholder}
                    className="block truncate"
                    initial={{ opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -8 }}
                    transition={{ duration: 0.28, ease: [0.16, 1, 0.3, 1] }}
                  >
                    {placeholder}
                  </motion.span>
                </AnimatePresence>
              </div>
            )}
            <EditorContent editor={editor} />
          </div>


          {/* ─── Suggested tags when MEME is selected ─── */}
          {postType === "MEME" && (
            <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar px-4 pt-3 pb-1">
              <span className="text-xs font-medium text-fg-muted shrink-0">Tags</span>
              {["#Hostel", "#Canteen", "#Profs", "#Exams", "#Attendance"].map((tag) => {
                // One tag for every country, so all these posts stay on one hashtag page. Only the label is local.
                const localLabel = tag === "#Hostel" && words.hostel !== "hostel" ? wordLabel(words.hostel) : null;
                return (
                  <Chip
                    key={tag}
                    size="sm"
                    title={localLabel ? `Adds ${tag}` : undefined}
                    onClick={() => {
                      if (editor) {
                        editor.chain().focus().insertContent(` ${tag} `).run();
                      }
                    }}
                  >
                    {localLabel ?? tag}
                  </Chip>
                );
              })}
            </div>
          )}

          {/* ─── Media grid (Images) ─── */}
          {uploadedImages.length > 0 && (
            <div
              className={cn(
                "gap-1.5 px-4 pb-3",
                uploadedImages.length === 1 ? "flex" : "grid grid-cols-3 sm:grid-cols-4"
              )}
            >
              {uploadedImages.map((imgUrl, i) => (
                <div
                  key={`${imgUrl}-${i}`}
                  className={cn(
                    "group relative overflow-hidden rounded-md bg-surface-muted",
                    uploadedImages.length === 1 ? "max-h-[420px] w-full" : "aspect-square"
                  )}
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={imgUrl} alt="Attached" className="size-full object-cover" />
                  <button
                    type="button"
                    onClick={() => handleRemoveImage(i)}
                    className="absolute right-1.5 top-1.5 flex size-9 items-center justify-center rounded-full bg-black/65 text-white transition-colors hover:bg-danger cursor-pointer"
                    aria-label="Remove image"
                  >
                    <X className="size-3" />
                  </button>
                </div>
              ))}
              {isUploadingMedia && (
                <div className="flex aspect-square items-center justify-center rounded-lg border border-dashed border-border bg-surface-muted">
                  <Loader2 className="size-5 animate-spin text-fg-muted" />
                </div>
              )}
            </div>
          )}

          {/* ─── Video Previews ─── */}
          {uploadedVideos.map((vid, idx) => (
            <div key={`vid-prev-${idx}`} className="relative px-4 pb-3">
              <VideoPlayer src={vid.localUrl || vid.remoteUrl || ""} />
              <button
                type="button"
                onClick={() => {
                  if (vid.localUrl && vid.localUrl.startsWith("blob:")) {
                    try {
                      URL.revokeObjectURL(vid.localUrl);
                    } catch {}
                  }
                  setUploadedVideos((prev) => prev.filter((_, i) => i !== idx));
                }}
                className="absolute top-2 right-6 size-9 rounded-full bg-black/75 text-white flex items-center justify-center hover:bg-danger transition-colors cursor-pointer shadow-md"
                title="Remove video"
                aria-label="Remove video"
              >
                <X className="size-4" />
              </button>
            </div>
          ))}

          {/* ─── Audio & Voice Note Previews ─── */}
          {uploadedAudios.map((aud, idx) => (
            <div key={`aud-prev-${idx}`} className="relative px-4 pb-3">
              <AudioPlayer src={aud.url} title={aud.title} />
              <button
                type="button"
                onClick={() => setUploadedAudios((prev) => prev.filter((_, i) => i !== idx))}
                className="absolute top-2 right-6 size-9 rounded-full bg-black/75 text-white flex items-center justify-center hover:bg-danger transition-colors cursor-pointer shadow-md"
                title="Remove audio"
                aria-label="Remove audio"
              >
                <X className="size-4" />
              </button>
            </div>
          ))}

          {/* ─── Document & Study Notes Previews ─── */}
          {uploadedDocs.map((doc, idx) => (
            <div key={`doc-prev-${idx}`} className="relative px-4 pb-3">
              <DocumentCard url={doc.url} name={doc.name} size={doc.size} />
              <button
                type="button"
                onClick={() => setUploadedDocs((prev) => prev.filter((_, i) => i !== idx))}
                className="absolute top-2 right-6 size-9 rounded-full bg-black/75 text-white flex items-center justify-center hover:bg-danger transition-colors cursor-pointer shadow-md"
                title="Remove document"
                aria-label="Remove document"
              >
                <X className="size-4" />
              </button>
            </div>
          ))}

          {/* ─── Live Link & Media Embed Previews ─── */}
          {visibleEmbeds.length > 0 && (
            <div className="mx-4 mb-3">
              <PostEmbedRenderer
                embeds={visibleEmbeds}
                limit={4}
                dismissable
                hasAttachedVideo={hasAttachedVideo}
                onDismiss={(rawUrl) => setDismissedUrls((prev) => [...prev, rawUrl])}
              />
            </div>
          )}

          {/* ─── Poll options ─── */}
          {postType === "POLL" && (
            <PollOptionsEditor
              options={pollOptions}
              onChange={handleOptionChange}
              onAdd={addPollOption}
              onRemove={removePollOption}
              versus={versus}
              onVersusChange={lockedCommunityName ? undefined : setVersus}
            />
          )}

          {/* ─── Optional rich-text toolbar ─── */}
          {showFormatting && (
            <div className="px-4 pb-2">
              <PostComposerToolbar
                editor={editor}
                onOpenGifPicker={() => setShowGifPicker(true)}
                onOpenStickerPicker={() => setShowStickerPicker(true)}
              />
            </div>
          )}

          {/* ─── Trending tags ─── */}
          {charCount > 0 && trendingTags.length > 0 && (
            <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar px-4 py-2">
              <span className="shrink-0 text-xs font-medium text-fg-muted">Trending</span>
              {trendingTags.slice(0, 6).map((item) => (
                <button
                  key={item.tag}
                  type="button"
                  onClick={() => insertTag(item.tag)}
                  title={`${item.category} (${item.formattedCount})`}
                  className="inline-flex h-8 shrink-0 cursor-pointer select-none items-center rounded-full bg-surface-muted px-3 text-xs font-medium text-fg-muted transition-ui hover:bg-surface-sunken hover:text-fg active:scale-95"
                >
                  <span>#</span>
                  <span>{item.tag.replace(/^#/, "")}</span>
                </button>
              ))}
            </div>
          )}

          {/* ─── Anonymity notice ─── */}
          {anonActive && (
            <div className="mx-4 my-2 flex items-center gap-2 rounded-md bg-surface-muted px-3 py-2 text-sm text-fg-muted">
              <VenetianMask className="size-4 shrink-0" aria-hidden />
              {profile?.anonymousUsername ? (
                <span>
                  Posting as <strong className="font-semibold text-fg">@{profile.anonymousUsername}</strong>.
                  Your name stays hidden.
                </span>
              ) : (
                <span>Posting with a random nickname. Your name stays hidden.</span>
              )}
            </div>
          )}

          {error && (
            <div
              role="alert"
              className="mx-4 my-2 flex items-center gap-2 rounded-md bg-danger-subtle p-3 text-sm font-medium text-danger"
            >
              <AlertTriangle className="size-4 shrink-0" aria-hidden />
              <span>{error}</span>
            </div>
          )}

          {/* Fills short pages down to the bottom stack; a tap here also lands in the editor. */}
          {!isModal && (
            <div aria-hidden="true" className="min-h-6 flex-1 cursor-text" onClick={() => editor?.commands.focus("end")} />
          )}

          {/* ─── Bottom stack: post type, tools and Post. Sticks to the bottom and rides above the keyboard. ─── */}
          <div
            className={cn(
              "sticky bottom-0 z-20 border-t border-border pb-[env(safe-area-inset-bottom)]",
              isModal ? "bg-surface-raised" : "rounded-b-[inherit] bg-surface"
            )}
            style={keyboardInset ? { bottom: keyboardInset } : undefined}
          >
            {/* ─── One tap to change what kind of post this is ─── */}
            <fieldset
              className="m-0 flex min-w-0 items-center gap-1.5 overflow-x-auto no-scrollbar border-0 px-3 pt-2 sm:px-4"
              aria-label="Post type"
            >
              {POST_TYPES.filter((t) => allowAnonymous || t.id !== "CONFESSION").map((t) => {
                const active = postType === t.id;
                return (
                  <Chip
                    key={t.id}
                    size="sm"
                    selected={active}
                    aria-pressed={active}
                    onClick={() => selectPostType(t.id)}
                    icon={<t.icon aria-hidden />}
                  >
                    {t.label}
                  </Chip>
                );
              })}
              {!isModal && !lockedCommunityName && (
                <Link
                  href="/events/new"
                  className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full px-3 text-sm font-medium text-fg-muted transition-ui hover:bg-surface-muted hover:text-fg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring pointer-coarse:h-11"
                >
                  <CalendarPlus className="size-4" aria-hidden />
                  Event
                  <ArrowUpRight className="size-3.5" aria-hidden />
                </Link>
              )}
            </fieldset>
            <div className="flex items-center gap-1 px-2 py-2 sm:px-3">
              <div className="flex min-w-0 items-center">
                {primaryActions.map((action) => {
                  const pressed = action.id === "anon" ? anonActive : undefined;
                  return (
                    <button
                      key={action.id}
                      type="button"
                      title={action.label}
                      aria-label={action.id === "anon" ? "Hide my name" : action.label}
                      aria-pressed={pressed}
                      disabled={action.disabled}
                      onClick={action.onClick}
                      className={cn(
                        "flex size-11 shrink-0 cursor-pointer items-center justify-center rounded-full transition-ui hover:bg-surface-muted active:scale-90 disabled:cursor-not-allowed disabled:opacity-40",
                        "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                        action.color,
                        pressed && "bg-brand-subtle"
                      )}
                    >
                      {action.loading ? (
                        <Loader2 className="size-5 animate-spin" aria-hidden />
                      ) : (
                        <action.icon className="size-5" aria-hidden />
                      )}
                    </button>
                  );
                })}
                <ComposerOverflowMenu actions={overflowActions} onAddStory={handleAddStory} />
              </div>

              <div className="ml-auto flex shrink-0 items-center gap-2.5">
                {showCount && (
                <span
                  aria-live="polite"
                  className={cn("text-sm font-semibold tabular-nums", overLimit ? "text-danger" : "text-warning")}
                >
                  {remaining}
                  <span className="sr-only"> characters left</span>
                </span>
              )}
              <Button
                  type="submit"
                  disabled={!canPost}
                  loading={isLoading}
                  aria-label={anonActive ? "Post anonymously" : undefined}
                  className="min-w-[5.5rem] px-5"
                >
                  {anonActive && !isLoading && <VenetianMask className="size-4" aria-hidden />}
                  Post
                </Button>
              </div>
            </div>
          </div>
        </div>
      </div>

      <GifPickerModal
        isOpen={showGifPicker}
        onClose={() => setShowGifPicker(false)}
        onSelectGif={(url) => setUploadedImages((prev) => [...prev, url])}
      />

      <StickerPickerModal
        isOpen={showStickerPicker}
        onClose={() => setShowStickerPicker(false)}
        onSelectSticker={(sticker) => setUploadedImages((prev) => [...prev, sticker.url])}
      />

      <VoiceRecorderModal
        isOpen={showVoiceRecorder}
        onClose={() => setShowVoiceRecorder(false)}
        onAudioRecorded={handleAudioRecorded}
      />
    </form>
  );
}

/** Toast mark for a published post: a check that pops in once (static with reduced motion). */
function PostedMark() {
  return (
    <span className="sticker-pop flex size-5 items-center justify-center rounded-full bg-success text-success-fg [--pop-from:-8deg] motion-reduce:animate-none">
      <Check className="size-3.5" strokeWidth={3} aria-hidden />
    </span>
  );
}

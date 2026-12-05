"use client";

import { EditorContent, useEditor } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import {
  AlertTriangle,
  ArrowLeft,
  BarChart3,
  Check,
  ChevronDown,
  FileText,
  Globe,
  HelpCircle,
  Laugh,
  Loader2,
  Mic,
  School,
  Smile,
  Type,
  Users,
  VenetianMask,
  Video,
  X,
} from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import useSWR from "swr";
import { PostEmbedRenderer } from "@/components/embeds/post-embed-renderer";
import { AudioPlayer } from "@/components/media/audio-player";
import { DocumentCard } from "@/components/media/document-card";
import { VideoPlayer } from "@/components/media/video-player";
import { VoiceRecorderModal } from "@/components/media/voice-recorder-modal";
import { CommunityFeedSelector } from "@/components/post/community-feed-selector";
import { ComposerOverflowMenu } from "@/components/post/composer-overflow-menu";
import { PollOptionsEditor } from "@/components/post/poll-options-editor";
import { PostComposerToolbar } from "@/components/post/post-composer-toolbar";
import { AnimateImage, AnimateZap } from "@/components/ui/animated-icon";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Chip } from "@/components/ui/chip";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { GifPickerModal } from "@/components/ui/gif-picker-modal";
import {
  detectMentionTrigger,
  MentionSuggestions,
  type TriggerContext,
} from "@/components/ui/mention-autocomplete";
import { StickerPickerModal } from "@/components/ui/sticker-picker-modal";
import { QuestionSticker } from "@/components/ui/stickers";
import { useTrust } from "@/components/trust/trust-provider";
import { useCommunities } from "@/hooks/use-communities";
import type { FeedPost } from "@/hooks/use-feed";
import { useProfile } from "@/hooks/use-profile";
import { trackPostCreate } from "@/lib/analytics/ga4";
import { fetcher } from "@/lib/api";
import { extractEmbedsFromText } from "@/lib/embeds";
import { confirmOptimisticPost, optimisticAddPost, revertOptimisticPost } from "@/lib/feed-mutations";
import { haptics } from "@/lib/haptics";
import { sounds } from "@/lib/sounds";
import type { TrendingHashtag } from "@/lib/trending-hashtags";
import { uploadImageToImgBB, uploadMediaFile } from "@/lib/upload";
import { cn, initialOf } from "@/lib/utils";

export type PostType = "NORMAL" | "MEME" | "CONFESSION" | "POLL" | "QUESTION";

const MAX_CHARS = 2000;

const POST_TYPES: { id: PostType; label: string; icon: React.ElementType; accent: string }[] = [
  { id: "NORMAL", label: "Post", icon: Type, accent: "text-fg-muted" },
  { id: "MEME", label: "Meme", icon: Laugh, accent: "text-fg-muted" },
  { id: "POLL", label: "Poll", icon: BarChart3, accent: "text-fg-muted" },
  { id: "QUESTION", label: "Question", icon: HelpCircle, accent: "text-fg-muted" },
  { id: "CONFESSION", label: "Confession", icon: VenetianMask, accent: "text-fg-muted" },
];

// Shown directly in the action bar; everything else lives under "More".
const PRIMARY_ACTION_IDS = ["photo", "video", "gif", "anon"];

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
  const [isAnonymous, setIsAnonymous] = useState(false);
  const [charCount, setCharCount] = useState(0);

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

  const { data: trendingHashtagsData } = useSWR<{ trending: TrendingHashtag[] }>(
    "/api/hashtags/trending?limit=14",
    fetcher,
    { dedupingInterval: 30000 }
  );
  const trendingTags = trendingHashtagsData?.trending || [];

  const firstName = profile?.displayName?.split(" ")[0];
  const [mentionTrigger, setMentionTrigger] = useState<TriggerContext | null>(null);

  const selectedCommunityObj = useMemo(() => {
    if (!selectedCommunityId || selectedCommunityId === "NONE") return null;
    return communities.find((c) => c.id === selectedCommunityId) || null;
  }, [communities, selectedCommunityId]);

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
    content: initialContent || "",
    editorProps: {
      attributes: {
        class: cn(
          "w-full outline-none prose prose-lg dark:prose-invert max-w-none",
          "px-5 py-4 text-[17px] leading-relaxed",
          isModal ? "min-h-[120px]" : "min-h-[180px] sm:min-h-[220px]"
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

  useEffect(() => {
    if (!editor) return;
    const searchParamText =
      typeof window !== "undefined" ? new URLSearchParams(window.location.search).get("text") : null;
    let sessionDraft: string | null = null;
    try {
      sessionDraft = typeof window !== "undefined" ? sessionStorage.getItem("campusloop_draft_post") : null;
    } catch {}

    const textToRestore = initialContent || searchParamText || sessionDraft;
    if (textToRestore && !editor.getText().trim()) {
      editor.commands.setContent(textToRestore);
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
  }, [editor, initialContent]);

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
    if (postType === "POLL") {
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
      scope,
      isAnonymous: anon,
      pseudonym: anon ? profile?.anonymousUsername || "Anonymous Student" : null,
      title: null,
      status: "PUBLISHED",
      riskScore: 0,
      isEdited: false,
      isSeeded: false,
      repostOfId: null,
      repostComment: null,
      communityId: selectedCommunityId !== "NONE" ? selectedCommunityId : null,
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
        scope,
        isAnonymous: anon,
        options: postType === "POLL" ? options : undefined,
        communityId: selectedCommunityId !== "NONE" ? selectedCommunityId : undefined,
      }),
    })
      .then(async (res) => {
        if (!res.ok) {
          const errData = (await res.json().catch(() => ({}))) as { error?: string };
          throw new Error(errData?.error || "Couldn't post. Try again.");
        }
        const serverPost = (await res.json()) as { id: string; createdAt?: string | Date; status?: string };

        if (serverPost.status === "PENDING_REVIEW") {
          // Held for review (a member's first posts, or the safety filter): not in the feed yet.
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
        toast.success("Posted", {
          id: toastId,
          description: "+5 LP earned · it's live at the top of your feed",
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
        toast.error(
          err instanceof Error ? err.message : "Couldn't post. Check your internet and try again.",
          { id: toastId }
        );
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

  // ── Circular character meter (Twitter-style ring) ──
  const ringRadius = 9;
  const ringCircumference = 2 * Math.PI * ringRadius;
  const ringProgress = Math.min(charCount / MAX_CHARS, 1);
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
      color: cn("hover:bg-muted", showFormatting ? "text-foreground" : "text-muted-foreground"),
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
              anonActive ? "text-brand-text" : "text-muted-foreground hover:text-brand-text"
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
          "flex flex-col bg-background",
          isModal ? "rounded-xl overflow-hidden bg-surface-raised shadow-lg" : "min-h-dvh"
        )}
      >
        {/* ─── Sticky top bar (Twitter / X minimalist style) ─── */}
        <div className="sticky top-0 z-30 flex items-center justify-between gap-3 border-b border-border bg-bg px-4 py-2.5">
          <button
            type="button"
            onClick={() => (onCancel ? onCancel() : router.back())}
            className="flex size-11 items-center justify-center rounded-full text-fg-muted transition-ui hover:bg-surface-muted hover:text-fg cursor-pointer"
            aria-label="Cancel and go back"
          >
            {isModal ? <X className="size-5" aria-hidden /> : <ArrowLeft className="size-5" aria-hidden />}
          </button>

          <h1 className="flex-1 text-center font-sans text-base font-semibold text-fg truncate">
            {lockedCommunityName
              ? `Post to c/${lockedCommunityName}`
              : selectedCommunityObj
                ? `Post in c/${
                    selectedCommunityObj.slug ||
                    selectedCommunityObj.name
                      .toLowerCase()
                      .replace(/[^\w\s-]/g, "")
                      .replace(/\s+/g, "-")
                  }`
                : isConfession
                  ? "New confession"
                  : postType === "POLL"
                    ? "New poll"
                    : postType === "QUESTION"
                      ? "New question"
                      : postType === "MEME"
                        ? "New meme"
                        : "New post"}
          </h1>

          <div className="flex items-center gap-2">
            <Button type="submit" size="sm" disabled={!canPost} loading={isLoading}>
              {isConfession ? "Post anonymously" : "Post"}
            </Button>
          </div>
        </div>

        {/* ─── Post type segmented chips ─── */}
        <fieldset
          className="m-0 flex min-w-0 items-center gap-1.5 overflow-x-auto no-scrollbar border-0 px-4 pt-3"
          aria-label="Post type"
        >
          {POST_TYPES.filter((t) => allowAnonymous || t.id !== "CONFESSION").map((t) => {
            const active = postType === t.id;
            return (
              <Chip
                key={t.id}
                size="sm"
                selected={active}
                onClick={() => selectPostType(t.id)}
                icon={<t.icon aria-hidden />}
              >
                {t.label}
              </Chip>
            );
          })}
        </fieldset>

        {/* ─── Identity + audience row (Twitter style) ─── */}
        <div className="flex items-start gap-3 px-4 pt-4">
          <Avatar
            className={cn(
              "size-11 shrink-0 border-2 transition-colors",
              anonActive ? "border-border grayscale" : "border-border"
            )}
          >
            <AvatarImage src={anonActive ? "" : profile?.avatarUrl || ""} />
            <AvatarFallback className="text-xs font-bold flex items-center justify-center">
              {anonActive ? (
                <VenetianMask className="size-4 text-fg-muted" aria-hidden />
              ) : (
                initialOf(profile?.displayName, "U")
              )}
            </AvatarFallback>
          </Avatar>

          <div className="min-w-0 flex-1 pt-0.5">
            <p className="truncate text-[15px] font-semibold text-fg">
              {anonActive
                ? profile?.anonymousUsername
                  ? `@${profile.anonymousUsername}`
                  : "Anonymous"
                : profile?.displayName || "Student"}
            </p>

            <div className="mt-1.5 flex flex-wrap items-center gap-2">
              {lockedCommunityName ? (
                <span className="inline-flex items-center gap-1 rounded-full bg-surface-muted px-2.5 py-1 text-xs font-medium text-fg-muted">
                  <Users className="size-3.5" aria-hidden /> c/{lockedCommunityName}
                </span>
              ) : (
                <>
                  <DropdownMenu>
                    <DropdownMenuTrigger className="relative flex h-9 cursor-pointer items-center gap-1 rounded-full after:absolute after:inset-x-0 after:-inset-y-1 after:content-[''] bg-brand-subtle px-3 text-xs font-semibold text-brand-text transition-ui hover:bg-brand hover:text-brand-fg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                      {scope === "GLOBAL" ? (
                        <Globe className="size-3.5" aria-hidden />
                      ) : (
                        <School className="size-3.5" aria-hidden />
                      )}
                      {scope === "GLOBAL" ? "All colleges" : "My college"}
                      <ChevronDown className="size-3.5" aria-hidden />
                    </DropdownMenuTrigger>
                    <DropdownMenuContent className="w-60">
                      {[
                        {
                          id: "GLOBAL" as const,
                          icon: Globe,
                          label: "All colleges",
                          desc: "Anyone on CampusLoop",
                        },
                        {
                          id: "CAMPUS" as const,
                          icon: School,
                          label: "My college",
                          desc: profile?.institution?.name?.split(",")[0] || "Only your college",
                        },
                      ].map((opt) => (
                        <DropdownMenuItem key={opt.id} onClick={() => setScope(opt.id)}>
                          <opt.icon aria-hidden />
                          <span className="min-w-0 flex-1">
                            <span className="block truncate font-medium">{opt.label}</span>
                            <span className="block truncate text-xs text-fg-muted">{opt.desc}</span>
                          </span>
                          {scope === opt.id && <Check aria-hidden />}
                        </DropdownMenuItem>
                      ))}
                    </DropdownMenuContent>
                  </DropdownMenu>

                  <CommunityFeedSelector
                    selectedCommunityId={selectedCommunityId}
                    onSelectCommunity={(commId) => setSelectedCommunityId(commId)}
                    lockedCommunityName={lockedCommunityName}
                  />
                </>
              )}

              {anonActive && (
                <span className="inline-flex items-center gap-1 rounded-full bg-surface-muted px-2.5 py-1 text-xs font-medium text-fg-muted">
                  <VenetianMask className="size-3.5" aria-hidden /> Anonymous
                </span>
              )}
            </div>
          </div>
        </div>

        {/* ─── Editor in a question box: the violet strip says what you're writing ─── */}
        <QuestionSticker
          variant="flat"
          className="mx-4 mt-4"
          prompt={
            isConfession
              ? "Confess anonymously"
              : postType === "MEME"
                ? "Drop a meme"
                : postType === "QUESTION"
                  ? "Ask your campus"
                  : postType === "POLL"
                    ? "Ask a poll question"
                    : `What's happening${firstName ? `, ${firstName}` : ""}?`
          }
        >
          <div className="relative -m-4">
            <MentionSuggestions
              trigger={mentionTrigger}
              onSelect={handleSelectSuggestion}
              onClose={() => setMentionTrigger(null)}
              className="top-12 left-5"
            />
            {charCount === 0 && (
              <span className="pointer-events-none absolute left-5 top-4 text-[17px] text-fg-subtle select-none">
                {isConfession
                  ? "Your name won't be shown."
                  : postType === "MEME"
                    ? "Add a caption, then a photo"
                    : postType === "QUESTION"
                      ? "Type your question"
                      : postType === "POLL"
                        ? "Type the question people vote on"
                        : "Write something"}
              </span>
            )}
            <EditorContent editor={editor} />
          </div>
        </QuestionSticker>

        {/* ─── Suggested tags when MEME is selected ─── */}
        {postType === "MEME" && (
          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar px-4 pt-3 pb-1">
            <span className="text-xs font-medium text-fg-muted shrink-0">Tags</span>
            {["#Hostel", "#Canteen", "#Profs", "#Exams", "#Attendance"].map((tag) => (
              <Chip
                key={tag}
                size="sm"
                onClick={() => {
                  if (editor) {
                    editor.chain().focus().insertContent(` ${tag} `).run();
                  }
                }}
              >
                {tag}
              </Chip>
            ))}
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
                  "group relative overflow-hidden rounded-2xl border border-border bg-muted",
                  uploadedImages.length === 1 ? "max-h-[420px] w-full" : "aspect-square"
                )}
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={imgUrl} alt="Attached" className="size-full object-cover" />
                <button
                  type="button"
                  onClick={() => handleRemoveImage(i)}
                  className="absolute right-1.5 top-1.5 flex size-9 items-center justify-center rounded-full bg-black/65 text-white transition-colors hover:bg-destructive cursor-pointer"
                  aria-label="Remove image"
                >
                  <X className="size-3" />
                </button>
              </div>
            ))}
            {isUploadingMedia && (
              <div className="flex aspect-square items-center justify-center rounded-2xl border border-dashed border-border bg-muted/40">
                <Loader2 className="size-5 animate-spin text-muted-foreground" />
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
              className="absolute top-2 right-6 size-9 rounded-full bg-black/75 text-white flex items-center justify-center hover:bg-destructive transition-colors cursor-pointer shadow-md"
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
              className="absolute top-2 right-6 size-9 rounded-full bg-black/75 text-white flex items-center justify-center hover:bg-destructive transition-colors cursor-pointer shadow-md"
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
              className="absolute top-2 right-6 size-9 rounded-full bg-black/75 text-white flex items-center justify-center hover:bg-destructive transition-colors cursor-pointer shadow-md"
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

        {/* ─── Sticky bottom action bar (Twitter style) ─── */}
        <div className="sticky bottom-0 z-20 flex items-center justify-between gap-1 border-t border-border bg-bg px-3 py-2">
          <div className="flex items-center gap-0.5">
            {primaryActions.map((action) => (
              <button
                key={action.id}
                type="button"
                title={action.label}
                aria-label={action.label}
                disabled={action.disabled}
                onClick={action.onClick}
                className={cn(
                  "flex size-11 cursor-pointer items-center justify-center rounded-full transition-ui hover:bg-surface-muted active:scale-90 disabled:cursor-not-allowed disabled:opacity-40",
                  action.color
                )}
              >
                {action.loading ? (
                  <Loader2 className="size-5 animate-spin" />
                ) : (
                  <action.icon className="size-5" />
                )}
              </button>
            ))}
            <ComposerOverflowMenu actions={overflowActions} onAddStory={handleAddStory} />
          </div>

          <div className="flex items-center gap-2">
            {charCount > 0 && (
              <div className="flex items-center gap-1.5">
                {remaining <= 200 && (
                  <span
                    className={cn(
                      "text-xs font-semibold tabular-nums",
                      overLimit ? "text-destructive" : "text-muted-foreground"
                    )}
                  >
                    {remaining}
                  </span>
                )}
                <svg width="24" height="24" viewBox="0 0 24 24" className="-rotate-90" aria-hidden="true">
                  <circle
                    cx="12"
                    cy="12"
                    r={ringRadius}
                    fill="none"
                    strokeWidth="2.5"
                    className="stroke-surface-sunken"
                  />
                  <circle
                    cx="12"
                    cy="12"
                    r={ringRadius}
                    fill="none"
                    strokeWidth="2.5"
                    strokeLinecap="round"
                    strokeDasharray={ringCircumference}
                    strokeDashoffset={ringCircumference * (1 - ringProgress)}
                    className={cn(
                      "transition-colors duration-200",
                      overLimit ? "stroke-destructive" : remaining <= 200 ? "stroke-warning" : "stroke-brand"
                    )}
                  />
                </svg>
              </div>
            )}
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

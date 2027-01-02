"use client";

import { Check, Copy, Download, MessageCircle, Share2, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import type { FeedPost } from "@/lib/feed/feed-post";
import { useProfile } from "@/features/session/hooks/use-profile";
import { trackShare } from "@/lib/browser/ga4";
import { hidesAuthor } from "@/lib/content/confession-privacy";
import { cleanSnippet } from "@/lib/utils";
import { OverlayPortal } from "@/ui/overlay-portal";

interface ShareStoryModalProps {
  post: FeedPost;
  isOpen: boolean;
  onClose: () => void;
}

// Canvas colours come from the live semantic tokens so the exported story
// matches the app theme. `accent` is the text token that stays legible on `stops`.
const THEMES = [
  { id: "dark", name: "Campus Dark", stops: ["--fg", "--fg", "--fg-muted"], accent: "--bg" },
  { id: "purple", name: "Campus Vibe", stops: ["--brand", "--brand", "--brand-hover"], accent: "--brand-fg" },
  { id: "pink", name: "Confession Tea", stops: ["--crush", "--crush", "--crush-text"], accent: "--crush-fg" },
  { id: "cyan", name: "Cyber Campus", stops: ["--reward", "--reward", "--reward-text"], accent: "--reward-fg" },
];

const token = (name: string) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();

const isShareCancelled = (err: unknown) => err instanceof DOMException && err.name === "AbortError";

export function ShareStoryModal({ post, isOpen, onClose }: ShareStoryModalProps) {
  const [selectedTheme, setSelectedTheme] = useState(THEMES[0]);
  const [copied, setCopied] = useState(false);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const { profile } = useProfile();
  // The sharer's username rides along, so a friend who joins from this link counts as their invite.
  const refQuery = profile?.username ? `?ref=${encodeURIComponent(profile.username)}` : "";
  const origin = typeof window !== "undefined" ? window.location.origin : "https://campusloop.space";
  const postUrl = `${origin}/post/${post.id}${refQuery}`;

  // An anonymous post never carries a name or handle onto the exported image.
  const authorLine = hidesAuthor(post) ? "Anonymous student" : `@${post.author?.username || "student"}`;

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isOpen, onClose]);

  function handleShareWhatsApp() {
    let text = "";
    const cleanBody = cleanSnippet(post.body, 120);
    if (post.type === "CONFESSION") {
      text = `Anonymous Confession on CampusLoop:\n"${cleanBody}"\n\nRead full tea at: ${postUrl}`;
    } else if (post.type === "POLL") {
      text = `Campus Poll on CampusLoop:\n"${cleanBody}"\n\nCast your vote at: ${postUrl}`;
    } else {
      text = `Campus Discussion on CampusLoop:\n"${cleanBody}"\n\nJoin the discussion at: ${postUrl}`;
    }

    const waUrl = `https://api.whatsapp.com/send?text=${encodeURIComponent(text)}`;
    window.open(waUrl, "_blank");
    trackShare("whatsapp", "post", post.id);
    toast.success("Opening WhatsApp share!");
  }

  async function handleNativeShare() {
    if (!canvasRef.current || typeof window === "undefined" || !navigator.share) {
      handleCopyLink();
      return;
    }

    try {
      // Try sharing canvas image file if navigator.canShare supports files
      canvasRef.current.toBlob(async (blob) => {
        if (blob) {
          const file = new File([blob], `campusloop-story-${post.id}.png`, { type: "image/png" });
          if (navigator.canShare?.({ files: [file] })) {
            try {
              await navigator.share({
                title: "CampusLoop Story",
                text: `Check out this campus story: ${postUrl}`,
                files: [file],
              });
              trackShare("native_image", "post", post.id);
              return;
            } catch (err) {
              // Closing the phone's share sheet is a "no", not a reason to open it again.
              if (isShareCancelled(err)) return;
            }
          }
        }

        // Fallback text share
        try {
          await navigator.share({
            title: "CampusLoop",
            text: `Check out this campus post on CampusLoop: "${cleanSnippet(post.body, 100)}"`,
            url: postUrl,
          });
          trackShare("native", "post", post.id);
        } catch (err) {
          if (!isShareCancelled(err)) void handleCopyLink();
        }
      }, "image/png");
    } catch {
      handleCopyLink();
    }
  }

  async function handleCopyLink() {
    try {
      await navigator.clipboard.writeText(postUrl);
    } catch {
      toast.error("Couldn't copy the link. Copy it from the address bar.");
      return;
    }
    trackShare("copy_link", "post", post.id);
    setCopied(true);
    toast.success("Link copied to clipboard!");
    setTimeout(() => setCopied(false), 2000);
  }

  // Draw 9:16 Story Card on HTML Canvas
  useEffect(() => {
    if (!isOpen || !canvasRef.current) return;

    const canvas = canvasRef.current;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    // Draw with the app's own typeface instead of the browser default.
    const family = getComputedStyle(document.body).fontFamily || "sans-serif";

    // 9:16 aspect ratio dimensions (1080 x 1920)
    canvas.width = 1080;
    canvas.height = 1920;

    // 1. Draw Background Gradient
    const gradient = ctx.createLinearGradient(0, 0, 1080, 1920);
    selectedTheme.stops.forEach((name, i) => {
      gradient.addColorStop(i / (selectedTheme.stops.length - 1), token(name));
    });
    const onTheme = token(selectedTheme.accent);

    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, 1080, 1920);

    // 2. Draw Top Branding
    ctx.fillStyle = onTheme;
    ctx.font = `bold 52px ${family}`;
    ctx.fillText("CampusLoop", 120, 160);

    ctx.globalAlpha = 0.7;
    ctx.font = `34px ${family}`;
    ctx.fillText("VERIFIED STUDENT NETWORK", 120, 215);
    ctx.globalAlpha = 1;

    // 3. Draw Center Card Container
    const cardX = 90;
    const cardY = 340;
    const cardWidth = 900;
    const cardHeight = 1180;
    const radius = 48;

    ctx.save();
    ctx.globalAlpha = 0.92;
    ctx.fillStyle = token("--surface");
    ctx.strokeStyle = token("--border");
    ctx.lineWidth = 4;

    ctx.beginPath();
    ctx.roundRect(cardX, cardY, cardWidth, cardHeight, radius);
    ctx.fill();
    ctx.stroke();
    ctx.restore();

    // 4. Draw Post Type Tag / Institution
    ctx.fillStyle = token("--brand-text");
    ctx.font = `bold 32px ${family}`;
    const postTypeBadge =
      post.type === "CONFESSION"
        ? "ANONYMOUS CONFESSION"
        : post.type === "POLL"
          ? "CAMPUS POLL"
          : "CAMPUS PULSE";
    ctx.fillText(postTypeBadge, 140, 420);

    ctx.fillStyle = token("--fg-muted");
    ctx.font = `28px ${family}`;
    ctx.fillText(post.institution?.name || "Verified Campus", 140, 465);

    // 5. Draw Author Handle
    ctx.fillStyle = token("--fg");
    ctx.font = `bold 42px ${family}`;
    ctx.fillText(authorLine, 140, 560);

    // 6. Draw Post Body Text (Wrapped lines)
    ctx.fillStyle = token("--fg");
    ctx.font = `38px ${family}`;
    const words = post.body.split(" ");
    let line = "";
    let y = 650;
    const lineHeight = 56;
    const maxWidth = 800;

    for (let n = 0; n < words.length; n++) {
      const testLine = `${line + words[n]} `;
      const metrics = ctx.measureText(testLine);
      const testWidth = metrics.width;
      if (testWidth > maxWidth && n > 0) {
        ctx.fillText(line, 140, y);
        line = `${words[n]} `;
        y += lineHeight;
        if (y > 1320) {
          ctx.fillText("...", 140, y);
          break;
        }
      } else {
        line = testLine;
      }
    }
    if (y <= 1320) {
      ctx.fillText(line, 140, y);
    }

    // 7. Draw Footer Call to Action
    ctx.fillStyle = onTheme;
    ctx.font = `bold 44px ${family}`;
    ctx.fillText("Join the tea on CampusLoop", 120, 1680);

    ctx.fillStyle = "rgba(255, 255, 255, 0.8)";
    ctx.font = `34px ${family}`;
    ctx.fillText("campusloop.space", 120, 1735);
  }, [isOpen, post, selectedTheme, authorLine]);

  function handleDownloadStoryImage() {
    if (!canvasRef.current) return;
    const image = canvasRef.current.toDataURL("image/png");
    const link = document.createElement("a");
    link.href = image;
    link.download = `campusloop-story-${post.id}.png`;
    link.click();
    toast.success("Story card image downloaded! Upload it to Instagram Story");
  }

  if (!isOpen) return null;

  return (
    <OverlayPortal>
      <div className="fixed inset-0 z-(--z-modal) flex items-center justify-center bg-overlay p-4 animate-in fade-in duration-200"
        onClick={(e) => {
          e.stopPropagation();
          if (e.target === e.currentTarget) onClose();
        }}
      >
        <div role="dialog" aria-modal="true" aria-label="Share this post" className="w-full max-w-lg rounded-lg border border-border bg-bg p-5 shadow-2xl space-y-4 max-h-[90vh] overflow-y-auto no-scrollbar">
          <div className="flex items-center justify-between pb-1 border-b border-border">
            <h3 className="text-sm font-bold text-fg flex items-center gap-2 tracking-tight">
              <Share2 className="h-4 w-4 text-brand-text" /> Share & Story Generator
            </h3>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close"
              className="-my-2 -mr-2 size-11 rounded-lg hover:bg-surface-muted flex items-center justify-center text-fg-muted hover:text-fg transition-colors cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          {/* Theme Picker */}
          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-fg-muted">Select Story Aesthetic</label>
            <div className="grid grid-cols-4 gap-2">
              {THEMES.map((theme) => (
                <button
                  key={theme.id}
                  onClick={() => setSelectedTheme(theme)}
                  className={`py-1.5 px-1 rounded-md text-[11px] font-semibold border transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-bg ${
                    selectedTheme.id === theme.id
                      ? "border-brand bg-brand-subtle text-brand-text"
                      : "border-border bg-surface-muted text-fg-muted hover:text-fg"
                  }`}
                >
                  {theme.name}
                </button>
              ))}
            </div>
          </div>

          {/* 9:16 Story Card Preview Canvas */}
          <div className="flex flex-col items-center justify-center rounded-xl border border-border bg-surface-muted p-3 space-y-2">
            <p className="text-[10px] font-semibold text-fg-muted">9:16 Instagram Story Card</p>
            <canvas
              ref={canvasRef}
              className="w-44 h-76 rounded-md shadow-lg object-contain"
            />
          </div>

          {/* Action Buttons */}
          <div className="grid grid-cols-2 gap-2.5 pt-1">
            <button
              onClick={handleShareWhatsApp}
              className="py-2.5 min-h-[44px] rounded-md bg-success text-success-fg text-xs font-semibold hover:bg-success/90 active:scale-95 transition-colors cursor-pointer flex items-center justify-center gap-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-bg"
            >
              <MessageCircle className="h-4 w-4" /> WhatsApp
            </button>

            <button
              onClick={handleNativeShare}
              className="py-2.5 min-h-[44px] rounded-md bg-brand text-brand-fg text-xs font-semibold hover:bg-brand-hover active:scale-95 transition-colors cursor-pointer flex items-center justify-center gap-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-bg"
            >
              <Share2 className="h-4 w-4" /> Share via Apps
            </button>
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <button
              onClick={handleDownloadStoryImage}
              className="py-2.5 min-h-[40px] rounded-md border border-border bg-surface text-fg text-xs font-semibold hover:bg-surface-muted active:scale-95 transition-colors cursor-pointer flex items-center justify-center gap-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-bg"
            >
              <Download className="h-4 w-4" /> Save Image
            </button>

            <button
              onClick={handleCopyLink}
              className="py-2.5 min-h-[40px] rounded-md border border-border bg-surface text-fg text-xs font-semibold hover:bg-surface-muted active:scale-95 transition-colors cursor-pointer flex items-center justify-center gap-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-bg"
            >
              {copied ? <Check className="h-3.5 w-3.5 text-success" /> : <Copy className="h-3.5 w-3.5" />}
              {copied ? "Copied!" : "Copy Link"}
            </button>
          </div>
        </div>
      </div>
    </OverlayPortal>
  );
}

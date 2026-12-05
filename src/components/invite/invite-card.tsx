"use client";

import { Camera, Check, Copy, MessageCircle, QrCode, Share2, Trophy } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { toast } from "sonner";
import { BrandedQrModal } from "@/components/common/branded-qr-modal";
import { Button } from "@/components/ui/button";
import { LP_ACTION_REWARDS } from "@/constants/gamification";
import { trackShare } from "@/lib/analytics/ga4";
import { cn } from "@/lib/utils";
import { buildInviteStoryImage } from "./story-image";
import { useInviteLink } from "./use-invite-link";

const REWARD = LP_ACTION_REWARDS.REFERRAL_SIGNUP;
const VERIFIED_BONUS = LP_ACTION_REWARDS.REFERRAL_VERIFIED_BONUS;

/**
 * The signed-in student's personal invite link, with one-tap ways to send it.
 * `invites` overrides the cached profile count, so a page that loaded a fresh
 * count (the leaderboard) shows the same number everywhere.
 */
export function InviteCard({
  className,
  invites: invitesOverride,
  flat = false,
}: {
  className?: string;
  invites?: number;
  /** On the Top inviters page: no card frame, and no link back to the page you are on. */
  flat?: boolean;
}) {
  const { profile, link, message, copied, copy, share } = useInviteLink();
  const [qrOpen, setQrOpen] = useState(false);
  const [makingStory, setMakingStory] = useState(false);

  if (!profile?.username || !link) return null;

  const invites = invitesOverride ?? profile.referralCount ?? 0;
  const college = profile.institution?.name?.split(",")[0]?.trim() ?? null;

  /** Instagram has no web share link for stories, so we share an image and copy the link for its link sticker. */
  async function shareStory() {
    if (!profile || !link) return;
    setMakingStory(true);
    try {
      const blob = await buildInviteStoryImage({ name: profile.displayName, college, link });
      if (!blob) throw new Error("no image");
      const file = new File([blob], "campusloop-invite.png", { type: "image/png" });
      await navigator.clipboard?.writeText(link).catch(() => undefined);
      if (typeof navigator.canShare === "function" && navigator.canShare({ files: [file] })) {
        await navigator.share({ files: [file] });
        toast.success("Link copied. Add it to your story with the link sticker.");
      } else {
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = "campusloop-invite.png";
        a.click();
        URL.revokeObjectURL(url);
        toast.success("Image saved and link copied. Post the image to your story and add the link sticker.");
      }
      trackShare("instagram_story", "invite", profile.username);
    } catch {
      // The student closed the share sheet.
    } finally {
      setMakingStory(false);
    }
  }

  return (
    <section
      className={cn("space-y-3", !flat && "rounded-lg border border-border bg-surface p-4", className)}
      aria-labelledby="invite-title"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="space-y-1">
          <h2 id="invite-title" className="text-lg text-fg">
            Invite your friends
          </h2>
          <p className="text-sm text-fg-muted">
            When a friend signs up with your link, you both get{" "}
            <span className="font-semibold text-reward-text">+{REWARD} LP</span>. You get{" "}
            <span className="font-semibold text-reward-text">+{VERIFIED_BONUS} LP</span> more when they verify as a
            student.
          </p>
        </div>
        <p className="shrink-0 text-right">
          <span className="block text-2xl font-bold tabular-nums text-fg">{invites}</span>
          <span className="text-xs text-fg-muted">{invites === 1 ? "friend joined" : "friends joined"}</span>
        </p>
      </div>

      <button
        type="button"
        onClick={copy}
        className={cn(
          "flex w-full items-center justify-between gap-3 rounded-md border border-border",
          "bg-surface-muted px-3 py-2.5 text-left"
        )}
        aria-label="Copy your invite link"
      >
        <span className="min-w-0 truncate text-sm font-medium text-fg">{link.replace("https://", "")}</span>
        {copied ? (
          <Check className="size-4 shrink-0 text-success" aria-hidden />
        ) : (
          <Copy className="size-4 shrink-0 text-fg-muted" aria-hidden />
        )}
      </button>

      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
        <Button asChild variant="success" className="col-span-2 sm:col-span-1">
          <a
            href={`https://wa.me/?text=${encodeURIComponent(message)}`}
            target="_blank"
            rel="noopener noreferrer"
            onClick={() => trackShare("whatsapp", "invite", profile.username)}
          >
            <MessageCircle aria-hidden /> WhatsApp
          </a>
        </Button>
        <Button variant="secondary" onClick={shareStory} loading={makingStory}>
          {!makingStory && <Camera aria-hidden />} Insta story
        </Button>
        <Button variant="secondary" onClick={copy}>
          {copied ? <Check aria-hidden /> : <Copy aria-hidden />} Copy link
        </Button>
      </div>

      <div className="flex flex-wrap gap-2">
        <Button variant="ghost" size="sm" onClick={share}>
          <Share2 aria-hidden /> More apps
        </Button>
        <Button variant="ghost" size="sm" onClick={() => setQrOpen(true)}>
          <QrCode aria-hidden /> QR code
        </Button>
        {!flat && (
          <Button asChild variant="ghost" size="sm">
            <Link href="/invites">
              <Trophy aria-hidden /> Top inviters
            </Link>
          </Button>
        )}
      </div>

      <BrandedQrModal
        isOpen={qrOpen}
        onClose={() => setQrOpen(false)}
        title={`Join ${profile.displayName} on CampusLoop`}
        subtitle={profile.institution?.name ?? "Your campus. Only your campus."}
        shortUrl={link}
        category="profile"
        avatarUrl={profile.avatarUrl}
      />
    </section>
  );
}

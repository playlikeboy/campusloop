"use client";

import { Check, Copy, ImageDown, MessageCircle, Share2 } from "lucide-react";
import { useRef, useState } from "react";
import { toast } from "sonner";
import useSWR, { mutate as globalMutate } from "swr";
import { Button } from "@/components/ui/button";
import { Sheet, SheetBody, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { LP_ACTION_REWARDS } from "@/constants/gamification";
import { trackShare } from "@/lib/analytics/ga4";
import { apiRequest, fetcher } from "@/lib/api";
import { SHARE_MIN_MEMBERS, whatsappShareUrl } from "@/lib/invite-loop/rules";
import type { InviteShareInfo } from "@/lib/invite-loop/share-server";
import { cn } from "@/lib/utils";

const SHARE_KEY = "/api/invites/share";
const CHECKLIST_KEY = "/api/profile/me/checklist";
const REWARD = LP_ACTION_REWARDS.REFERRAL_SIGNUP;

/** The signed-in member's invite link, prewritten message and real college count. */
export function useInviteShare(enabled = true) {
  return useSWR<InviteShareInfo>(enabled ? SHARE_KEY : null, fetcher, { revalidateOnFocus: false, dedupingInterval: 60_000 });
}

/** Ticks "Invite your class" on the Get started checklist, once per page visit. */
function useMarkShared() {
  const done = useRef(false);
  return () => {
    if (done.current) return;
    done.current = true;
    apiRequest(CHECKLIST_KEY, "PATCH", { invited: true })
      .then(() => globalMutate(CHECKLIST_KEY))
      .catch(() => {
        done.current = false;
      });
  };
}

/**
 * "Invite your class": a prewritten message with real numbers and one-tap
 * WhatsApp, copy, share and story image. Used on /invites, in the Get started
 * checklist and after happy moments (InviteClassSheet).
 */
export function InviteClassPanel({ className }: { className?: string }) {
  const { data, error } = useInviteShare();
  const markShared = useMarkShared();
  const [copied, setCopied] = useState(false);
  const [makingStory, setMakingStory] = useState(false);

  if (error) {
    return <p className={cn("text-sm text-fg-muted", className)}>Couldn't load your invite link. Try again in a minute.</p>;
  }
  if (!data) {
    return (
      <div className={cn("space-y-3", className)}>
        <Skeleton className="h-24 w-full rounded-lg" />
        <Skeleton className="h-11 w-full rounded-md" />
      </div>
    );
  }
  const info = data;

  async function copy() {
    try {
      await navigator.clipboard.writeText(info.message);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
      toast.success("Message copied. Paste it in your class group.");
      trackShare("copy_message", "invite_class", info.username);
      markShared();
    } catch {
      toast.error("Couldn't copy. Press and hold the message to copy it.");
    }
  }

  async function share() {
    if (typeof navigator.share !== "function") return copy();
    try {
      await navigator.share({ title: "CampusLoop", text: info.message });
      trackShare("native", "invite_class", info.username);
      markShared();
    } catch {
      // The member closed the share sheet.
    }
  }

  /** Instagram has no web link for stories: share the image (or save it) and copy the link for the link sticker. */
  async function story() {
    setMakingStory(true);
    try {
      const res = await fetch(info.storyPath);
      if (!res.ok) throw new Error("story image failed");
      const blob = await res.blob();
      const file = new File([blob], "campusloop-invite.png", { type: "image/png" });
      await navigator.clipboard?.writeText(info.link).catch(() => undefined);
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
        toast.success("Image saved and link copied. Post it to your story and add the link sticker.");
      }
      trackShare("story_image", "invite_class", info.username);
      markShared();
    } catch (e) {
      if ((e as Error)?.name !== "AbortError") toast.error("Couldn't make the image. Try again.");
    } finally {
      setMakingStory(false);
    }
  }

  return (
    <div className={cn("space-y-3", className)}>
      <div className="rounded-lg border border-border bg-surface-muted p-3">
        <p className="text-xs font-semibold text-fg-muted">Your message</p>
        <p className="mt-1 text-sm break-words text-fg">{info.message}</p>
      </div>

      <Button asChild variant="success" className="w-full">
        <a
          href={whatsappShareUrl(info.message)}
          target="_blank"
          rel="noopener noreferrer"
          onClick={() => {
            trackShare("whatsapp", "invite_class", info.username);
            markShared();
          }}
        >
          <MessageCircle aria-hidden /> Send on WhatsApp
        </a>
      </Button>

      <div className="grid grid-cols-3 gap-2">
        <Button variant="secondary" onClick={copy}>
          {copied ? <Check aria-hidden /> : <Copy aria-hidden />} Copy
        </Button>
        <Button variant="secondary" onClick={share}>
          <Share2 aria-hidden /> Share
        </Button>
        <Button variant="secondary" onClick={story} loading={makingStory}>
          {!makingStory && <ImageDown aria-hidden />} Story
        </Button>
      </div>

      <p className="text-xs text-fg-muted">
        When a friend joins with your link, you both get <span className="font-semibold text-reward-text">+{REWARD} LP</span>{" "}
        and we cheer you on your campus feed.
      </p>
    </div>
  );
}

/** One line about the member's college, e.g. "38 people from BIT Mesra are here. Bring the rest of your class." */
export function inviteClassLine(info: InviteShareInfo | undefined): string {
  if (info?.college && info.collegeMembers && info.collegeMembers >= SHARE_MIN_MEMBERS) {
    return `${info.collegeMembers} people from ${info.college} are here. Bring the rest of your class.`;
  }
  return "Send one message to your class group. It takes ten seconds.";
}

export function InviteClassSheet({
  open,
  onOpenChange,
  title = "Invite your class",
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title?: string;
}) {
  const { data } = useInviteShare(open);
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent>
        <SheetHeader>
          <SheetTitle>{title}</SheetTitle>
          <SheetDescription>{inviteClassLine(data)}</SheetDescription>
        </SheetHeader>
        <SheetBody>{open && <InviteClassPanel />}</SheetBody>
      </SheetContent>
    </Sheet>
  );
}

"use client";

import { Check, Plus } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { notifyAuthRequired } from "@/features/auth/components/auth-required-overlay";
import { hasAuthCookie } from "@/features/auth/lib/auth-cookie";
import { actionErrorText } from "@/features/communities/lib/action-error";
import { Button } from "@/ui/button";
import { trackCommunityJoin } from "@/lib/browser/ga4";
import { haptics } from "@/lib/browser/haptics";
import { sounds } from "@/lib/browser/sounds";
import { cn } from "@/lib/utils";
import { joinCommunity } from "@/server/communities/actions";

interface JoinButtonProps {
  communityId: string;
  initialIsMember?: boolean;
  className?: string;
  /** `row` is the compact list-row action; a joined row reads as quiet state, not a call to action. */
  size?: "sm" | "row";
  onMembershipChange?: (isMember: boolean) => void;
}

export function JoinCommunityButton({
  communityId,
  initialIsMember = false,
  className,
  size = "sm",
  onMembershipChange,
}: JoinButtonProps) {
  const [isMember, setIsMember] = useState(initialIsMember);
  /** Asked to join a private community; an admin has not answered yet. */
  const [isRequested, setIsRequested] = useState(false);
  // The page can show two of these buttons. Joining with one has to change the other.
  const [lastInitial, setLastInitial] = useState(initialIsMember);
  if (lastInitial !== initialIsMember) {
    setLastInitial(initialIsMember);
    setIsMember(initialIsMember);
  }
  const [isPending, setIsPending] = useState(false);
  const [isHovering, setIsHovering] = useState(false);

  async function handleToggle(e?: React.MouseEvent) {
    if (e) {
      e.preventDefault();
      e.stopPropagation();
    }
    if (isPending) return;
    if (!hasAuthCookie()) {
      notifyAuthRequired("join");
      return;
    }

    setIsPending(true);
    haptics.light();

    try {
      const res = await joinCommunity(communityId);
      const requested = res.status === "PENDING";
      setIsRequested(requested);
      setIsMember(res.joined);
      if (res.joined !== isMember) onMembershipChange?.(res.joined);
      if (res.joined) sounds.pop();
      if (res.joined) trackCommunityJoin(communityId);
      if (requested) toast.success("Request sent. An admin will review it.");
      else if (res.joined) toast.success("You joined");
      else toast.success(isMember ? "You left" : "Request withdrawn");
    } catch (error) {
      toast.error(actionErrorText(error, "Couldn't update your membership. Try again."));
    } finally {
      setIsPending(false);
      // A tap leaves the button focused, which would turn "Joined" into a red "Leave" at once.
      setIsHovering(false);
    }
  }

  const label = isMember ? (isHovering ? "Leave" : "Joined") : isRequested ? "Requested" : "Join";

  return (
    <Button
      type="button"
      size={size}
      variant={isMember ? (isHovering ? "danger" : size === "row" ? "ghost" : "outline") : isRequested ? "outline" : "primary"}
      onClick={handleToggle}
      onMouseEnter={() => setIsHovering(true)}
      onMouseLeave={() => setIsHovering(false)}
      onFocus={() => setIsHovering(true)}
      onBlur={() => setIsHovering(false)}
      loading={isPending}
      aria-pressed={isMember}
      aria-label={isMember ? "Leave community" : isRequested ? "Requested. Withdraw request" : "Join community"}
      className={cn("shrink-0", size === "row" && isMember && !isHovering && "text-fg-muted", className)}
    >
      {!isPending && (isMember || isRequested ? <Check /> : <Plus className={cn(size === "row" && "max-sm:hidden")} />)}
      {label}
    </Button>
  );
}

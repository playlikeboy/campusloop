"use client";

import { useState } from "react";
import { toast } from "sonner";
import { LP_ACTION_REWARDS } from "@/config/gamification";
import { useProfile } from "@/features/session/hooks/use-profile";
import { trackShare } from "@/lib/browser/ga4";
import { inviteUrl } from "@/lib/referrals/invite";

/**
 * The signed-in student's invite link plus copy and native-share actions.
 * Shared by the invite card and the empty leaderboard, so both send the same link
 * and log the same analytics.
 */
export function useInviteLink() {
  const { profile } = useProfile();
  const [copied, setCopied] = useState(false);
  const username = profile?.username ?? null;
  const link = username ? inviteUrl(username) : null;
  const message = link
    ? `Join me on CampusLoop, the app for students of our college. We both get ${LP_ACTION_REWARDS.REFERRAL_SIGNUP} Loop Points when you sign up: ${link}`
    : "";

  async function copy() {
    if (!link) return;
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
      toast.success("Invite link copied");
      trackShare("copy_link", "invite", username ?? undefined);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      toast.error("Could not copy. Press and hold the link to copy it.");
    }
  }

  /** Opens the phone's share sheet; falls back to copying where there is none. */
  async function share() {
    if (!link) return;
    if (typeof navigator.share !== "function") return copy();
    try {
      await navigator.share({ title: "CampusLoop", text: message, url: link });
      trackShare("native", "invite", username ?? undefined);
    } catch {
      // The student closed the share sheet.
    }
  }

  return { profile, link, message, copied, copy, share };
}

"use client";

import { useEffect } from "react";
import { toast } from "sonner";
import { fetcher } from "@/lib/browser/api";
import { canShowInviteNudge, nudgeDay } from "@/lib/invite-loop/rules";

const DAY_KEY = "cl_invite_nudge_day";
const POSTS_KEY = "cl_invite_nudge_posts";

function read(key: string): string | null {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

function write(key: string, value: string) {
  try {
    window.localStorage.setItem(key, value);
  } catch {
    // Private mode: the nudge may show again, which is fine.
  }
}

/** True when no invite nudge has shown today (IST) on this device. */
export function inviteNudgeAllowed(): boolean {
  return canShowInviteNudge(read(DAY_KEY));
}

/**
 * A light, dismissible "bring your friends" toast after a happy moment.
 * At most one per day on this device; returns whether it showed.
 */
export function showInviteNudge(title: string, description = "Send your class an invite. You both get +50 LP."): boolean {
  if (!inviteNudgeAllowed()) return false;
  write(DAY_KEY, nudgeDay());
  toast(title, {
    description,
    duration: 10_000,
    action: { label: "Invite", onClick: () => window.location.assign("/invites") },
  });
  return true;
}

/**
 * Watches for "your post got its 3rd comment from others" and shows the nudge
 * once per post, at most once a day. Mounted on the feed; renders nothing.
 */
export function InviteMomentWatcher({ enabled = true }: { enabled?: boolean }) {
  useEffect(() => {
    if (!enabled || !inviteNudgeAllowed()) return;
    let cancelled = false;
    const timer = window.setTimeout(async () => {
      try {
        const { postId } = (await fetcher("/api/invites/moment")) as { postId: string | null };
        if (cancelled || !postId) return;
        const seen = (read(POSTS_KEY) ?? "").split(",").filter(Boolean);
        if (seen.includes(postId)) return;
        if (showInviteNudge("People are loving your post. Bring your friends?")) {
          write(POSTS_KEY, [...seen.slice(-19), postId].join(","));
        }
      } catch {
        // No nudge this time.
      }
    }, 4000);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [enabled]);
  return null;
}

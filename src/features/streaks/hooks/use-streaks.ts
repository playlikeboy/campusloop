"use client";

import useSWR from "swr";
import { toast } from "sonner";
import type { StreakMilestone, StreakEventType } from "@/config/streaks";
import type { UserStreakState } from "@/server/streaks/streak-service";
import { trackStreakQualify } from "@/lib/browser/ga4";
import { fetcher } from "@/lib/browser/api";
import { haptics } from "@/lib/browser/haptics";
import { sounds } from "@/lib/browser/sounds";

interface QualifyResult {
  success: boolean;
  alreadyQualifiedToday: boolean;
  currentStreak: number;
  longestStreak: number;
  isSafeToday: boolean;
  pointsEarned: number;
  newMilestone?: StreakMilestone;
}

export function useStreaks(profileId?: string) {
  const endpoint = profileId ? `/api/streaks/me?profileId=${encodeURIComponent(profileId)}` : "/api/streaks/me";
  const { data, error, isLoading, mutate } = useSWR<UserStreakState>(
    endpoint,
    fetcher,
    {
      revalidateOnFocus: true,
      dedupingInterval: 10_000,
    }
  );

  const qualifyActivity = async (
    eventType: StreakEventType = "DAILY_MISSION_COMPLETE",
    sourceEntityId?: string
  ): Promise<QualifyResult | null> => {
    try {
      const res = await fetch("/api/streaks/qualify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ eventType, sourceEntityId }),
      });

      if (!res.ok) {
        throw new Error("Failed to record streak activity");
      }

      const result: QualifyResult = await res.json();

      if (result.success) {
        if (!result.alreadyQualifiedToday) {
          trackStreakQualify({ streak: result.currentStreak, feature: eventType });
          sounds.ting();
          haptics.success();
          toast.success(
            `Streak is now ${result.currentStreak} ${result.currentStreak === 1 ? "day" : "days"} (+${result.pointsEarned} LP)`
          );

          if (result.newMilestone) {
            sounds.pop();
            toast(`New milestone: ${result.newMilestone.title}`, {
              description: `${result.newMilestone.days}-day streak. You got ${result.newMilestone.points} bonus LP.`,
            });
          }
        } else {
          toast.info("Your streak is already safe for today.");
        }

        // Revalidate local state
        await mutate();
      }

      return result;
    } catch (err) {
      console.error("[useStreaks] qualifyActivity failed:", err);
      toast.error("Could not update streak state. Please try again.");
      return null;
    }
  };

  return {
    streak: data || null,
    isLoading,
    isError: Boolean(error),
    mutate,
    qualifyActivity,
  };
}

import useSWR from "swr";
import { fetcher, updateProfile as updateProfileApi } from "@/lib/browser/api";
import { hasAuthCookie } from "@/features/auth/lib/auth-cookie";
import type { SocialLinks } from "@/lib/account/social-links";

export interface UserProfileData {
  id: string;
  userId: string;
  displayName: string;
  username: string;
  avatarUrl: string | null;
  bannerUrl?: string | null;
  role?: string | null;
  headline?: string | null;

  photos?: string[];
  gender: string | null;
  dob?: string | null;
  isDobPrivate?: boolean;
  course: string | null;
  branch: string | null;
  year: number | null;
  bio: string | null;
  interests: string[];
  loopPoints: number;
  points?: number;
  referralCount?: number;
  anonymousUsername?: string | null;
  feedVisibility?: string;
  onboardingCompleted?: boolean;
  socialLinks?: SocialLinks | null;

  institutionId?: string | null;
  institution?: {
    id: string;
    name: string;
    slug?: string | null;
    country?: string | null;
  } | null;
}

/**
 * Signed-out visitors have no session cookie, so the request could only return
 * 401 (and log it in the console). Fail the same way without making it. The
 * SWR key stays set, so server and hydration renders are unchanged.
 */
export async function profileFetcher(url: string): Promise<UserProfileData> {
  if (!hasAuthCookie()) throw Object.assign(new Error("Unauthorized"), { status: 401 });
  return fetcher<UserProfileData>(url);
}

/** `enabled: false` skips the request (signed-out visitors would only get a 401). */
export function useProfile({ enabled = true }: { enabled?: boolean } = {}) {
  const { data, error, isLoading, mutate } = useSWR<UserProfileData>(enabled ? "/api/profile/me" : null, profileFetcher, {
    revalidateIfStale: true,
    keepPreviousData: true,
    dedupingInterval: 15000,
  });

  async function updateProfile(updatedFields: Partial<UserProfileData>) {
    try {
      await updateProfileApi(updatedFields);
      await mutate();
      return { success: true };
    } catch (err) {
      return {
        success: false,
        error: err instanceof Error ? err.message : "Failed to update profile",
      };
    }
  }

  return {
    profile: data,
    isLoading,
    error,
    mutate,
    updateProfile,
  };
}

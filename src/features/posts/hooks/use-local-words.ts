"use client";

import { useProfile } from "@/features/session/hooks/use-profile";
import { type LocalWords, localWords } from "@/lib/content/local-words";

/** Campus words for the signed-in member, from the country of their college. Signed out: India's. */
export function useLocalWords(): LocalWords {
  const { profile } = useProfile();
  // /api/profile/me sends the whole institution row; the shared type lists only part of it.
  const institution = profile?.institution as { country?: string | null; countryCode?: string | null } | null | undefined;
  return localWords(institution?.countryCode);
}

import type { CollegeStatus } from "./onboarding-steps";

export type OnboardingScreen = "you" | "college" | "taste" | "follow" | "post" | "done";

interface FlowInput {
  /** Signed up without a confirmed college email, so they answer the college question. */
  isMember: boolean;
  collegeStatus: CollegeStatus;
  /** Came from a course or lecture page. */
  fromCourse: boolean;
}

/**
 * The screens before "done".
 * - Course arrivals: basics, then the college question (members only), then done.
 * - "Just here to learn": one screen, then done.
 * - Preparing for college: profile, then the taste swipe.
 * - Everyone else: profile, taste, follow, first post.
 */
export function onboardingScreens({ isMember, collegeStatus, fromCourse }: FlowInput): OnboardingScreen[] {
  if (fromCourse) return isMember ? ["you", "college"] : ["you"];
  if (!isMember) return ["you", "taste", "follow", "post"];
  if (collegeStatus === "learner") return ["you"];
  if (collegeStatus === "aspirant") return ["you", "taste"];
  return ["you", "taste", "follow", "post"];
}

/** Where the last button goes: the return path, else courses for learners, else the feed. */
export function onboardingDestination({
  isMember,
  collegeStatus,
  returnTo,
}: FlowInput & { returnTo: string | null }): string {
  if (returnTo) return returnTo;
  if (isMember && collegeStatus === "learner") return "/courses";
  return "/feeds";
}

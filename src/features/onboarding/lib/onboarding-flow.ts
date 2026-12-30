import type { CollegeStatus } from "@/features/onboarding/components/onboarding-steps";

export type OnboardingScreen = "you" | "taste" | "follow" | "post" | "done";

interface FlowInput {
  /** Signed up without a confirmed college email, so they answer the college question. */
  isMember: boolean;
  collegeStatus: CollegeStatus;
  /** Came from a course or lecture page. */
  fromCourse: boolean;
}

/**
 * The screens before "done".
 * - Course arrivals: a name and a username, then straight back to the lecture.
 *   Their college is asked later, on the feed (college-prompt-card).
 * - "Just here to learn": one screen, then done.
 * - Preparing for college: profile, then the taste swipe.
 * - Everyone else: profile, taste, follow, first post.
 */
export function onboardingScreens({ isMember, collegeStatus, fromCourse }: FlowInput): OnboardingScreen[] {
  if (fromCourse) return ["you"];
  if (!isMember) return ["you", "taste", "follow", "post"];
  if (collegeStatus === "learner") return ["you"];
  if (collegeStatus === "aspirant") return ["you", "taste"];
  return ["you", "taste", "follow", "post"];
}

/** What a member's college answer starts as. Course arrivals are not asked, so they join as learners. */
export function initialCollegeStatus({ isMember, fromCourse }: Pick<FlowInput, "isMember" | "fromCourse">): CollegeStatus {
  return isMember && fromCourse ? "learner" : "college";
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

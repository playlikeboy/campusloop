"use client";

import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { toast } from "sonner";
import { CommunityLinks } from "@/components/growth/community-links";
import { Button } from "@/components/ui/button";
import { StoryProgress } from "@/components/ui/stickers";
import { isUsernameBlocking, UsernameStatusHint } from "@/components/ui/username-status";
import { useUsernameAvailability } from "@/hooks/use-username-availability";
import { trackOnboardingComplete, trackOnboardingStep } from "@/lib/analytics/ga4";
import type { TastePost } from "@/lib/growth/taste-quiz";
import { uploadImageToImgBB } from "@/lib/upload";
import { defaultCharacterAvatarUrl, isPlaceholderAvatarUrl } from "@/lib/avatars/characters";
import { clearReturnToCookie, isCourseReturnTo } from "@/lib/return-to";
import type { ReturnToCourse } from "@/lib/return-to-course";
import { validateDisplayName, validateUsername } from "@/lib/validation";
import { completeOnboarding, followSuggested, saveTasteQuiz } from "./actions";
import { InvitedByField } from "./invited-by-field";
import { PROSPECTIVE_FIELDS, PROSPECTIVE_STAGES } from "./onboarding-options";
import { onboardingDestination, onboardingScreens, type OnboardingScreen } from "./onboarding-flow";
import { type OnboardingValues, StepYou } from "./onboarding-steps";
import { StepFirstPost } from "./step-first-post";
import { StepFollow } from "./step-follow";
import { StepTaste, type TasteResult } from "./step-taste";

interface OnboardingFormProps {
  initialDisplayName?: string;
  initialUsername?: string;
  initialAvatarUrl?: string;
  /** The college matched from the email domain, or null in Campus Preview. */
  collegeName?: string | null;
  /** Real top posts for the taste swipe. */
  quizPosts?: TastePost[];
  /**
   * `student` is the verified college-email flow. `member` signed up with a
   * personal (or unconfirmed college) email: they pick their college and join
   * it as an unverified member, or tick "not in college yet" and join Campus
   * Preview as an aspirant, whose flow ends after the taste swipe.
   */
  variant?: "student" | "member";
  /** A sanitized in-app path to open when onboarding ends, e.g. /ask/setup. */
  returnTo?: string | null;
  /** Set when returnTo is a course page: the short flow, ending on "Continue <course>". */
  course?: ReturnToCourse | null;
  /** The inviter's username from the invite cookie, prefilled in "Who invited you?". */
  initialInvitedBy?: string | null;
}

type Screen = OnboardingScreen;

/** The server action cleared cl_return_to already; this covers a failed delete. */
function forgetReturnTo() {
  document.cookie = clearReturnToCookie();
}

const TITLES: Record<Screen, string> = {
  you: "First, you",
  college: "Where do you study?",
  taste: "What are you into?",
  follow: "Find your people",
  post: "Say hi to your campus",
  done: "You're in",
};

/**
 * Onboarding in three quick screens plus a first-post moment:
 * who you are, a taste swipe on real posts, follow your campus, then post.
 * The profile is saved after the first screen, so leaving early still works.
 */
export function OnboardingForm({
  initialDisplayName = "",
  initialUsername = "",
  initialAvatarUrl = "",
  collegeName = null,
  quizPosts = [],
  variant = "student",
  returnTo = null,
  course = null,
  initialInvitedBy = null,
}: OnboardingFormProps) {
  const router = useRouter();
  const isMember = variant === "member";
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [screen, setScreen] = useState<Screen>("you");
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [invitedBy, setInvitedBy] = useState(initialInvitedBy ?? "");
  const [values, setValues] = useState<OnboardingValues>({
    displayName: initialDisplayName,
    username: initialUsername,
    // Nobody starts with an empty picture: without a real photo, a character
    // avatar is picked up front and the student can swap it in the grid.
    avatarUrl: isPlaceholderAvatarUrl(initialAvatarUrl)
      ? defaultCharacterAvatarUrl(initialUsername || initialDisplayName)
      : initialAvatarUrl,
    year: null,
    interests: [],
    fieldOfInterest: PROSPECTIVE_FIELDS[0],
    prospectiveStage: PROSPECTIVE_STAGES[0],
    dreamCampusIds: [],
    college: null,
    collegeStatus: "college",
  });
  // Aspirants (preparing for college) fill the Campus Preview fields.
  const isViewer = isMember && values.collegeStatus === "aspirant";
  const isLearner = isMember && values.collegeStatus === "learner";
  const fromCourse = Boolean(course) || isCourseReturnTo(returnTo);
  const flow = { isMember, collegeStatus: values.collegeStatus, fromCourse };
  const screens = onboardingScreens(flow);
  const destination = onboardingDestination({ ...flow, returnTo });

  const set = <K extends keyof OnboardingValues>(key: K, value: OnboardingValues[K]) =>
    setValues((prev) => ({ ...prev, [key]: value }));

  const nameVal = values.displayName ? validateDisplayName(values.displayName) : null;
  const userVal = values.username ? validateUsername(values.username) : null;
  const usernameStatus = useUsernameAvailability(values.username);
  const basicsReady =
    Boolean(nameVal?.isValid) && Boolean(userVal?.isValid) && !isUsernameBlocking(usernameStatus) && !uploading;
  const collegeReady = !isMember || values.collegeStatus !== "college" || Boolean(values.college);
  // Course arrivals answer the college question on its own screen after this one.
  const splitCollege = screens.includes("college");
  const profileReady = basicsReady && (splitCollege || collegeReady);

  async function handlePhoto(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    try {
      const res = await uploadImageToImgBB(file);
      set("avatarUrl", res.displayUrl || res.url);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Photo didn't upload. Try a smaller JPG or PNG.");
    } finally {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  }

  function finish(posted: boolean) {
    trackOnboardingComplete();
    toast.success(posted ? "Posted. You're officially in." : "You're in. Welcome to CampusLoop.");
    // One last optional screen with the community links; the button below leaves.
    setScreen("done");
  }

  function leave() {
    forgetReturnTo();
    router.replace(destination);
    router.refresh();
  }

  async function saveProfile() {
    setError(null);
    setSaving(true);
    const fd = new FormData();
    fd.set("displayName", values.displayName);
    fd.set("username", values.username);
    fd.set("avatarUrl", values.avatarUrl);
    if (invitedBy.trim()) fd.set("invitedBy", invitedBy.trim());
    if (isLearner) {
      // "Just here to learn": Campus Preview, marked in the free-text course field.
      fd.set("course", "Learner");
    } else if (isViewer) {
      fd.set("course", "Prospective");
      fd.set("branch", values.fieldOfInterest);
      fd.set("aspirantStage", values.prospectiveStage);
      fd.set("targetInstitutionIds", JSON.stringify(values.dreamCampusIds));
    } else {
      if (isMember && values.college) fd.set("institutionId", values.college.id);
      if (values.year) fd.set("year", String(values.year));
    }

    try {
      const result = await completeOnboarding(fd);
      if (!result.success) {
        setError(result.error);
        setSaving(false);
        return;
      }
      trackOnboardingStep("you");
      setSaving(false);
      // Short flows (course arrivals, learners) end once the profile is saved.
      if (screens.includes("taste")) setScreen("taste");
      else finish(false);
    } catch {
      setError("Couldn't save your profile. Check your connection and try again.");
      setSaving(false);
    }
  }

  async function saveTaste(result: TasteResult) {
    setSaving(true);
    // The swipe only tunes the feed; a failure here must not block the student.
    await saveTasteQuiz(result).catch(() => null);
    trackOnboardingStep("taste", { liked: result.likedPostIds.length, skipped: result.skippedPostIds.length });
    setSaving(false);
    if (screens.includes("follow")) setScreen("follow");
    else finish(false);
  }

  async function saveFollows(ids: string[]) {
    setSaving(true);
    const { followed } = await followSuggested(ids).catch(() => ({ followed: 0 }));
    trackOnboardingStep("follow", { followed });
    setSaving(false);
    setScreen("post");
  }

  const index = screen === "done" ? screens.length - 1 : screens.indexOf(screen);

  return (
    <div className="board-bleed -mx-[var(--gutter)] pb-10 sm:mx-0">
      <div className="board-sheet px-[var(--gutter)] pt-5 pb-6 sm:px-8 sm:pt-6">
        <input
          ref={fileInputRef}
          type="file"
          accept="image/jpeg,image/png,image/webp,image/gif"
          className="hidden"
          onChange={handlePhoto}
        />

        <StoryProgress
          count={screens.length}
          current={index}
          progress={1}
          aria-label={`Step ${index + 1} of ${screens.length}`}
        />
        <h1 className="mt-6 text-3xl text-fg">{TITLES[screen]}</h1>

        <div className="mt-5">
          {(screen === "you" || screen === "college") && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (screen === "you" && splitCollege) {
                  if (basicsReady) setScreen("college");
                  return;
                }
                const ready = screen === "college" ? collegeReady : profileReady;
                if (ready && !saving) void saveProfile();
              }}
            >
              <StepYou
                part={splitCollege ? (screen === "college" ? "college" : "basics") : "all"}
                values={values}
                set={set}
                isViewer={isViewer}
                isMember={isMember}
                collegeName={collegeName}
                avatarSrc={values.avatarUrl || defaultCharacterAvatarUrl(values.username)}
                nameError={nameVal && !nameVal.isValid ? nameVal.error : undefined}
                usernameHint={<UsernameStatusHint status={usernameStatus} />}
                usernameInvalid={usernameStatus.state === "taken" || usernameStatus.state === "invalid"}
                uploading={uploading}
                onPickPhoto={() => fileInputRef.current?.click()}
              />
              {screen === "you" && (
                <div className="mt-6">
                  <InvitedByField value={invitedBy} onChange={setInvitedBy} />
                </div>
              )}
              {error && (
                <p role="alert" className="mt-6 rounded-md bg-danger-subtle p-3 text-sm font-medium text-danger">
                  {error}
                </p>
              )}
              <div className="sticky bottom-0 -mx-[var(--gutter)] mt-8 -mb-6 rounded-b-(--sheet-radius) border-t border-border bg-surface px-[var(--gutter)] pt-4 pb-[max(1rem,env(safe-area-inset-bottom))] sm:-mx-8 sm:px-8">
                <Button
                  type="submit"
                  size="lg"
                  className="w-full"
                  loading={saving}
                  disabled={screen === "college" ? !collegeReady : !profileReady}
                >
                  Continue
                </Button>
              </div>
            </form>
          )}

          {screen === "taste" && <StepTaste posts={quizPosts} saving={saving} onDone={saveTaste} />}

          {screen === "follow" && <StepFollow saving={saving} onDone={saveFollows} />}

          {screen === "post" && (
            <StepFirstPost
              collegeName={(collegeName ?? values.college?.name ?? null)?.split(",")[0].trim() ?? null}
              onDone={(posted) => {
                trackOnboardingStep("first_post", { posted });
                finish(posted);
              }}
            />
          )}

          {screen === "done" && (
            <div className="space-y-6">
              {fromCourse ? (
                <p className="text-base text-fg-muted">Your profile is set. Your course progress now saves to your account.</p>
              ) : (
                <p className="text-base text-fg-muted">
                  Your profile is set. Want to meet students from other colleges too? Join the group or follow us. You can
                  do this later from More.
                </p>
              )}
              {!fromCourse && <CommunityLinks placement="onboarding" showConnect />}
              <Button type="button" size="lg" className="w-full" onClick={leave}>
                {fromCourse
                  ? course?.title
                    ? `Continue ${course.title}`
                    : "Continue learning"
                  : returnTo
                    ? "Continue"
                    : isLearner
                      ? "Browse courses"
                      : "Go to my feed"}
              </Button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

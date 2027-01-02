"use client";

import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { toast } from "sonner";
import { CommunityLinks } from "@/features/growth/components/community-links";
import { useHumanCheck } from "@/features/security/hooks/use-human-check";
import { Button } from "@/ui/button";
import { StoryProgress } from "@/ui/stickers";
import { isUsernameBlocking, UsernameStatusHint } from "@/features/profile/components/username-status";
import { useUsernameAvailability } from "@/features/profile/hooks/use-username-availability";
import { trackOnboardingComplete, trackOnboardingStep } from "@/lib/browser/ga4";
import type { TastePost } from "@/server/growth/taste-quiz";
import { uploadImageToImgBB } from "@/features/media/lib/upload";
import { defaultCharacterAvatarUrl, isPlaceholderAvatarUrl } from "@/lib/avatars/characters";
import { clearReturnToCookie, isCourseReturnTo } from "@/lib/account/return-to";
import type { ReturnToCourse } from "@/server/courses/return-to-course";
import { validateDisplayName, validateUsername } from "@/lib/account/validation";
import { completeOnboarding, followSuggested, saveTasteQuiz } from "@/server/onboarding/actions";
import { InvitedByField } from "./invited-by-field";
import { PROSPECTIVE_FIELDS, PROSPECTIVE_STAGES } from "@/features/onboarding/lib/onboarding-options";
import { initialCollegeStatus, onboardingDestination, onboardingScreens, type OnboardingScreen } from "@/features/onboarding/lib/onboarding-flow";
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
  /** Set when returnTo is a course page: one short screen, then straight to the lecture. */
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
  taste: "What are you into?",
  follow: "Find your people",
  post: "Say hi to your campus",
  done: "You're in",
};

/**
 * Onboarding in three quick screens plus a first-post moment:
 * who you are, a taste swipe on real posts, follow your campus, then post.
 * Someone who came for a course gets one screen and lands on the lecture.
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
  const human = useHumanCheck("join");
  const isMember = variant === "member";
  const fromCourse = Boolean(course) || isCourseReturnTo(returnTo);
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
    collegeStatus: initialCollegeStatus({ isMember, fromCourse }),
  });
  // Aspirants (preparing for college) fill the Campus Preview fields.
  const isViewer = isMember && values.collegeStatus === "aspirant";
  const isLearner = isMember && values.collegeStatus === "learner";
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
  const profileReady = basicsReady && collegeReady;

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
    if (fromCourse) {
      toast.success("You're in. Your progress is saved from here.");
      leave();
      return;
    }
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
      const token = await human.getToken();
      if (token) fd.set("humanToken", token);
      const result = await completeOnboarding(fd);
      if (!result.success) {
        human.reset();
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
      human.reset();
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
        <h1 className="mt-6 text-3xl text-fg">{fromCourse ? "Pick your name" : TITLES[screen]}</h1>

        <div className="mt-5">
          {screen === "you" && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (profileReady && !saving) void saveProfile();
              }}
            >
              <StepYou
                compact={fromCourse}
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
              {/* Someone here for a lecture only sees this when an invite brought them. */}
              {(!fromCourse || initialInvitedBy) && (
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
                {human.widget}
                <Button
                  type="submit"
                  size="lg"
                  className="w-full"
                  loading={saving}
                  disabled={!profileReady}
                >
                  {fromCourse ? "Start learning" : "Continue"}
                </Button>
              </div>
            </form>
          )}

          {screen === "taste" && <StepTaste posts={quizPosts} saving={saving} onDone={saveTaste} />}

          {screen === "follow" && <StepFollow saving={saving} onDone={saveFollows} />}

          {screen === "post" && (
            <StepFirstPost
              canPostAnonymously={!isMember}
              collegeName={(collegeName ?? values.college?.name ?? null)?.split(",")[0].trim() ?? null}
              onDone={(posted) => {
                trackOnboardingStep("first_post", { posted });
                finish(posted);
              }}
            />
          )}

          {screen === "done" && (
            <div className="space-y-6">
              <p className="text-base text-fg-muted">
                Your profile is set. Want to meet students from other colleges too? Join the group or follow us. You can
                do this later from More.
              </p>
              <CommunityLinks placement="onboarding" showConnect />
              <Button type="button" size="lg" className="w-full" onClick={leave}>
                {returnTo ? "Continue" : isLearner ? "Browse courses" : "Go to my feed"}
              </Button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

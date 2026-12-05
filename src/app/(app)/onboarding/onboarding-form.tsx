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
import { validateDisplayName, validateUsername } from "@/lib/validation";
import { completeOnboarding, followSuggested, saveTasteQuiz } from "./actions";
import { PROSPECTIVE_FIELDS, PROSPECTIVE_STAGES } from "./onboarding-options";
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
}

type Screen = "you" | "taste" | "follow" | "post" | "done";

const TITLES: Record<Screen, string> = {
  you: "This is you",
  taste: "What do you want to see?",
  follow: "Follow your campus",
  post: "Your first post",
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
}: OnboardingFormProps) {
  const router = useRouter();
  const isMember = variant === "member";
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [screen, setScreen] = useState<Screen>("you");
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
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
    notInCollegeYet: false,
  });
  // Aspirants (no college yet) get the short Campus Preview flow.
  const isViewer = isMember && values.notInCollegeYet;
  const screens: Screen[] = isViewer ? ["you", "taste"] : ["you", "taste", "follow", "post"];

  const set = <K extends keyof OnboardingValues>(key: K, value: OnboardingValues[K]) =>
    setValues((prev) => ({ ...prev, [key]: value }));

  const nameVal = values.displayName ? validateDisplayName(values.displayName) : null;
  const userVal = values.username ? validateUsername(values.username) : null;
  const usernameStatus = useUsernameAvailability(values.username);
  const profileReady =
    Boolean(nameVal?.isValid) &&
    Boolean(userVal?.isValid) &&
    !isUsernameBlocking(usernameStatus) &&
    (!isMember || values.notInCollegeYet || Boolean(values.college)) &&
    !uploading;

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
    toast.success(posted ? "Posted. Welcome to CampusLoop." : "You're in. Welcome to CampusLoop.");
    // One last optional screen with the community links; the button below leaves.
    setScreen("done");
  }

  function leave() {
    router.replace(returnTo || "/feeds");
    router.refresh();
  }

  async function saveProfile() {
    setError(null);
    setSaving(true);
    const fd = new FormData();
    fd.set("displayName", values.displayName);
    fd.set("username", values.username);
    fd.set("avatarUrl", values.avatarUrl);
    if (isViewer) {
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
      setScreen("taste");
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
    if (isViewer) finish(false);
    else setScreen("follow");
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
    <div className="pt-6 pb-10">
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
        {screen === "you" && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (profileReady && !saving) void saveProfile();
            }}
          >
            <StepYou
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
            {error && (
              <p role="alert" className="mt-6 rounded-md bg-danger-subtle p-3 text-sm font-medium text-danger">
                {error}
              </p>
            )}
            <div className="sticky bottom-0 -mx-[var(--gutter)] mt-8 border-t border-border bg-bg px-[var(--gutter)] pt-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
              <Button type="submit" size="lg" className="w-full" loading={saving} disabled={!profileReady}>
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
            <p className="text-base text-fg-muted">
              Your profile is set. Want to meet students from other colleges too? Join the group or follow us. You can do
              this later from More.
            </p>
            <CommunityLinks placement="onboarding" showConnect />
            <Button type="button" size="lg" className="w-full" onClick={leave}>
              Go to my feed
            </Button>
          </div>
        )}
      </div>
    </div>
  );
}

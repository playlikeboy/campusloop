"use server";

import { and, count, eq, inArray, ne } from "drizzle-orm";
import { cookies } from "next/headers";
import { getDb } from "@/server/db";
import { institutionDomains, institutions, userProfiles } from "@/server/db/schema";
import { hexclaveServerApp } from "@/server/auth/hexclave";
import { BIRTH_DATE_LOCKED, isBirthDateChangeAllowed } from "@/lib/dates/age";
import { runInBackground } from "@/server/platform/background";
import { sendEmail } from "@/server/platform/email";
import { buildWelcomeEmail } from "@/lib/email/email-templates";
import { followUser } from "@/server/social/follows";
import { findWhitelistedDomain } from "@/server/colleges/institutions";
import { createNotification } from "@/server/notifications/notifications";
import { getRecommendedUsers } from "@/server/recommendations/recommended-users";
import { seedInterestVector } from "@/server/recommendations/interest-vector";
import { attachInviter } from "@/server/referrals/attach";
import { INVITE_COOKIE, REF_COOKIE, resolveInviterUsername } from "@/lib/referrals/invite";
import { RETURN_TO_COOKIE } from "@/lib/account/return-to";
import { verifyHuman } from "@/server/security/turnstile";
import { logAdminEvent } from "@/server/telegram/admin-log";
import { invalidateProfileCache } from "@/server/platform/server-cache";
import { defaultCharacterAvatarUrl, isPlaceholderAvatarUrl } from "@/lib/avatars/characters";
import { validateDisplayName, validateUsername } from "@/lib/account/validation";
import { getViewerInstitutionId } from "@/server/auth/viewer";
import { parseOnboardingFields } from "@/lib/onboarding/onboarding-fields";

export type OnboardingResult =
  | { success: true; profileId: string; isVerifiedStudent: boolean }
  /** `step` is the onboarding step that holds the field to fix. */
  | { success: false; error: string; step?: number };

/**
 * Errors come back as values, not throws: Next.js hides thrown messages from
 * server actions in production, and the student needs to know what to fix.
 */
export async function completeOnboarding(formData: FormData): Promise<OnboardingResult> {
  const user = await hexclaveServerApp.getUser();
  if (!user) {
    return { success: false, error: "You're signed out. Sign in again to finish your profile." };
  }

  const email = user.primaryEmail;
  if (!email) {
    return {
      success: false,
      error: "Your account has no email address. Sign out and sign up with your college email.",
    };
  }

  const username = formData.get("username") as string;
  const displayName = formData.get("displayName") as string;
  const rawGender = formData.get("gender") as string;
  const avatarUrl = (formData.get("avatarUrl") as string) || null;
  const fields = parseOnboardingFields({
    course: formData.get("course"),
    branch: formData.get("branch"),
    year: formData.get("year"),
    bio: formData.get("bio"),
    dob: formData.get("dob"),
    interests: formData.get("interests") ?? "[]",
  });
  if (!fields.ok) return { success: false, error: fields.error, step: fields.step };
  const { course, branch, year, bio, dob, interests } = fields.value;
  // Private unless the member says otherwise. null means the form didn't ask.
  const dobPrivacy = formData.get("isDobPrivate");
  const isDobPrivate = dobPrivacy !== "false";

  // Campus Preview (aspirant) fields. An aspirant has no year of study, and
  // picks the campuses they are aiming for instead of a branch.
  const aspirantStage = (formData.get("aspirantStage") as string)?.trim().slice(0, 60) || null;
  const targetIdsRaw = (formData.get("targetInstitutionIds") as string) || "[]";
  let targetInstitutionIds: string[] = [];
  try {
    const parsed = JSON.parse(targetIdsRaw);
    if (Array.isArray(parsed)) {
      targetInstitutionIds = parsed
        .filter((id): id is string => typeof id === "string" && id.trim().length > 0)
        .slice(0, 5);
    }
  } catch {
    targetInstitutionIds = [];
  }

  // Gender is asked only when the student opts into Campus Match (see the
  // dating gender gate). A new profile stores null rather than the column's
  // old default, so nobody is matched on a gender they never chose.
  const gender =
    rawGender && ["MALE", "FEMALE", "OTHER"].includes(rawGender)
      ? (rawGender as "MALE" | "FEMALE" | "OTHER")
      : null;

  // Strict Name & Username Validation
  const nameVal = validateDisplayName(displayName);
  if (!nameVal.isValid) {
    return { success: false, error: nameVal.error ?? "Check your name.", step: 0 };
  }

  const userVal = validateUsername(username);
  if (!userVal.isValid) {
    return { success: false, error: userVal.error ?? "Check your username.", step: 0 };
  }

  const domain = email.split("@")[1]?.toLowerCase();
  if (!domain) {
    return { success: false, error: "Your email address looks wrong. Sign out and sign up again." };
  }

  const db = getDb();

  const whitelistedDomain =
    (await findWhitelistedDomain(domain)) ||
    (await db.query.institutionDomains.findFirst({
      where: eq(institutionDomains.domain, domain),
    }));

  // A college domain only grants campus access once the provider confirms the
  // student can actually read that inbox. Signing up with someone else's
  // college address and never verifying it must not hand over their campus.
  const isVerifiedCollegeEmail = Boolean(whitelistedDomain) && user.primaryEmailVerified;

  // Everyone else joins the college they picked as an unverified member (what
  // they can do is set on /admin/access, see src/lib/account/trust.ts). An aspirant
  // who isn't in college yet picks none and lands in the Campus Preview hub.
  // Either way they can verify later without losing anything.
  let institutionId: string;
  if (isVerifiedCollegeEmail) {
    institutionId = whitelistedDomain!.institutionId;
  } else {
    const viewerHubId = await getViewerInstitutionId();
    const picked = ((formData.get("institutionId") as string) || "").trim();
    if (picked && picked !== viewerHubId) {
      const college = await db.query.institutions.findFirst({
        where: eq(institutions.id, picked),
        columns: { id: true, source: true },
      });
      if (!college || college.source === "system") {
        return { success: false, error: "We couldn't find that college. Search for it again.", step: 0 };
      }
      institutionId = college.id;
    } else {
      institutionId = viewerHubId;
    }
  }
  const verifiedFields = isVerifiedCollegeEmail
    ? { verificationMethod: "college_email" as const, verifiedAt: new Date() }
    : {};

  // Invite tracking. The inviter is remembered on the profile for everyone who
  // joined through a link and credited when onboarding finishes, with any email
  // (anti-abuse checks in src/lib/referrals). Verifying later, here or in the
  // campus upgrade flow, pays the inviter a bonus. "Who invited you?" on the
  // form (prefilled from the cookie) covers a cookie lost on the way here.
  const cookieStore = await cookies();
  const inviterUsername = resolveInviterUsername({
    typed: formData.get("invitedBy") as string | null,
    inviteCookie: cookieStore.get(INVITE_COOKIE)?.value,
    refCookie: cookieStore.get(REF_COOKIE)?.value,
  });
  const existingProfile = await db.query.userProfiles.findFirst({
    where: eq(userProfiles.userId, user.id),
    columns: { id: true, onboardingCompleted: true, isCollegeVerified: true, dob: true },
  });
  if (dob && !isBirthDateChangeAllowed(existingProfile?.dob, dob)) {
    return { success: false, error: BIRTH_DATE_LOCKED, step: 0 };
  }
  const wasAlreadyOnboarded = Boolean(existingProfile?.onboardingCompleted);

  // Every new account passes through here, whichever way it signed in, so this
  // is where scripts are stopped. Last check before the write: a token works once.
  if (!wasAlreadyOnboarded) {
    const human = await verifyHuman(formData.get("humanToken"), "join");
    if (!human.ok) return { success: false, error: human.error };
  }

  const rawUsername = email.split("@")[0] || "student";
  const officialName = rawUsername
    .split(/[._-]/)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");

  // The form always sends a picture. This covers a missing one, so a new
  // member never lands with the bare initials tile.
  const cleanAvatarUrl =
    avatarUrl && !isPlaceholderAvatarUrl(avatarUrl) ? avatarUrl : defaultCharacterAvatarUrl(username);

  // Only aspirants carry a stage; for students the branch and year say it.
  const headline =
    aspirantStage && !isVerifiedCollegeEmail ? `${aspirantStage} · ${branch ?? "Aspirant"}` : null;

  let savedProfileId = existingProfile?.id ?? "";
  try {
    const [saved] = await db
      .insert(userProfiles)
      .values({
        userId: user.id,
        username: username.trim().toLowerCase(),
        displayName: displayName.trim(),
        email: email.trim().toLowerCase(),
        officialName,
        avatarUrl: cleanAvatarUrl,
        gender,
        dob,
        isDobPrivate,
        course,
        branch,
        year,
        bio,
        headline,
        interests,
        targetInstitutionIds,
        institutionId,
        onboardingCompleted: true,
        isCollegeVerified: isVerifiedCollegeEmail,
        ...verifiedFields,
        role: "STUDENT",
        status: "ACTIVE",
      })
      .onConflictDoUpdate({
        target: userProfiles.userId,
        set: {
          email: email.trim().toLowerCase(),
          username: username.trim().toLowerCase(),
          displayName: displayName.trim(),
          avatarUrl: cleanAvatarUrl,
          // An empty answer never wipes a saved birth date (that would undo an
          // 18+ block), and a privacy choice made earlier stays unless the form asked.
          ...(dob ? { dob } : {}),
          ...(dobPrivacy !== null || (dob && !existingProfile?.dob) ? { isDobPrivate } : {}),
          course,
          branch,
          year,
          bio,
          headline,
          interests,
          targetInstitutionIds,
          institutionId,
          isCollegeVerified: isVerifiedCollegeEmail,
          ...verifiedFields,
          onboardingCompleted: true,
          // Never overwrite a gender chosen earlier with "not given".
          ...(gender ? { gender } : {}),
        },
      })
      .returning({ id: userProfiles.id });
    savedProfileId = saved?.id ?? savedProfileId;
    invalidateProfileCache(user.id);

    if (savedProfileId && !wasAlreadyOnboarded) {
      // Admin activity log (Telegram). Fire-and-forget; skips seeded and demo accounts.
      logAdminEvent({
        type: existingProfile ? "onboarded" : "signup",
        profileId: savedProfileId,
        source: inviterUsername ? `invite link @${inviterUsername}` : null,
      });
    }
    if (savedProfileId && isVerifiedCollegeEmail && !existingProfile?.isCollegeVerified) {
      logAdminEvent({ type: "verified", profileId: savedProfileId, method: "college email" });
    }

    if (savedProfileId) {
      // An invite that fails to record must never fail the sign-up itself.
      await attachInviter({
        profileId: savedProfileId,
        userId: user.id,
        inviterUsername,
        isNewJoin: !wasAlreadyOnboarded,
        verified: isVerifiedCollegeEmail,
      }).catch((err) => console.error("[invite] attach failed:", err));
    }
    try {
      cookieStore.delete(INVITE_COOKIE);
      cookieStore.delete(REF_COOKIE);
      // The form already holds the return path; clear it so it is used once.
      cookieStore.delete(RETURN_TO_COOKIE);
    } catch {
      // Cookies are best-effort here; the onboarded check above prevents a second credit.
    }

    // Dispatch welcome email asynchronously via mail.campusloop.space
    try {
      let collegeName = "CampusLoop";
      if (institutionId) {
        const inst = await db.query.institutions.findFirst({
          where: eq(institutions.id, institutionId),
          columns: { name: true },
        });
        if (inst?.name) collegeName = inst.name;
      }

      const { subject, html, text } = buildWelcomeEmail({
        displayName: displayName.trim(),
        collegeName,
      });

      runInBackground(
        sendEmail({
          to: email.trim().toLowerCase(),
          from: "welcome@mail.campusloop.space",
          fromName: "CampusLoop",
          subject,
          html,
          text,
        }),
        "onboarding welcome email"
      );
    } catch {
      // Non-blocking email dispatch
    }
  } catch (error: unknown) {
    if (
      typeof error === "object" &&
      error !== null &&
      "code" in error &&
      (error as { code?: string }).code === "23505"
    ) {
      return { success: false, error: "That username is taken. Pick a different one.", step: 0 };
    }
    throw error;
  }

  return { success: true, profileId: savedProfileId, isVerifiedStudent: isVerifiedCollegeEmail };
}

async function currentProfile() {
  const user = await hexclaveServerApp.getUser();
  if (!user) return null;
  return (
    (await getDb().query.userProfiles.findFirst({
      where: eq(userProfiles.userId, user.id),
      columns: { id: true, username: true, institutionId: true, interests: true, isCollegeVerified: true },
    })) ?? null
  );
}

/**
 * Screen 2: the taste swipe. Likes and skips on real posts seed the feed's
 * interest vector, and any picked interest chips are added to the profile.
 */
export async function saveTasteQuiz(input: {
  likedPostIds: string[];
  skippedPostIds: string[];
  interests: string[];
}): Promise<{ success: boolean }> {
  const profile = await currentProfile();
  if (!profile) return { success: false };

  const clean = (ids: unknown) =>
    Array.isArray(ids) ? ids.filter((id): id is string => typeof id === "string").slice(0, 20) : [];
  const likedPostIds = clean(input.likedPostIds);
  const skippedPostIds = clean(input.skippedPostIds);
  const picked = clean(input.interests).map((tag) => tag.slice(0, 40));
  const interests = Array.from(new Set([...(profile.interests ?? []), ...picked])).slice(0, 20);

  if (picked.length > 0) {
    await getDb().update(userProfiles).set({ interests }).where(eq(userProfiles.id, profile.id));
  }

  try {
    await seedInterestVector(profile.id, { likedPostIds, skippedPostIds, interests });
  } catch (error) {
    // The feed still works without a seeded vector; it just starts less personal.
    console.error("[onboarding] seedInterestVector failed:", error);
  }
  return { success: true };
}

export interface FollowSuggestion {
  id: string;
  displayName: string;
  username: string;
  avatarUrl: string | null;
  detail: string | null;
  sameCampus: boolean;
}

export interface FollowSuggestions {
  campusName: string | null;
  /** Real count of verified classmates already on CampusLoop, not counting the student. */
  classmates: number;
  people: FollowSuggestion[];
}

/** Screen 3: who to follow. The headline count is a direct count of real classmates. */
export async function getFollowSuggestions(): Promise<FollowSuggestions> {
  const profile = await currentProfile();
  if (!profile) return { campusName: null, classmates: 0, people: [] };
  const db = getDb();

  const [institution, classmateRows, recommended] = await Promise.all([
    db.query.institutions.findFirst({
      where: eq(institutions.id, profile.institutionId),
      columns: { name: true, slug: true },
    }),
    profile.isCollegeVerified
      ? db
          .select({ n: count() })
          .from(userProfiles)
          .where(
            and(
              eq(userProfiles.institutionId, profile.institutionId),
              ne(userProfiles.id, profile.id),
              eq(userProfiles.isCollegeVerified, true),
              eq(userProfiles.isSeeded, false),
              eq(userProfiles.status, "ACTIVE")
            )
          )
      : Promise.resolve([{ n: 0 }]),
    getRecommendedUsers(profile.id, { limit: 16, scope: "CAMPUS" }).catch(() => []),
  ]);

  // Only real students: seeded demo profiles never show up as people to follow.
  const ids = recommended.map((u) => u.id);
  const real = ids.length
    ? await db
        .select({ id: userProfiles.id })
        .from(userProfiles)
        .where(and(inArray(userProfiles.id, ids), eq(userProfiles.isSeeded, false), eq(userProfiles.status, "ACTIVE")))
    : [];
  const realIds = new Set(real.map((r) => r.id));

  const people = recommended
    .filter((u) => realIds.has(u.id))
    .map((u) => ({
      id: u.id,
      displayName: u.displayName,
      username: u.username,
      avatarUrl: u.avatarUrl,
      detail: [u.branch, u.year ? `Year ${u.year}` : null].filter(Boolean).join(" · ") || u.institution?.name || null,
      sameCampus: Boolean(institution?.slug && u.institution?.slug === institution.slug),
    }))
    .sort((a, b) => Number(b.sameCampus) - Number(a.sameCampus))
    .slice(0, 12);

  return {
    campusName: institution?.name ? institution.name.split(",")[0].trim() : null,
    classmates: Number(classmateRows[0]?.n ?? 0),
    people,
  };
}

/** Follows the picked students in one go. Each new follow notifies that student, as a normal follow does. */
export async function followSuggested(profileIds: string[]): Promise<{ followed: number }> {
  const profile = await currentProfile();
  if (!profile || !Array.isArray(profileIds)) return { followed: 0 };
  const ids = Array.from(new Set(profileIds.filter((id) => typeof id === "string" && id !== profile.id))).slice(0, 20);

  let followed = 0;
  for (const id of ids) {
    try {
      const result = await followUser(profile.id, id);
      if (result.created) {
        followed += 1;
        await createNotification({
          userId: id,
          actorId: profile.id,
          type: result.isFriend ? "FRIEND" : "FOLLOW",
          referenceId: profile.username,
        });
      }
    } catch (error) {
      console.error("[onboarding] follow failed:", error);
    }
  }
  return { followed };
}

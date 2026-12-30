import { isAnonHandleSealedToSomeoneElse } from "@/server/posts/anon-handle";
import { and, eq, ne, sql } from "drizzle-orm";
import { NextResponse } from "next/server";
import { getDb } from "@/server/db";
import { userProfiles } from "@/server/db/schema";
import { hexclaveServerApp } from "@/server/auth/hexclave";
import { ageStatus, BIRTH_DATE_LOCKED, isBirthDateChangeAllowed } from "@/lib/dates/age";
import { getCampusOpen } from "@/server/colleges/campus-unlock-server";
import { requireProfile } from "@/server/auth/require-profile";
import { getCachedAuthUser, invalidateProfileCache } from "@/server/platform/server-cache";
import { sanitizeSocialLinks } from "@/lib/account/social-links";
import { validateDisplayName, validateUsername } from "@/lib/account/validation";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const user = await getCachedAuthUser();
    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const db = getDb();
    const profile = await db.query.userProfiles.findFirst({
      where: eq(userProfiles.userId, user.id),
      with: {
        institution: true,
      },
    });

    if (!profile) {
      return NextResponse.json({ error: "Profile not found" }, { status: 404 });
    }

    // Static pages build their menu from this response. Left out while the campus is closed.
    const campusOpen = await getCampusOpen(profile.institution);
    return NextResponse.json({ ...profile, ...(campusOpen && { campusOpen: true }) });
  } catch (error) {
    console.error("Error fetching current user profile:", error);
    return NextResponse.json({ error: "Internal Server Error" }, { status: 500 });
  }
}

export async function PATCH(req: Request) {
  try {
    const auth = await requireProfile();
    if (!auth.ok) return auth.response;
    const { user, profile: existingProfile } = auth;

    const db = getDb();

    const body = (await req.json()) as {
      displayName?: string;
      username?: string;
      gender?: string;
      dob?: string | null;
      isDobPrivate?: boolean;
      course?: string;
      branch?: string;
      year?: number;
      bio?: string;
      headline?: string;
      avatarUrl?: string;
      bannerUrl?: string;
      photos?: string[];
      interests?: string[];
      anonymousUsername?: string | null;
      feedVisibility?: string;
      showAiPosts?: boolean;
      socialLinks?: unknown;
    };

    const updateData: Partial<typeof userProfiles.$inferInsert> = {};

    if (body.anonymousUsername !== undefined) {
      if (body.anonymousUsername === null || body.anonymousUsername.trim() === "") {
        updateData.anonymousUsername = null;
      } else {
        const trimmed = body.anonymousUsername.trim().toLowerCase().replace(/^@/, "");
        if (!/^[a-z0-9_]{3,24}$/.test(trimmed)) {
          return NextResponse.json(
            { error: "Anonymous username must be 3-24 characters (letters, numbers, underscores only)" },
            { status: 400 }
          );
        }

        const taken = await db.query.userProfiles.findFirst({
          where: and(
            sql`LOWER(${userProfiles.anonymousUsername}) = ${trimmed}`,
            ne(userProfiles.id, existingProfile.id)
          ),
        });

        if (taken || (await isAnonHandleSealedToSomeoneElse(db, trimmed, existingProfile.id))) {
          return NextResponse.json(
            { error: "This anonymous username is already claimed by another student" },
            { status: 400 }
          );
        }

        updateData.anonymousUsername = trimmed;
      }
    }

    if (body.feedVisibility !== undefined) {
      updateData.feedVisibility = body.feedVisibility === "NON_ANONYMOUS" ? "NON_ANONYMOUS" : "ALL";
    }

    if (typeof body.showAiPosts === "boolean") {
      updateData.showAiPosts = body.showAiPosts;
    }

    if (body.dob !== undefined) {
      const nextDob = typeof body.dob === "string" && body.dob.trim() ? body.dob.trim() : null;
      // The signed-in profile can be 30 seconds old, so the saved date is read again.
      const saved = await db.query.userProfiles.findFirst({
        where: eq(userProfiles.id, existingProfile.id),
        columns: { dob: true },
      });
      // The settings form sends the whole profile, so an old malformed date that
      // was not touched must not stop the other fields from being saved.
      if (nextDob !== (saved?.dob?.trim() || null)) {
        if (nextDob && ageStatus(nextDob) === "unknown") {
          return NextResponse.json({ error: "Enter a real birth date." }, { status: 400 });
        }
        if (!isBirthDateChangeAllowed(saved?.dob, nextDob)) {
          return NextResponse.json({ error: BIRTH_DATE_LOCKED, code: "BIRTH_DATE_LOCKED" }, { status: 403 });
        }
        updateData.dob = nextDob;
      }
    }

    if (body.isDobPrivate !== undefined) {
      updateData.isDobPrivate = Boolean(body.isDobPrivate);
    }

    if (body.displayName !== undefined) {
      const val = validateDisplayName(body.displayName);
      if (!val.isValid) {
        return NextResponse.json({ error: val.error }, { status: 400 });
      }
      updateData.displayName = body.displayName.trim();
    }

    if (body.username !== undefined) {
      const val = validateUsername(body.username, existingProfile.username);
      if (!val.isValid) {
        return NextResponse.json({ error: val.error }, { status: 400 });
      }

      const trimmed = body.username.trim().toLowerCase();
      if (trimmed !== existingProfile.username) {
        const taken = await db.query.userProfiles.findFirst({
          where: eq(userProfiles.username, trimmed),
        });
        if (taken) {
          return NextResponse.json({ error: "Username is already taken" }, { status: 400 });
        }
        updateData.username = trimmed;
      }
    }

    if (body.gender !== undefined) {
      const validGenders = ["MALE", "FEMALE", "OTHER"];
      if (!validGenders.includes(body.gender)) {
        return NextResponse.json({ error: "Invalid gender selection" }, { status: 400 });
      }
      updateData.gender = body.gender;
    }

    if (body.course !== undefined) updateData.course = body.course.trim();
    if (body.branch !== undefined) updateData.branch = body.branch.trim();
    if (body.year !== undefined) updateData.year = Number(body.year);
    if (body.headline !== undefined) updateData.headline = body.headline.trim() || null;
    if (body.avatarUrl !== undefined) updateData.avatarUrl = body.avatarUrl.trim() || null;
    if (body.bannerUrl !== undefined) updateData.bannerUrl = body.bannerUrl.trim() || null;
    if (body.photos !== undefined && Array.isArray(body.photos)) {
      updateData.photos = body.photos
        .slice(0, 6)
        .filter((url) => typeof url === "string" && url.trim().length > 0);
    }
    if (body.bio !== undefined) {
      if (body.bio.length > 300) {
        return NextResponse.json({ error: "Bio cannot exceed 300 characters" }, { status: 400 });
      }
      updateData.bio = body.bio.trim();
    }
    if (body.interests !== undefined && Array.isArray(body.interests)) {
      updateData.interests = body.interests;
    }
    if (body.socialLinks !== undefined) {
      updateData.socialLinks = sanitizeSocialLinks(body.socialLinks);
    }

    const [updated] = await db
      .update(userProfiles)
      .set(updateData)
      .where(eq(userProfiles.id, existingProfile.id))
      .returning();
    invalidateProfileCache(user.id);

    return NextResponse.json(updated);
  } catch (error) {
    console.error("Error updating profile:", error);
    return NextResponse.json({ error: "Failed to update profile" }, { status: 500 });
  }
}

/**
 * Delete my account (Play Store / App Store requirement).
 * Body: { "confirm": "DELETE" }. Removes the profile row (its posts, comments,
 * follows, chats, OAuth grants, push tokens and so on cascade), then deletes
 * the Hexclave sign-in account. Works with the web cookie or the app bearer token.
 */
export async function DELETE(req: Request) {
  try {
    const auth = await requireProfile();
    if (!auth.ok) return auth.response;
    const { user, profile } = auth;

    const body = (await req.json().catch(() => ({}))) as { confirm?: unknown };
    if (body.confirm !== "DELETE") {
      return NextResponse.json({ error: 'Send { "confirm": "DELETE" } to delete your account' }, { status: 400 });
    }
    if (profile.role === "ADMIN") {
      return NextResponse.json({ error: "Admin accounts must be removed by another admin" }, { status: 403 });
    }

    await getDb().delete(userProfiles).where(eq(userProfiles.id, profile.id));
    invalidateProfileCache(user.id);

    // The profile is gone either way; a failed auth-account delete is logged for follow-up.
    try {
      const authUser = await hexclaveServerApp.getUser(user.id);
      await authUser?.delete();
    } catch (error) {
      console.error(`[account delete] Hexclave user delete failed for ${user.id}:`, error);
    }

    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error("Error deleting account:", error);
    return NextResponse.json({ error: "Could not delete your account. Try again or email support." }, { status: 500 });
  }
}

import { NextResponse } from "next/server";
import { loadExploreHome, type ExploreViewer } from "@/server/explore/home";
import type { ExploreScope } from "@/server/explore/types";
import { getCachedAuthUser, getCachedUserProfile } from "@/server/platform/server-cache";

export const dynamic = "force-dynamic";

/**
 * Read-only data for the Explore page. Signed-out visitors get the India-wide
 * public version; members get their college by default (`?scope=INDIA` for all).
 */
export async function GET(req: Request) {
  const params = new URL(req.url).searchParams;
  const raw = params.get("scope")?.toUpperCase();
  // Pull to refresh asks past the one-minute server cache.
  const fresh = params.get("fresh") === "1";
  const requested: ExploreScope = raw === "INDIA" || raw === "GLOBAL" ? "INDIA" : "CAMPUS";

  let viewer: ExploreViewer | null = null;
  try {
    const user = await getCachedAuthUser();
    const profile = user ? await getCachedUserProfile(user.id) : null;
    if (profile) {
      viewer = {
        profileId: profile.id,
        institutionId: profile.institutionId ?? null,
        institutionName: profile.institution?.name ?? null,
        institutionSlug: profile.institution?.slug ?? null,
        branch: profile.branch ?? null,
        interests: Array.isArray(profile.interests) ? profile.interests : [],
      };
    }
  } catch {
    // Treat auth failures as a signed-out visitor: Explore still renders.
  }

  try {
    const data = await loadExploreHome(viewer, requested, { fresh: fresh && Boolean(viewer) });
    return NextResponse.json(data, {
      headers: {
        "Cache-Control": viewer
          ? "private, max-age=30"
          : "public, max-age=60, s-maxage=120, stale-while-revalidate=600",
      },
    });
  } catch (error) {
    console.error("Explore home API error:", error);
    return NextResponse.json({ error: "Couldn't load Explore" }, { status: 500 });
  }
}

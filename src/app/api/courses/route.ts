import { NextResponse } from "next/server";
import { getDb } from "@/server/db";
import { courses } from "@/server/db/schema";
import { CATALOG_PAGE_SIZE, parseCatalogParams } from "@/lib/courses/catalog-params";
import { importPlaylist } from "@/server/courses/playlist-importer";
import { listCourses, requireProfile } from "@/server/courses/server";
import { validateCourse } from "@/lib/courses/validate";
import { courseColumns, newId, saveCurriculum, uniqueCourseSlug } from "@/server/courses/write";
import { refuseMemberLink } from "@/server/moderation/member-spam";
import { requireCapability } from "@/server/auth/trust-server";

export const dynamic = "force-dynamic";

/**
 * Catalog search. Same params as the /courses URL (see catalog-params.ts):
 * ?q=&category=&level=&duration=&source=&sort=&page=&limit=
 * Only catalog-listed courses are returned.
 */
export async function GET(req: Request) {
  try {
    const sp = new URL(req.url).searchParams;
    const params = parseCatalogParams(sp);
    const limit = Math.min(Math.max(Number(sp.get("limit")) || CATALOG_PAGE_SIZE, 1), 40);
    const result = await listCourses({ ...params, limit });
    return NextResponse.json(
      { ...result, hasMore: result.page < result.pages },
      { headers: { "Cache-Control": "public, max-age=30, s-maxage=60, stale-while-revalidate=300" } }
    );
  } catch (error) {
    console.error("GET /api/courses error:", error);
    return NextResponse.json({ error: "Could not load courses" }, { status: 500 });
  }
}

/** Create a course (draft or published) with its full curriculum, or import a playlist. */
export async function POST(req: Request) {
  const auth = await requireProfile();
  if (auth.error) return auth.error;
  try {
    const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;

    // Handle Quick Import action
    if (body?.action === "import-playlist") {
      const url = typeof body?.url === "string" ? body.url.trim() : "";
      if (!url) return NextResponse.json({ error: "Please provide a playlist or folder URL." }, { status: 400 });
      const imported = await importPlaylist(url);
      return NextResponse.json({ success: true, course: imported });
    }

    const intent = body?.status === "PUBLISHED" ? "PUBLISHED" : "DRAFT";
    const v = validateCourse(body, intent);
    if (!v.ok) return NextResponse.json({ error: v.errors[0], errors: v.errors }, { status: 400 });

    const capabilityBlocked = await requireCapability(auth.profile, "post");
    if (capabilityBlocked) return capabilityBlocked;
    if (intent === "PUBLISHED") {
      const linkRefused = refuseMemberLink(auth.profile, v.value.title, v.value.subtitle, v.value.description);
      if (linkRefused) return linkRefused;
    }

    const id = newId("crs");
    const slug = await uniqueCourseSlug(v.value.title);
    await getDb()
      .insert(courses)
      .values({
        id,
        slug,
        ...courseColumns(v.value),
        instructorName: v.value.instructorName || auth.profile.displayName,
        creatorId: auth.profile.id,
        source: "COMMUNITY",
      });
    await saveCurriculum(id, v.value);
    return NextResponse.json({ ok: true, slug, listed: false }, { status: 201 });
  } catch (error) {
    console.error("POST /api/courses error:", error);
    return NextResponse.json({ error: "Could not save the course" }, { status: 500 });
  }
}

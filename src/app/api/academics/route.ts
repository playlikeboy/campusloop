import { and, desc, eq, ilike, or, sql } from "drizzle-orm";
import { NextResponse } from "next/server";
import { getDb } from "@/server/db";
import { academicResources } from "@/server/db/schema";
import { requireProfile } from "@/server/auth/require-profile";
import { validateResourceUrl } from "@/server/academics/pdf-validator";
import { containsPattern, escapeLike } from "@/server/academics/search-pattern";
import { rewardAcademicUpload } from "@/server/academics/upload-reward";
import { runInBackground } from "@/server/platform/background";
import { indexAcademicResourceVector } from "@/server/qdrant/indexer";
import {
  getPersonalizedAcademicFeed,
  searchAcademicResourcesVector,
} from "@/server/recommendations/academic-recommendations";
import { getCachedAuthUser, getCachedUserProfile } from "@/server/platform/server-cache";
import { recordStreakActivity } from "@/server/streaks/streak-service";
import { refuseMemberLink } from "@/server/moderation/member-spam";
import { requireCapability } from "@/server/auth/trust-server";
import { logAdminEvent } from "@/server/telegram/admin-log";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  try {
    let user = null;
    try {
      user = await getCachedAuthUser();
    } catch {}
    const profile = user ? await getCachedUserProfile(user.id) : null;
    const userInstitutionId = profile?.institutionId || "inst_35df75700bb23dd30311ef5f";

    const { searchParams } = new URL(req.url);
    const branch = searchParams.get("branch");
    const resourceType = searchParams.get("resourceType");
    const semesterStr = searchParams.get("semester");
    const searchQuery = searchParams.get("q");
    const scope = searchParams.get("scope") || "campus"; // 'campus' or 'global'
    const sort = searchParams.get("sort") || "for_you";
    const page = Math.max(1, parseInt(searchParams.get("page") || "1", 10));
    const limit = Math.min(Math.max(1, parseInt(searchParams.get("limit") || "20", 10)), 50);
    const offset = (page - 1) * limit;

    // ✨ Run Personalized Behavioral Recommendation Algorithm when sort is "for_you" (only if no explicit search)
    if ((sort === "for_you" || (!sort && !searchQuery?.trim())) && !searchQuery?.trim()) {
      const sem = semesterStr && semesterStr !== "all" ? parseInt(semesterStr, 10) : undefined;
      const personalizedResult = await getPersonalizedAcademicFeed({
        userId: user?.id,
        profile,
        scope: scope as "campus" | "global",
        branch: branch || undefined,
        resourceType: resourceType || undefined,
        semester: !isNaN(sem as number) ? sem : undefined,
        searchQuery: searchQuery || undefined,
        page,
        limit,
      });

      return NextResponse.json(personalizedResult);
    }

    const db = getDb();
    const conditions = [];

    // Scope filter (Campus vs Global)
    if (scope === "campus" && userInstitutionId) {
      conditions.push(eq(academicResources.institutionId, userInstitutionId));
    }

    // Branch filter
    if (branch && branch !== "all" && branch !== "All") {
      conditions.push(or(eq(academicResources.branch, branch), eq(academicResources.branch, "All")));
    }

    // Resource type filter
    if (resourceType && resourceType !== "all" && resourceType !== "ALL") {
      conditions.push(eq(academicResources.resourceType, resourceType.toUpperCase()));
    }

    // Semester filter
    if (semesterStr && semesterStr !== "all") {
      const sem = parseInt(semesterStr, 10);
      if (!isNaN(sem) && sem >= 1 && sem <= 8) {
        conditions.push(eq(academicResources.semester, sem));
      }
    }

    // Search query with multi-term keyword matching & exact subject code boost
    const rawClean = searchQuery?.trim() || "";
    if (rawClean) {
      const q = containsPattern(rawClean);
      const words = rawClean
        .split(/\s+/)
        .map((w) => w.trim())
        .filter((w) => w.length >= 2);

      if (words.length > 1) {
        const wordConditions = words.map((w) => {
          const wLike = containsPattern(w);
          return or(
            ilike(academicResources.title, wLike),
            ilike(academicResources.subjectCode, wLike),
            ilike(academicResources.subjectName, wLike),
            ilike(academicResources.moduleOrChapter, wLike),
            ilike(academicResources.description, wLike)
          );
        });

        conditions.push(
          or(
            ilike(academicResources.title, q),
            ilike(academicResources.subjectCode, q),
            ilike(academicResources.subjectName, q),
            and(...wordConditions)
          )
        );
      } else {
        conditions.push(
          or(
            ilike(academicResources.title, q),
            ilike(academicResources.subjectCode, q),
            ilike(academicResources.subjectName, q),
            ilike(academicResources.moduleOrChapter, q),
            ilike(academicResources.description, q)
          )
        );
      }
    }

    let orderByClause: any[] = [desc(academicResources.createdAt)];
    if ((sort === "relevance" || !sort) && rawClean) {
      const relevanceScore = sql<number>`(CASE
        WHEN LOWER(${academicResources.subjectCode}) = LOWER(${rawClean}) THEN 100
        WHEN LOWER(${academicResources.subjectCode}) LIKE LOWER(${`${escapeLike(rawClean)}%`}) THEN 80
        WHEN LOWER(${academicResources.title}) ILIKE ${containsPattern(rawClean)} THEN 50
        WHEN LOWER(${academicResources.subjectName}) ILIKE ${containsPattern(rawClean)} THEN 40
        ELSE 10
      END + (${academicResources.upvotesCount} * 0.5) + (CASE WHEN ${academicResources.isVerified} THEN 15 ELSE 0 END))`;
      orderByClause = [
        desc(relevanceScore),
        desc(academicResources.upvotesCount),
        desc(academicResources.createdAt),
      ];
    } else if (sort === "popular") {
      orderByClause = [desc(academicResources.upvotesCount), desc(academicResources.createdAt)];
    } else if (sort === "downloads") {
      orderByClause = [desc(academicResources.downloadsCount), desc(academicResources.createdAt)];
    } else if (sort === "views") {
      orderByClause = [desc(academicResources.viewsCount), desc(academicResources.createdAt)];
    } else if (sort === "trending") {
      // Time-decayed score: fresh, high-engagement uploads rank above old-but-popular ones.
      const trendingScore = sql<number>`(${academicResources.upvotesCount} * 3 + ${academicResources.viewsCount} + ${academicResources.downloadsCount} * 2) / POWER(EXTRACT(EPOCH FROM (now() - ${academicResources.createdAt})) / 3600 + 2, 1.5)`;
      orderByClause = [desc(trendingScore)];
    }

    const whereClause = conditions.length > 0 ? and(...conditions) : undefined;

    // Count query for pagination
    const [{ count }] = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(academicResources)
      .where(whereClause);

    const total = count || 0;
    const totalPages = Math.ceil(total / limit);
    const hasMore = page < totalPages;

    const items = await db.query.academicResources.findMany({
      where: whereClause,
      orderBy: orderByClause,
      limit,
      offset,
      with: {
        uploader: {
          columns: {
            id: true,
            username: true,
            displayName: true,
            avatarUrl: true,
            points: true,
          },
        },
        institution: {
          columns: {
            id: true,
            name: true,
            slug: true,
          },
        },
        comments: {
          columns: {
            id: true,
          },
        },
      },
    });

    const enriched = items.map((item) => {
      const rawAtts = (item as any).attachments;
      const attachments =
        Array.isArray(rawAtts) && rawAtts.length > 0
          ? rawAtts
          : item.fileUrl || item.driveUrl
            ? [
                {
                  id: `${item.id}-att-1`,
                  title: item.title,
                  url: item.fileUrl || item.driveUrl,
                  type: item.driveUrl ? "DRIVE" : "PDF",
                },
              ]
            : [];

      const sourceUrls = [item.fileUrl, item.driveUrl, ...(Array.isArray(rawAtts) ? rawAtts.map((attachment: any) => attachment?.url) : [])];
      const hasPlaceholderSource = /academic-sample[.]pdf|campusloop-demo|placeholder|sample[.]pdf/i.test(sourceUrls.filter(Boolean).join(" "));
      return {
        ...item,
        isVerified: Boolean(item.isVerified) && !hasPlaceholderSource,
        attachments,
        commentsCount: item.comments?.length || 0,
      };
    });

    // If search query is provided on page 1, check Qdrant for semantic matches
    let vectorItems: any[] = [];
    if (searchQuery?.trim() && page === 1) {
      try {
        const sem = semesterStr && semesterStr !== "all" ? parseInt(semesterStr, 10) : undefined;
        const vMatches = await searchAcademicResourcesVector(searchQuery.trim(), {
          limit,
          branch: branch && branch !== "all" && branch !== "All" ? branch : undefined,
          semester: !isNaN(sem as number) ? sem : undefined,
          resourceType:
            resourceType && resourceType !== "all" && resourceType !== "ALL" ? resourceType : undefined,
          institutionId: scope === "campus" && userInstitutionId ? userInstitutionId : undefined,
        });
        if (vMatches.length > 0) {
          vectorItems = vMatches.map((vm) => {
            const sourceUrls = [vm.resource?.fileUrl, vm.resource?.driveUrl, ...(Array.isArray(vm.resource?.attachments) ? vm.resource.attachments.map((attachment: any) => attachment?.url) : [])];
            const hasPlaceholderSource = /academic-sample[.]pdf|campusloop-demo|placeholder|sample[.]pdf/i.test(sourceUrls.filter(Boolean).join(" "));
            return {
            ...vm.resource,
            isVerified: Boolean(vm.resource?.isVerified) && !hasPlaceholderSource,
            isSemanticMatch: true,
            semanticScore: vm.score,
            commentsCount: 0,
          };
          });
        }
      } catch (err) {
        console.warn("Error running vector search in GET academics:", err);
      }
    }

    // Merge vector items with SQL results, deduplicating by ID
    const seenIds = new Set<string>();
    const finalItems: any[] = [];

    for (const v of vectorItems) {
      if (!seenIds.has(v.id)) {
        seenIds.add(v.id);
        finalItems.push(v);
      }
    }

    for (const item of enriched) {
      if (!seenIds.has(item.id)) {
        seenIds.add(item.id);
        finalItems.push(item);
      }
    }

    const outputItems =
      sort === "trending" ? finalItems.slice(0, limit).map((item) => ({ ...item, isTrending: true })) : finalItems.slice(0, limit);

    return NextResponse.json({
      items: outputItems,
      total: Math.max(total, finalItems.length),
      page,
      limit,
      hasMore,
      totalPages,
    });
  } catch (error) {
    console.error("Error fetching academic resources:", error);
    return NextResponse.json({ error: "Internal Server Error" }, { status: 500 });
  }
}

export async function POST(req: Request) {
  try {
    const auth = await requireProfile({ profileStatus: 403 });
    if (!auth.ok) return auth.response;
    const { profile } = auth;

    const db = getDb();

    const capabilityBlocked = await requireCapability(profile, "post");
    if (capabilityBlocked) return capabilityBlocked;

    const body = (await req.json()) as Record<string, any>;
    const {
      title,
      description,
      subjectCode: rawSubjectCode,
      subjectName: rawSubjectName,
      branch = "All",
      semester = 1,
      resourceType = "NOTES",
      moduleOrChapter,
      driveUrl: rawDriveUrl,
      fileUrl: rawFileUrl,
      attachments: rawAttachments = [],
      modules: rawModules,
      tags = [],
    } = body;

    // Only the title is required to publish — subject code/name are optional metadata now,
    // filled with sensible defaults so older consumers that expect them still get a value.
    if (!title?.trim()) {
      return NextResponse.json({ error: "A title is required" }, { status: 400 });
    }
    const subjectCode = (rawSubjectCode?.trim() || "GENERAL").toUpperCase();
    const subjectName = rawSubjectName?.trim() || title.trim();

    function sanitizeAttachment(att: any, idx: number) {
      return {
        id: att.id || `att-${Date.now()}-${idx}`,
        title: (att.title || title || `Document ${idx + 1}`).trim(),
        url: att.url.trim(),
        type: att.type || (att.url.includes("drive.google.com") ? "DRIVE" : "PDF"),
        sizeBytes: typeof att.sizeBytes === "number" ? att.sizeBytes : undefined,
        pageCount: typeof att.pageCount === "number" ? att.pageCount : undefined,
        description: att.description?.trim() || undefined,
        previewImage: typeof att.previewImage === "string" ? att.previewImage.trim() || undefined : undefined,
        previewSiteName:
          typeof att.previewSiteName === "string" ? att.previewSiteName.trim() || undefined : undefined,
      };
    }

    // Module-grouped materials (preferred). Falls back to the legacy flat attachments list
    // for older/admin callers that never adopted modules.
    const cleanModules = Array.isArray(rawModules)
      ? rawModules
          .map((mod: any, mIdx: number) => ({
            id: mod?.id || `module-${Date.now()}-${mIdx}`,
            title: mod?.title?.trim() || undefined,
            description: mod?.description?.trim() || undefined,
            order: typeof mod?.order === "number" ? mod.order : mIdx,
            attachments: Array.isArray(mod?.attachments)
              ? mod.attachments
                  .filter((att: any) => att && typeof att === "object" && att.url?.trim())
                  .map((att: any, idx: number) => sanitizeAttachment(att, idx))
              : [],
          }))
          .filter((mod) => mod.attachments.length > 0)
      : [];

    const cleanAttachments =
      cleanModules.length > 0
        ? cleanModules.flatMap((mod) => mod.attachments)
        : Array.isArray(rawAttachments)
          ? rawAttachments
              .filter((att) => att && typeof att === "object" && att.url?.trim())
              .map((att, idx) => sanitizeAttachment(att, idx))
          : [];

    let driveUrl = rawDriveUrl?.trim() || null;
    let fileUrl = rawFileUrl?.trim() || null;

    // Backfill fileUrl and driveUrl from attachments if not explicitly provided
    if (!fileUrl && !driveUrl && cleanAttachments.length > 0) {
      const firstDrive = cleanAttachments.find(
        (a) => a.type === "DRIVE" || a.url.includes("drive.google.com")
      );
      const firstFile = cleanAttachments.find(
        (a) => a.type !== "DRIVE" && !a.url.includes("drive.google.com")
      );
      if (firstFile) fileUrl = firstFile.url;
      if (firstDrive) driveUrl = firstDrive.url;
      if (!fileUrl && !driveUrl) fileUrl = cleanAttachments[0].url;
    }

    const targetUrl = fileUrl || driveUrl || cleanAttachments[0]?.url;
    if (!targetUrl) {
      return NextResponse.json(
        { error: "A valid PDF, PPT, Google Drive, or document link is required." },
        { status: 400 }
      );
    }

    // Not the preview image: a Google Drive file brings a thumbnail from another Google address.
    const linkRefused = refuseMemberLink(
      profile,
      title,
      description,
      fileUrl,
      driveUrl,
      ...cleanAttachments.flatMap((att) => [att.title, att.description, att.url]),
      ...cleanModules.flatMap((mod) => [mod.title, mod.description])
    );
    if (linkRefused) return linkRefused;

    // Active health check: verify URL is reachable and not returning 404 or 500
    const check = await validateResourceUrl(targetUrl);
    if (!check.isValid) {
      return NextResponse.json(
        { error: check.error || "The provided document URL cannot be opened (HTTP 404 or 500)." },
        { status: 400 }
      );
    }

    const [created] = await db
      .insert(academicResources)
      .values({
        institutionId: profile.institutionId || "inst_35df75700bb23dd30311ef5f",
        uploaderId: profile.id,
        title: title.trim(),
        description: description?.trim() || null,
        subjectCode: subjectCode.trim().toUpperCase(),
        subjectName: subjectName.trim(),
        branch: branch || "All",
        semester: typeof semester === "number" ? semester : 1,
        resourceType: resourceType || "NOTES",
        moduleOrChapter: moduleOrChapter?.trim() || null,
        driveUrl,
        fileUrl,
        attachments: cleanAttachments,
        modules: cleanModules,
        tags: Array.isArray(tags) ? tags : [],
        upvotesCount: 0,
        downvotesCount: 0,
        downloadsCount: 0,
        viewsCount: 1,
        isVerified: profile.role === "ADMIN" && body.isVerified === true,
      })
      .returning();

    logAdminEvent({
      type: "upload",
      profileId: profile.id,
      resourceId: created.id,
      title: created.title,
      institutionId: created.institutionId,
    });

    // Reward the uploader through awardPoints, for at most
    // ACADEMIC_UPLOAD_DAILY_REWARD_CAP uploads in any 24 hours.
    let pointsAwarded = 0;
    try {
      pointsAwarded = (await rewardAcademicUpload(created)).credited;
    } catch (error) {
      console.error("[academics] upload reward failed:", error);
    }

    runInBackground(
      recordStreakActivity({
        userId: profile.id,
        eventType: "ACADEMIC_UPLOAD",
        resourceId: created.id,
      }),
      "streak activity"
    );

    // Index into Qdrant in background for vector search & recommendations
    indexAcademicResourceVector({
      id: created.id,
      title: created.title,
      subjectCode: created.subjectCode,
      subjectName: created.subjectName,
      branch: created.branch,
      semester: created.semester,
      resourceType: created.resourceType,
      description: created.description,
      tags: (created.tags as string[]) || undefined,
    }).catch((err) => {
      console.warn("Background Qdrant indexing failed for resource", created.id, err);
    });

    return NextResponse.json({
      success: true,
      item: {
        ...created,
        uploader: {
          id: profile.id,
          username: profile.username,
          displayName: profile.displayName,
          avatarUrl: profile.avatarUrl,
          points: profile.points,
        },
      },
      pointsAwarded,
    });
  } catch (error) {
    console.error("Error creating academic resource:", error);
    return NextResponse.json({ error: "Internal Server Error" }, { status: 500 });
  }
}

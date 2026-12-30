import { randomUUID } from "node:crypto";
import { and, count, eq, ilike, ne, or, type SQL, sql } from "drizzle-orm";
import { NextResponse } from "next/server";
import { getDb } from "@/server/db";
import { institutions } from "@/server/db/schema";
import { collegeSearch } from "@/server/colleges/search";
import { countryName, normalizeCountryCode } from "@/lib/country";
import { getCachedBareProfile } from "@/server/platform/server-cache";
import { checkProfileAccess } from "@/server/auth/user-sanctions";
import { hexclaveServerApp } from "@/server/auth/hexclave";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const db = getDb();
    const { searchParams } = new URL(request.url);
    const q = searchParams.get("q") || "";
    const state = searchParams.get("state");
    const category = searchParams.get("category");
    const country = (searchParams.get("country") || "").trim().toUpperCase();
    const requestedPage = Number(searchParams.get("page"));
    const requestedLimit = Number(searchParams.get("limit"));
    const page = Number.isFinite(requestedPage) ? Math.max(1, Math.floor(requestedPage)) : 1;
    const limit = Number.isFinite(requestedLimit)
      ? Math.min(100, Math.max(1, Math.floor(requestedLimit)))
      : 12;
    const offset = (page - 1) * limit;

    const conditions: (SQL | undefined)[] = [ne(institutions.slug, "viewer-hub")];

    // Match quality first, then popularity (Wikidata sitelinks + NIRF boost).
    const search = collegeSearch(q.slice(0, 120));
    if (search.where) conditions.push(search.where);

    if (/^[A-Z]{2}$/.test(country)) {
      conditions.push(eq(institutions.countryCode, country));
    } else if (country === "INTL") {
      conditions.push(ne(institutions.countryCode, "IN"));
    }

    if (state && state !== "ALL") {
      conditions.push(eq(institutions.state, state));
    }

    if (category && category !== "ALL") {
      if (category === "IIT_NIT") {
        conditions.push(
          or(
            ilike(institutions.name, "%indian institute of technology%"),
            ilike(institutions.name, "%national institute of technology%"),
            ilike(institutions.name, "%iit %"),
            ilike(institutions.name, "%nit %")
          )
        );
      } else if (category === "NIRF") {
        conditions.push(sql`${institutions.nirfRank} is not null`);
      } else if (category === "CENTRAL") {
        conditions.push(
          or(ilike(institutions.name, "%university%"), ilike(institutions.name, "%institute of technology%"))
        );
      } else if (category === "INDIA") {
        conditions.push(eq(institutions.countryCode, "IN"));
      } else if (category === "INTL") {
        conditions.push(ne(institutions.countryCode, "IN"));
      } else if (category === "TRENDING") {
        conditions.push(
          or(
            eq(institutions.slug, "bitmesra"),
            ilike(institutions.name, "%indian institute of technology%"),
            ilike(institutions.name, "%national institute of technology%"),
            ilike(institutions.name, "%birla institute of technology%"),
            sql`${institutions.nirfRank} is not null`
          )
        );
      }
    }

    const validConditions = conditions.filter((c): c is SQL => Boolean(c));
    const whereClause = validConditions.length > 0 ? and(...validConditions) : undefined;

    // Total (for pagination) and the page itself are independent, so run them together.
    const [[countResult], list] = await Promise.all([
      db.select({ total: count() }).from(institutions).where(whereClause),
      db.query.institutions.findMany({
        where: whereClause,
        orderBy: search.orderBy,
        limit,
        offset,
      }),
    ]);
    const total = Number(countResult?.total ?? 0);

    const enriched = list.map((college) => ({
      id: college.id,
      slug: college.slug,
      name: college.name,
      state: college.state,
      district: college.district,
      website: college.website,
      yearOfEstablishment: college.yearOfEstablishment,
      aisheCode: college.aisheCode,
      logoUrl: college.logoUrl,
      bannerUrl: college.bannerUrl,
      nirfRank: college.nirfRank,
      description: college.description,
      websiteDomain: college.websiteDomain,
      country: college.country,
      countryCode: college.countryCode,
      popularity: college.popularity,
      postCount: 0,
    }));

    const totalPages = Math.ceil(total / limit) || 1;

    return NextResponse.json({
      colleges: enriched,
      page,
      limit,
      total,
      totalPages,
      hasMore: offset + enriched.length < total,
    });
  } catch (error) {
    console.error("Failed to fetch colleges:", error);
    return NextResponse.json({ error: "Internal Server Error" }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    // Institutions are referenced by every profile, so only signed-in
    // students may add one — this used to accept anonymous writes.
    const user = await hexclaveServerApp.getUser();
    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    // Someone still joining has no profile yet, so only an existing one is checked.
    const profile = await getCachedBareProfile(user.id);
    const access = profile ? await checkProfileAccess(profile) : null;
    if (access && !access.ok) {
      return NextResponse.json({ error: access.message, code: access.status }, { status: 403 });
    }

    const db = getDb();
    const body = (await request.json().catch(() => ({}))) as {
      name?: string;
      state?: string;
      district?: string;
      website?: string;
      /** ISO alpha-2; omitted means India. */
      countryCode?: string;
    };
    const { name, state, district, website } = body;
    const countryCode = normalizeCountryCode(body.countryCode) ?? "IN";
    const country = countryName(countryCode, "India");

    if (!name?.trim()) {
      return NextResponse.json({ error: "College name is required" }, { status: 400 });
    }

    const cleanName = name.trim().slice(0, 160);
    if (cleanName.length < 3) {
      return NextResponse.json({ error: "College name is too short" }, { status: 400 });
    }
    const slug = cleanName
      .toLowerCase()
      .replace(/&/g, "and")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 80);

    if (!slug) {
      return NextResponse.json({ error: "College name must contain letters or numbers" }, { status: 400 });
    }

    // Return the existing hub instead of creating a near-duplicate
    const existing = await db.query.institutions.findFirst({
      where: eq(institutions.slug, slug),
    });
    if (existing) {
      return NextResponse.json(existing);
    }

    const aisheCode = `CUSTOM_${randomUUID()}`;

    try {
      const [newCollege] = await db
        .insert(institutions)
        .values({
          aisheCode,
          name: cleanName,
          slug,
          state: state?.trim().slice(0, 80) || (countryCode === "IN" ? "India" : null),
          district: district?.trim().slice(0, 80) || null,
          website: website?.trim().slice(0, 200) || null,
          country,
          countryCode,
          source: "user_added",
        })
        .returning();

      return NextResponse.json(newCollege);
    } catch (error) {
      if ((error as { code?: string }).code === "23505") {
        const raced = await db.query.institutions.findFirst({
          where: eq(institutions.slug, slug),
        });
        if (raced) return NextResponse.json(raced);
      }
      throw error;
    }
  } catch (error) {
    console.error("Failed to add college:", error);
    return NextResponse.json({ error: "Failed to add college" }, { status: 500 });
  }
}

import { NextResponse } from "next/server";
import { recordAdminAction } from "@/server/admin/audit";
import { assertAdminRateLimit } from "@/server/admin/rate-limit";
import { filtersToSearch, parseUserFilters, toCsv } from "@/server/admin/user-filters";
import { requireAdminApi } from "@/server/admin/guard";
import { exportUsers } from "@/server/admin/queries/users";

export const dynamic = "force-dynamic";

const CAP = 5000;

/**
 * CSV of the members table with the same filters as /admin/users. ADMIN only,
 * rate-limited (5 per 10 minutes per admin) and written to the audit log with
 * the filter and row count. The file is never cached.
 */
export async function GET(req: Request) {
  const auth = await requireAdminApi();
  if (!auth.authorized) return auth.errorResponse;
  try {
    assertAdminRateLimit(auth.profile.id, "export");
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "Too many exports" }, { status: 429 });
  }

  const params = Object.fromEntries(new URL(req.url).searchParams.entries());
  const f = parseUserFilters(params);
  const rows = await exportUsers(auth.db, f, CAP);

  const csv = toCsv(
    ["id", "username", "display_name", "email", "college", "country", "verified", "verification_method", "onboarded", "status", "shadow_limited", "role", "points", "posts", "invited_by", "last_seen_at", "joined_at"],
    rows.map((r) => [
      r.id,
      r.username,
      r.displayName,
      r.email,
      r.college,
      r.countryCode,
      r.verified,
      r.verificationMethod,
      r.onboarded,
      r.status,
      r.shadowLimited,
      r.role,
      r.points,
      r.posts,
      r.invitedBy,
      r.lastSeenAt,
      r.createdAt,
    ])
  );

  await recordAdminAction(auth.db, auth.profile, {
    action: "USERS_EXPORT_CSV",
    targetType: "EXPORT",
    targetId: null,
    targetLabel: `${rows.length} members`,
    after: { filter: filtersToSearch({ ...f, page: 1 }) || "(all)", rows: rows.length, capped: rows.length >= CAP },
  });

  const stamp = new Date().toISOString().slice(0, 10);
  return new NextResponse(`﻿${csv}`, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="campusloop-members-${stamp}.csv"`,
      "Cache-Control": "no-store",
    },
  });
}

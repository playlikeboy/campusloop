import "server-only";

import { and, eq, gt } from "drizzle-orm";
import { getDb } from "@/server/db";
import { institutions, planPurchases } from "@/server/db/schema";
import { type Currency, decideCurrency } from "@/lib/plans/catalog";
import type { QuoteResult } from "./quote";

export { quote } from "./quote";

/** Currency for a member: their college's country, else the request's CF-IPCountry. */
export async function currencyForProfile(
  profile: { institutionId?: string | null },
  ipCountry: string | null
): Promise<Currency> {
  let collegeCountry: string | null = null;
  if (profile.institutionId) {
    const row = await getDb().query.institutions.findFirst({
      where: eq(institutions.id, profile.institutionId),
      columns: { countryCode: true },
    });
    collegeCountry = row?.countryCode ?? null;
  }
  return decideCurrency({ collegeCountry, ipCountry });
}

/** An open order for the same pass from the last hour, so retries don't pile up Razorpay orders. */
export async function findReusableOrder(profileId: string, q: Extract<QuoteResult, { ok: true }>) {
  return getDb().query.planPurchases.findFirst({
    where: and(
      eq(planPurchases.profileId, profileId),
      eq(planPurchases.status, "CREATED"),
      eq(planPurchases.plan, q.plan),
      eq(planPurchases.period, q.period),
      eq(planPurchases.currency, q.currency),
      eq(planPurchases.amount, q.amount),
      eq(planPurchases.isTest, q.isTest),
      gt(planPurchases.createdAt, new Date(Date.now() - 3_600_000))
    ),
  });
}

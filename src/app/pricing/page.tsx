import { headers } from "next/headers";
import { MarketingShell } from "@/features/shell/components/marketing-shell";
import { activePlan, decideCurrency, type PlanId } from "@/lib/plans/catalog";
import { currencyForProfile } from "@/server/plans/checkout-server";
import { getPlanHolder } from "@/server/plans/server";
import { breadcrumbJsonLd, buildMetadata, SITE_URL } from "@/lib/seo";
import { JsonLd } from "@/lib/seo/json-ld-script";
import { getCachedAuthUser, getCachedBareProfile } from "@/server/platform/server-cache";
import { PricingClient } from "@/features/plans/components/pricing-client";

export const dynamic = "force-dynamic";

export const metadata = buildMetadata({
  title: "Pricing: CampusLoop Plus and Pro",
  description:
    "CampusLoop is free. Plus (₹49 / 30 days) and Pro (₹149 / 30 days) are one-time passes with flair, themes, 2x Loop Points, post boosts and AI study tools. No auto-renew.",
  path: "/pricing",
});

export default async function PricingPage() {
  const ipCountry = (await headers()).get("cf-ipcountry");
  const user = await getCachedAuthUser().catch(() => null);
  const profile = user ? await getCachedBareProfile(user.id).catch(() => null) : null;

  let plan: PlanId = "FREE";
  let currency = decideCurrency({ ipCountry });
  if (profile) {
    const [holder, cur] = await Promise.all([
      getPlanHolder(profile.id).catch(() => null),
      currencyForProfile(profile, ipCountry).catch(() => currency),
    ]);
    plan = activePlan(holder);
    currency = cur;
  }

  return (
    <MarketingShell isAuthenticated={Boolean(user)}>
      <JsonLd
        data={[
          {
            "@type": "WebPage",
            name: "CampusLoop pricing",
            url: `${SITE_URL}/pricing`,
            inLanguage: "en-IN",
            publisher: { "@id": `${SITE_URL}/#organization` },
          },
          breadcrumbJsonLd([{ name: "Pricing", path: "/pricing" }]),
        ]}
      />
      <PricingClient
        currency={currency}
        currentPlan={plan}
        signedIn={Boolean(profile)}
        isAdmin={profile?.role === "ADMIN"}
      />
    </MarketingShell>
  );
}

import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { FAQS, LANDING_SEO } from "@/features/landing/lib/landing-copy";
import { LandingNav } from "@/features/landing/components/landing-nav";
import { LandingPage } from "@/features/landing/components/landing-page";
import { PwaLaunchRedirect } from "@/features/pwa/components/pwa-launch-redirect";
import { MarketingShell } from "@/features/shell/components/marketing-shell";
import { hexclaveServerApp } from "@/server/auth/hexclave";
import { getPublicStats } from "@/server/platform/public-stats";
import { buildMetadata, SITE_URL } from "@/lib/seo";
import { JsonLd } from "@/lib/seo/json-ld-script";

const base = buildMetadata({
  title: LANDING_SEO.title,
  absoluteTitle: true,
  description: LANDING_SEO.description,
  path: "/",
});

export const metadata: Metadata = {
  ...base,
  applicationName: "CampusLoop",
  alternates: { ...base.alternates, types: { "application/rss+xml": "/feed.xml" } },
};

const JSON_LD = [
  {
    "@type": "WebApplication",
    "@id": `${SITE_URL}/#app`,
    name: "CampusLoop",
    url: SITE_URL,
    applicationCategory: "SocialNetworkingApplication",
    operatingSystem: "Web, Android",
    description: LANDING_SEO.description,
    featureList: LANDING_SEO.features,
    audience: { "@type": "Audience", audienceType: "College and university students" },
    publisher: { "@id": `${SITE_URL}/#organization` },
    offers: { "@type": "Offer", price: "0", priceCurrency: "INR" },
  },
  {
    "@type": "FAQPage",
    "@id": `${SITE_URL}/#faq`,
    mainEntity: FAQS.map(([q, a]) => ({
      "@type": "Question",
      name: q,
      acceptedAnswer: { "@type": "Answer", text: a },
    })),
  },
];

export default async function HomePage() {
  const user = await hexclaveServerApp.getUser();
  if (user) redirect("/feeds");

  const stats = await getPublicStats();

  return (
    <MarketingShell nav={<LandingNav />}>
      <PwaLaunchRedirect />
      <JsonLd data={JSON_LD} />
      <LandingPage stats={stats} />
    </MarketingShell>
  );
}

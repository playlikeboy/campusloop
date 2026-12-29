import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { FAQS } from "@/components/landing/landing-copy";
import { LANDING_COURSE_COUNT } from "@/components/landing/landing-courses";
import { LandingNav } from "@/components/landing/landing-nav";
import { LandingPage } from "@/components/landing/landing-page";
import { LAUNCH_VIDEO } from "@/components/landing/launch-video-meta";
import { PwaLaunchRedirect } from "@/components/pwa/pwa-launch-redirect";
import { MarketingShell } from "@/components/shells/marketing-shell";
import { hexclaveServerApp } from "@/hexclave/server";
import { getBrowseRows } from "@/lib/courses/server";
import { getPublicStats } from "@/lib/public-stats";
import { buildMetadata, SITE_URL } from "@/lib/seo";
import { JsonLd } from "@/lib/seo/json-ld-script";

const DESCRIPTION =
  "Free video courses, notes and past papers for college students, plus a feed, events and clubs from your own college. Start a course without an account.";

const base = buildMetadata({
  title: "CampusLoop: free courses, notes and your campus",
  absoluteTitle: true,
  description: DESCRIPTION,
  path: "/",
});

export const metadata: Metadata = {
  ...base,
  applicationName: "CampusLoop",
  alternates: { ...base.alternates, types: { "application/rss+xml": "/feed.xml" } },
  openGraph: {
    ...base.openGraph,
    videos: [
      {
        url: `${SITE_URL}${LAUNCH_VIDEO.src}`,
        secureUrl: `${SITE_URL}${LAUNCH_VIDEO.src}`,
        type: "video/mp4",
        width: LAUNCH_VIDEO.width,
        height: LAUNCH_VIDEO.height,
      },
    ],
  },
};

export default async function HomePage() {
  const user = await hexclaveServerApp.getUser();
  if (user) redirect("/feeds");

  // Real catalog picks; the page still renders if the catalog is unreachable.
  const [browse, stats] = await Promise.all([getBrowseRows().catch(() => null), getPublicStats()]);
  const showcase = browse?.rows.find((r) => r.key === "popular")?.courses ?? browse?.rows[0]?.courses ?? [];

  const jsonLd = [
    {
      "@type": "WebApplication",
      "@id": `${SITE_URL}/#app`,
      name: "CampusLoop",
      url: SITE_URL,
      applicationCategory: "SocialNetworkingApplication",
      operatingSystem: "Web",
      description: DESCRIPTION,
      offers: { "@type": "Offer", price: "0", priceCurrency: "INR" },
    },
    {
      "@type": "VideoObject",
      "@id": `${SITE_URL}/#video`,
      name: LAUNCH_VIDEO.heading,
      description: LAUNCH_VIDEO.description,
      thumbnailUrl: [`${SITE_URL}${LAUNCH_VIDEO.poster}`],
      uploadDate: LAUNCH_VIDEO.uploadDate,
      contentUrl: `${SITE_URL}${LAUNCH_VIDEO.src}`,
      embedUrl: `${SITE_URL}/#video`,
      width: LAUNCH_VIDEO.width,
      height: LAUNCH_VIDEO.height,
      inLanguage: "en-IN",
      publisher: { "@id": `${SITE_URL}/#organization` },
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
    ...(showcase.length > 0
      ? [
          {
            "@type": "ItemList",
            "@id": `${SITE_URL}/#courses`,
            name: "Free courses on CampusLoop",
            itemListElement: showcase.slice(0, LANDING_COURSE_COUNT).map((c, i) => ({
              "@type": "ListItem",
              position: i + 1,
              url: `${SITE_URL}/courses/${c.slug}`,
              name: c.title,
            })),
          },
        ]
      : []),
  ];

  return (
    <MarketingShell nav={<LandingNav />}>
      <PwaLaunchRedirect />
      <JsonLd data={jsonLd} />
      <LandingPage courses={showcase} stats={stats} />
    </MarketingShell>
  );
}

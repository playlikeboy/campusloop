import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { GuideArticle } from "@/features/guide/components/guide-article";
import { CTABand } from "@/features/marketing/components/system";
import { MarketingShell } from "@/features/shell/components/marketing-shell";
import { GUIDES, getGuide, getGuideSlugs } from "@/lib/guide";
import { breadcrumbJsonLd, buildMetadata, SITE_URL } from "@/lib/seo";
import { fitDescription, fitTitle } from "@/lib/seo/describe";
import { JsonLd } from "@/lib/seo/json-ld-script";

export const dynamicParams = false;

export function generateStaticParams() {
  return getGuideSlugs().map((slug) => ({ slug }));
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const g = getGuide(slug);
  if (!g) notFound();
  return buildMetadata({
    title: fitTitle(`${g.title} guide`),
    description: fitDescription(g.summary, [g.purpose, `Step-by-step CampusLoop guide to ${g.title.toLowerCase()}`]),
    path: `/guide/${g.slug}`,
    type: "article",
    modifiedTime: g.updated,
    keywords: g.keywords,
  });
}

export default async function GuidePage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const g = getGuide(slug);
  if (!g) notFound();

  const idx = GUIDES.findIndex((x) => x.slug === g.slug);
  const related = g.related.map((r) => getGuide(r)).filter((x): x is NonNullable<typeof x> => Boolean(x));
  const url = `${SITE_URL}/guide/${g.slug}`;

  return (
    <MarketingShell>
      <JsonLd
        data={[
          {
            "@type": "HowTo",
            name: `How to use ${g.title} on CampusLoop`,
            description: g.summary,
            url,
            dateModified: g.updated,
            step: g.howToUse.map((text, i) => ({ "@type": "HowToStep", position: i + 1, text })),
          },
          {
            "@type": "FAQPage",
            mainEntity: g.faq.map((f) => ({
              "@type": "Question",
              name: f.q,
              acceptedAnswer: { "@type": "Answer", text: f.a },
            })),
          },
          breadcrumbJsonLd([
            { name: "Guide", path: "/guide" },
            { name: g.title, path: `/guide/${g.slug}` },
          ]),
        ]}
      />
      <div className="mx-auto w-full max-w-3xl px-[var(--gutter)] py-10 sm:py-14">
        <GuideArticle guide={g} prev={GUIDES[idx - 1]} next={GUIDES[idx + 1]} related={related} />
      </div>
      <CTABand
        title={`Try ${g.title} on your campus.`}
        lede="Free, with any email."
        primaryHref="/sign-up"
        primaryLabel="Join free"
        secondaryHref="/guide"
        secondaryLabel="All guides"
      />
    </MarketingShell>
  );
}

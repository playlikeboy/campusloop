import type { Course } from "@/server/db/schema";
import { absoluteUrl, SITE_URL } from "@/lib/seo/constants";
import { type CourseFact, courseLanguageCode } from "./course-facts";

/** Schema.org nodes for the course page. Only facts the page itself shows. */

function providerNode(c: Course) {
  if (c.source === "CS50") return { "@type": "Organization", name: "Harvard University (CS50)", sameAs: c.sourceUrl };
  if (c.provider) return { "@type": "Organization", name: c.provider, ...(c.sourceUrl ? { sameAs: c.sourceUrl } : {}) };
  return { "@type": "Organization", name: "CampusLoop", sameAs: SITE_URL };
}

export function courseJsonLd(c: Course): Record<string, unknown> {
  const inLanguage = courseLanguageCode(c);
  return {
    "@context": "https://schema.org",
    "@type": "Course",
    name: c.title,
    description: c.subtitle ?? c.description.slice(0, 300),
    url: absoluteUrl(`/courses/${c.slug}`),
    provider: providerNode(c),
    isAccessibleForFree: true,
    ...(inLanguage ? { inLanguage } : {}),
    ...(c.license?.includes("BY-NC-SA") ? { license: "https://creativecommons.org/licenses/by-nc-sa/4.0/" } : {}),
    ...(c.ratingCount > 0
      ? {
          aggregateRating: {
            "@type": "AggregateRating",
            ratingValue: c.ratingAvg.toFixed(1),
            ratingCount: c.ratingCount,
          },
        }
      : {}),
    ...(c.thumbnailUrl?.startsWith("https://") ? { image: c.thumbnailUrl } : {}),
    hasCourseInstance: {
      "@type": "CourseInstance",
      courseMode: "online",
      courseWorkload: `PT${Math.max(1, Math.round(c.durationSec / 3600))}H`,
    },
    offers: { "@type": "Offer", price: 0, priceCurrency: "INR", category: "Free" },
  };
}

/** FAQPage from the "Before you start" rows. Only for published courses in the catalog; others stay out of search. */
export function courseFaqJsonLd(
  c: Pick<Course, "slug" | "status" | "listed">,
  facts: CourseFact[]
): Record<string, unknown> | null {
  if (c.status !== "PUBLISHED" || !c.listed || facts.length === 0) return null;
  return {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    "@id": `${absoluteUrl(`/courses/${c.slug}`)}#faq`,
    mainEntity: facts.map((f) => ({
      "@type": "Question",
      name: f.question,
      acceptedAnswer: { "@type": "Answer", text: f.answer },
    })),
  };
}

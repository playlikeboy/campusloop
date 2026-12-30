import { ArrowRight } from "lucide-react";
import Link from "next/link";
import { AttendanceCalculator } from "@/features/academics/components/attendance-calculator";
import { MarketingShell } from "@/features/shell/components/marketing-shell";
import { absoluteUrl, breadcrumbJsonLd, buildMetadata, ogImageUrl } from "@/lib/seo";
import { JsonLd } from "@/lib/seo/json-ld-script";

const PATH = "/tools/attendance";
const DESCRIPTION =
  "Type the classes held and attended. See at once how many classes you need for 75% attendance, or how many you can skip. Any other target works too.";

export const metadata = buildMetadata({
  title: "Attendance calculator for 75% or any target",
  description: DESCRIPTION,
  path: PATH,
  image: ogImageUrl("How many classes can you skip?", "Attendance calculator"),
});

const FAQS = [
  {
    q: "How many classes do I need for 75% attendance?",
    a: "Take 75% of the classes held, subtract the classes you attended, and divide by 0.25. Round up. With 40 held and 28 attended: 30 minus 28 is 2, and 2 divided by 0.25 is 8. After 8 classes in a row you have 36 of 48, which is 75%.",
  },
  {
    q: "How many classes can I skip and stay at 75%?",
    a: "Subtract 75% of the classes held from the classes you attended, and divide by 0.75. Round down. With 40 held and 34 attended: 34 minus 30 is 4, and 4 divided by 0.75 is 5.33. You can skip 5 classes.",
  },
  {
    q: "How do I work out my attendance percentage?",
    a: "Divide the classes you attended by the classes held and multiply by 100. 28 of 40 is 70%.",
  },
  {
    q: "What if my college asks for another percentage?",
    a: "Change the target. Colleges also count in different ways: some look at each subject, some at all subjects together. Use the numbers from your college portal, and run each subject by itself when it counts by itself.",
  },
];

const LINKS = [
  { href: "/academics", title: "Notes and past papers", body: "For the classes you missed. Free, by branch and semester." },
  { href: "/originals/seventy-five", title: "Seventy-Five, the series", body: "Two students share one attendance and must reach 75%. One minute an episode." },
];

export default function AttendancePage() {
  return (
    <MarketingShell>
      <JsonLd
        data={[
          breadcrumbJsonLd([{ name: "Attendance calculator", path: PATH }]),
          {
            "@type": "WebApplication",
            name: "Attendance calculator",
            url: absoluteUrl(PATH),
            description: DESCRIPTION,
            applicationCategory: "EducationalApplication",
            operatingSystem: "Any",
            browserRequirements: "Requires JavaScript",
            isAccessibleForFree: true,
            offers: { "@type": "Offer", price: "0", priceCurrency: "INR" },
          },
          {
            "@type": "FAQPage",
            mainEntity: FAQS.map(({ q, a }) => ({ "@type": "Question", name: q, acceptedAnswer: { "@type": "Answer", text: a } })),
          },
        ]}
      />
      <div className="mx-auto flex max-w-[var(--container-read)] flex-col gap-8 px-[var(--gutter)] py-6 lg:py-14">
        <header className="flex flex-col gap-3">
          <h1 className="text-(length:--text-display-s) leading-none text-balance text-fg">Attendance calculator</h1>
          <p className="text-lg text-pretty text-fg-muted">How many classes you need for 75%, or how many you can skip.</p>
        </header>
        <AttendanceCalculator />
        <ul className="grid gap-3 sm:grid-cols-2">
          {LINKS.map(({ href, title, body }) => (
            <li key={href}>
              <Link href={href} className="flex h-full items-center justify-between gap-4 rounded-lg border border-border bg-surface px-4 py-3 transition-ui hover:bg-surface-muted">
                <span>
                  <span className="block font-semibold text-fg">{title}</span>
                  <span className="block text-sm text-fg-muted">{body}</span>
                </span>
                <ArrowRight aria-hidden="true" className="size-5 shrink-0 text-fg-muted" />
              </Link>
            </li>
          ))}
        </ul>
        <section aria-labelledby="how" className="flex flex-col gap-6">
          <h2 id="how" className="text-(length:--text-section) leading-none text-fg">
            How it works
          </h2>
          {FAQS.map(({ q, a }) => (
            <div key={q} className="flex flex-col gap-1.5">
              <h3 className="text-lg font-semibold text-fg">{q}</h3>
              <p className="text-pretty text-fg-muted">{a}</p>
            </div>
          ))}
        </section>
      </div>
    </MarketingShell>
  );
}

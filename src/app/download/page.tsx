import { AppWindow, Check, Globe, Zap } from "lucide-react";
import Link from "next/link";
import { PageIntro } from "@/features/marketing/components/page-hero";
import { MarketingShell } from "@/features/shell/components/marketing-shell";
import { breadcrumbJsonLd, buildMetadata, SITE_URL } from "@/lib/seo";
import { JsonLd } from "@/lib/seo/json-ld-script";
import type { ApkVariant } from "@/lib/browser/ga4";
import { ApkDownloadButton } from "@/features/site/components/apk-download-button";

export const metadata = buildMetadata({
  title: "Android app (beta)",
  description:
    "Try the CampusLoop Android betas: the fast native app, the web app, or the Chrome app with every website feature, Google sign-in and notifications. Free, Android only for now.",
  path: "/download",
});

const BETAS: {
  variant: ApkVariant;
  name: string;
  icon: typeof Zap;
  summary: string;
  points: string[];
  file: string;
  cta: string;
}[] = [
  {
    variant: "expo",
    name: "CampusLoop app (beta)",
    icon: Zap,
    summary: "Built natively for Android. Faster and smoother, but it has fewer features than the website for now.",
    points: ["Quick to open and scroll", "Some website features are not in it yet", "Gets new features as we build them"],
    file: "campusloop-beta.apk",
    cta: "Download the app",
  },
  {
    variant: "capacitor",
    name: "CampusLoop Web app (beta)",
    icon: Globe,
    summary: "The campusloop.space website in its own app. Every feature of the website, always up to date.",
    points: [
      "Everything the website has, on day one",
      "Needs the internet, like the website",
      "Google sign-in opens your browser for a moment",
      "No push notifications yet",
    ],
    file: "campusloop-web-beta.apk",
    cta: "Download the web app",
  },
  {
    variant: "twa",
    name: "CampusLoop Chrome app (beta)",
    icon: AppWindow,
    summary: "Runs on Chrome. Every website feature, Google sign-in and notifications work.",
    points: ["Everything the website has, always up to date", "Needs Chrome on your phone", "Needs the internet, like the website"],
    file: "campusloop-twa-beta.apk",
    cta: "Download the Chrome app",
  },
];

const STEPS = [
  {
    title: "Allow installs from your browser",
    body: "Android asks once. Tap Settings on the prompt and turn on “Allow from this source” for Chrome (or the browser you used).",
  },
  {
    title: "Open the file",
    body: "Open the file (campusloop-beta.apk, campusloop-web-beta.apk or campusloop-twa-beta.apk) from your notifications or the Downloads folder, then tap Install.",
  },
  {
    title: "Sign in",
    body: "Open the app and sign in with the same account you use on the website. Everything is already there.",
  },
];

export default function DownloadPage() {
  return (
    <MarketingShell>
      <JsonLd
        data={[
          {
            "@type": "WebPage",
            name: "CampusLoop Android app (beta)",
            url: `${SITE_URL}/download`,
            inLanguage: "en-IN",
            publisher: { "@id": `${SITE_URL}/#organization` },
          },
          breadcrumbJsonLd([{ name: "Android app", path: "/download" }]),
        ]}
      />
      <div className="mx-auto w-full max-w-3xl px-[var(--gutter)] py-12 sm:py-16">
        <PageIntro
          title="CampusLoop on your phone"
          lede="Three Android betas, all free. Install one or all of them: they sit side by side on your phone. They are early, so tell us when something breaks."
        />

        <section aria-labelledby="betas-title" className="mt-10">
          <h2 id="betas-title" className="text-2xl text-fg">
            Pick an app
          </h2>
          <ul className="mt-4 divide-y divide-border rounded-lg border border-border bg-surface">
            {BETAS.map((beta) => {
              const Icon = beta.icon;
              const titleId = `beta-${beta.variant}`;
              return (
                <li key={beta.variant}>
                  <article aria-labelledby={titleId} className="flex flex-col gap-4 p-5 sm:flex-row sm:gap-5 sm:p-6">
                    <span className="flex size-12 shrink-0 items-center justify-center rounded-lg border border-brand-subtle-border bg-brand-subtle text-brand-text">
                      <Icon className="size-6" aria-hidden />
                    </span>
                    <div className="min-w-0 flex-1">
                      <h3 id={titleId} className="text-xl text-fg">
                        {beta.name}
                      </h3>
                      <p className="mt-1 max-w-prose text-sm text-fg-muted">{beta.summary}</p>
                      <ul className="mt-3 space-y-1.5">
                        {beta.points.map((point) => (
                          <li key={point} className="flex items-start gap-1.5 text-sm text-fg-muted">
                            <Check className="mt-0.5 size-4 shrink-0 text-brand-text" aria-hidden />
                            {point}
                          </li>
                        ))}
                      </ul>
                      <div className="mt-4">
                        <ApkDownloadButton variant={beta.variant} label={beta.cta} />
                        <p className="mt-2 text-xs text-fg-subtle">{beta.file} · Android only</p>
                      </div>
                    </div>
                  </article>
                </li>
              );
            })}
          </ul>
        </section>

        <section aria-labelledby="install-title" className="mt-12">
          <h2 id="install-title" className="text-2xl text-fg">
            How to install
          </h2>
          <ol className="mt-4 divide-y divide-border rounded-lg border border-border bg-surface">
            {STEPS.map((step, i) => (
              <li key={step.title} className="flex gap-4 p-5 sm:p-6">
                <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-brand-subtle font-semibold tabular-nums text-brand-text">
                  {i + 1}
                </span>
                <div className="min-w-0">
                  <h3 className="font-sans text-base font-semibold text-fg">{step.title}</h3>
                  <p className="mt-1 text-sm text-fg-muted [overflow-wrap:anywhere]">{step.body}</p>
                </div>
              </li>
            ))}
          </ol>
        </section>

        <section aria-labelledby="iphone-title" className="mt-12 rounded-lg bg-surface-muted p-5 sm:p-6">
          <h2 id="iphone-title" className="font-sans text-base font-semibold text-fg">
            On an iPhone?
          </h2>
          <p className="mt-1 text-sm text-fg-muted">
            There is no iPhone app yet. Open campusloop.space in Safari, tap Share, then “Add to Home Screen”. It works like
            an app.
          </p>
        </section>

        <p className="mt-8 text-sm text-fg-muted">
          All three apps follow the same{" "}
          <Link href="/privacy" className="font-semibold text-brand-text underline underline-offset-4">
            privacy policy
          </Link>{" "}
          as the website.
        </p>
      </div>
    </MarketingShell>
  );
}

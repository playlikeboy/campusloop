import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import { Suspense } from "react";
import { GoogleAnalyticsScripts, GoogleAnalyticsTracker } from "@/features/analytics/components/google-analytics";
import { ReferralTracker } from "@/features/analytics/components/referral-tracker";
import { SWRProvider } from "@/features/session/components/swr-provider";
import { SeasonProvider } from "@/features/seasons/components/season-provider";
import { PWAInstallBanner } from "@/features/pwa/components/pwa-install-banner";
import { OfflineIndicator } from "@/features/shell/components/offline-indicator";
import { RouteProgress } from "@/ui/route-progress";
import { AppToaster } from "@/ui/toaster";
import { buildSeasonBootScript, buildSeasonCss } from "@/lib/seasons/css";
import {
  DEFAULT_OG_IMAGE,
  organizationJsonLd,
  SITE_DESCRIPTION,
  SITE_LOCALE,
  SITE_NAME,
  SITE_TITLE,
  SITE_URL,
  TITLE_TEMPLATE,
  TWITTER_HANDLE,
  websiteJsonLd,
} from "@/lib/seo";
import { JsonLd } from "@/lib/seo/json-ld-script";
import "./globals.css";

// Display: heavy, slightly condensed captions (sticker headlines). Body/UI: Figtree.
// Self-hosted variable fonts (no network fetch at build time).
const bricolage = localFont({
  src: "./fonts/bricolage-latin.woff2",
  variable: "--font-bricolage",
  display: "swap",
  weight: "200 800",
  declarations: [{ prop: "font-stretch", value: "75% 100%" }],
});
const figtree = localFont({
  src: "./fonts/figtree-latin.woff2",
  variable: "--font-figtree",
  display: "swap",
  weight: "300 900",
});
const devanagari = localFont({
  src: "./fonts/noto-devanagari.woff2",
  variable: "--font-devanagari",
  display: "swap",
  weight: "400 700",
  preload: false,
});
const jetbrainsMono = localFont({
  src: "./fonts/jetbrains-mono-latin.woff2",
  variable: "--font-mono-custom",
  display: "swap",
  weight: "400 500",
  preload: false,
});

export const viewport: Viewport = {
  themeColor: [
    // ds-allow: theme-color meta needs literal hex (mirrors --bg light)
    { media: "(prefers-color-scheme: light)", color: "#FFFFFF" },
    // ds-allow: theme-color meta needs literal hex (mirrors --bg dark)
    { media: "(prefers-color-scheme: dark)", color: "#0D0A17" },
  ],
  width: "device-width",
  initialScale: 1,
  userScalable: true,
  viewportFit: "cover",
  interactiveWidget: "resizes-content",
};

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: { default: SITE_TITLE, template: TITLE_TEMPLATE },
  description: SITE_DESCRIPTION,
  applicationName: SITE_NAME,
  authors: [{ name: "CampusLoop Team", url: `${SITE_URL}/about` }],
  manifest: "/manifest.json",
  appleWebApp: {
    capable: true,
    statusBarStyle: "black-translucent",
    title: "CampusLoop",
  },
  other: {
    "mobile-web-app-capable": "yes",
    "apple-mobile-web-app-capable": "yes",
  },
  formatDetection: {
    email: false,
    address: false,
    telephone: false,
  },
  icons: {
    icon: [
      { url: "/favicon.svg", type: "image/svg+xml" },
      { url: "/icons/icon-192x192.png", sizes: "192x192", type: "image/png" },
      { url: "/icons/icon-512x512.png", sizes: "512x512", type: "image/png" },
    ],
    apple: [{ url: "/apple-touch-icon.png", sizes: "180x180", type: "image/png" }],
  },
  robots: {
    index: true,
    follow: true,
    nocache: false,
    googleBot: {
      index: true,
      follow: true,
      noimageindex: false,
      "max-video-preview": -1,
      "max-image-preview": "large",
      "max-snippet": -1,
    },
  },
  // No canonical and no og:url here: a page that sets none would inherit them and point at the home page.
  alternates: { types: { "application/rss+xml": `${SITE_URL}/feed.xml` } },
  openGraph: {
    title: SITE_TITLE,
    description: SITE_DESCRIPTION,
    siteName: SITE_NAME,
    locale: SITE_LOCALE,
    type: "website",
    images: [DEFAULT_OG_IMAGE],
  },
  twitter: {
    card: "summary_large_image",
    title: SITE_TITLE,
    description: SITE_DESCRIPTION,
    creator: TWITTER_HANDLE,
    images: [DEFAULT_OG_IMAGE.url],
  },
  category: "social networking",
  ...(process.env.NEXT_PUBLIC_GOOGLE_SITE_VERIFICATION || process.env.NEXT_PUBLIC_BING_SITE_VERIFICATION
    ? {
        verification: {
          ...(process.env.NEXT_PUBLIC_GOOGLE_SITE_VERIFICATION
            ? { google: process.env.NEXT_PUBLIC_GOOGLE_SITE_VERIFICATION }
            : {}),
          ...(process.env.NEXT_PUBLIC_BING_SITE_VERIFICATION
            ? {
                other: {
                  "msvalidate.01": process.env.NEXT_PUBLIC_BING_SITE_VERIFICATION,
                },
              }
            : {}),
        },
      }
    : {}),
};

// Built once per server start: the registry is static.
const SEASON_CSS = buildSeasonCss();

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  // No season lookup here: this layout wraps static pages, and a database read made them all
  // revalidate and hang. The boot script picks the season by date before first paint, and
  // SeasonProvider applies the admin setting from /api/season.

  return (
    <html
      lang="en"
      data-scroll-behavior="smooth"
      className={`font-sans antialiased ${bricolage.variable} ${figtree.variable} ${devanagari.variable} ${jetbrainsMono.variable}`}
      style={{
        ["--font-body" as string]:
          "var(--font-figtree), var(--font-devanagari), ui-sans-serif, system-ui, sans-serif",
        ["--font-display" as string]:
          "var(--font-bricolage), var(--font-devanagari), ui-sans-serif, system-ui, sans-serif",
      }}
      suppressHydrationWarning
    >
      <head>
        <link rel="dns-prefetch" href="https://skill.hexclave.com" />
        <link rel="dns-prefetch" href="https://api.dicebear.com" />
        <link rel="icon" href="/favicon.svg" type="image/svg+xml" />
        <link rel="manifest" href="/manifest.json" />
        <link rel="author" href="/humans.txt" />
        <link rel="help" href="/llms.txt" />
        <meta name="apple-mobile-web-app-capable" content="yes" />
        <meta name="apple-mobile-web-app-status-bar-style" content="black-translucent" />
        <meta name="apple-mobile-web-app-title" content="CampusLoop" />
        <meta name="mobile-web-app-capable" content="yes" />
        {/* ds-allow: theme-color meta needs literal hex */}
        <meta name="theme-color" content="#0D0A17" media="(prefers-color-scheme: dark)" />
        {/* ds-allow: theme-color meta needs literal hex */}
        <meta name="theme-color" content="#FFFFFF" media="(prefers-color-scheme: light)" />
        <JsonLd
          data={[
            { ...organizationJsonLd(), founder: { "@type": "Person", name: "Shaswat Raj" } },
            websiteJsonLd(),
          ]}
        />
        <link rel="preconnect" href="https://api.dicebear.com" crossOrigin="anonymous" />
        <link rel="preconnect" href="https://images.unsplash.com" crossOrigin="anonymous" />
        <link rel="dns-prefetch" href="https://api.dicebear.com" />
        <link rel="dns-prefetch" href="https://images.unsplash.com" />
        {/* Season colours for every season in src/config/seasons.ts, scoped by html[data-season]. */}
        <style id="season-themes" dangerouslySetInnerHTML={{ __html: SEASON_CSS }} />
        <script
          dangerouslySetInnerHTML={{
            __html: buildSeasonBootScript("auto", { allowQueryPreview: process.env.NODE_ENV === "development" }),
          }}
        />
        <script
          dangerouslySetInnerHTML={{
            __html: `
              if (typeof window !== 'undefined' && !window.__name) {
                window.__name = function(fn, name) {
                  try {
                    return Object.defineProperty(fn, 'name', { value: name, configurable: true });
                  } catch (_) {
                    return fn;
                  }
                };
              }

              try {
                if (localStorage.getItem('cl_theme') === 'dark' || (!localStorage.getItem('cl_theme') && window.matchMedia('(prefers-color-scheme: dark)').matches)) {
                  document.documentElement.classList.add('dark');
                } else {
                  document.documentElement.classList.remove('dark');
                }
              } catch (_) {}
              
              if ('serviceWorker' in navigator) {
                window.addEventListener('load', () => {
                  navigator.serviceWorker.register('/sw.js').catch(err => console.error('SW registration failed:', err));
                });
              }
            `,
          }}
        />
      </head>
      <body className="antialiased font-sans" suppressHydrationWarning>
        <GoogleAnalyticsScripts />
        {/* No auth SDK here: it is about 400 KB of JavaScript, and only the sign-in form and /handler
            need it (src/features/auth/components/sdk-auth-form.tsx, src/app/handler/layout.tsx). */}
        <SWRProvider>
          <SeasonProvider seasonId={null} now={0}>
            <Suspense fallback={null}>
              <ReferralTracker />
              <GoogleAnalyticsTracker />
            </Suspense>
            <RouteProgress />
            <OfflineIndicator />
            {/* Clip sideways overflow here, not on html/body: Android Chrome ignores clip on
                the root and zooms the whole page out when one element is too wide.
                clip (not hidden) keeps position: sticky working. */}
            <div className="overflow-x-clip">{children}</div>
            <PWAInstallBanner />
            <AppToaster />
          </SeasonProvider>
        </SWRProvider>
      </body>
    </html>
  );
}

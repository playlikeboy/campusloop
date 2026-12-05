import type { MetadataRoute } from "next";
import { SITE_URL } from "@/lib/seo/constants";

// Metadata routes cannot set response headers; regenerate at most hourly instead.
export const revalidate = 3600;

/**
 * Everything not listed here is crawlable by default, so there are no Allow
 * rules. Each Disallow below is a route whose pages also carry meta noindex
 * and are absent from every sitemap — see docs/fix/SEO_MATRIX.md.
 * When a page uses `buildMetadata({ noindex: true })` or `privateMetadata()`
 * from "@/lib/seo", add its path prefix here too.
 */
/**
 * AI policy, one rule for everyone:
 * - AI search engines and "fetch this link for the user" agents (OAI-SearchBot,
 *   ChatGPT-User, Claude-SearchBot, Claude-User, PerplexityBot, ...) are treated
 *   like any search engine: they follow the `*` group, so they may read public
 *   pages and never the private paths. They get no group of their own, because
 *   a named group replaces the `*` group for that crawler.
 * - Crawlers that collect pages to train models are blocked everywhere.
 *
 * Cloudflare's "Managed robots.txt" prepends its own block to this file in
 * production (a second `User-agent: *` group plus Disallow: / for the AI user
 * agents above). That contradicts this policy and should be turned off in the
 * dashboard; this file is then the whole robots.txt.
 */
const AI_TRAINING_CRAWLERS = [
  "GPTBot",
  "ClaudeBot",
  "anthropic-ai",
  "CCBot",
  "Google-Extended",
  "Applebot-Extended",
  "Bytespider",
  "meta-externalagent",
  "Amazonbot",
  "cohere-ai",
  "MistralAI-Training",
  "Diffbot",
  "omgili",
];

const PRIVATE_PATHS = [
        "/courses?*",
        "/courses/category/*?*",
        "/admin",
        "/admin-login",
        "/api/",
        "/app/",
        "/feeds",
        "/chat",
        "/notifications",
        "/settings",
        "/saved",
        "/profile",
        "/@",
        "/confessions",
        "/dating",
        "/matching",
        "/crush",
        "/onboarding",
        "/academics/study-material/saved",
        "/academics/study-material/upload",
        "/handler/",
        "/invalid-email",
        "/logout",
        "/oauth/",
        "/search",
        "/explore?q=",
        "/birthdays",
        "/story/",
        "/courses/my",
        "/courses/new",
        "/developer/apps",
        "/communities/new",
        "/buy-and-sell/new",
        "/events/manage/",
];

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      { userAgent: "*", disallow: PRIVATE_PATHS },
      { userAgent: AI_TRAINING_CRAWLERS, disallow: "/" },
    ],
    // No `host`: it is a Yandex-only directive that other parsers flag as invalid.
    sitemap: `${SITE_URL}/sitemap.xml`,
  };
}

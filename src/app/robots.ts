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
 * AI search engines and "fetch this link for the user" agents. They may read every
 * public page (same private paths blocked as for everyone). Training crawlers
 * (GPTBot, ClaudeBot, CCBot, Google-Extended) are not listed and stay blocked by the
 * Cloudflare managed rules.
 */
const AI_READERS = [
  "OAI-SearchBot",
  "ChatGPT-User",
  "Claude-SearchBot",
  "Claude-User",
  "PerplexityBot",
  "Perplexity-User",
  "MistralAI-User",
  "Google-Agent",
  "DuckAssistBot",
  "Applebot",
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
      { userAgent: AI_READERS, allow: "/", disallow: PRIVATE_PATHS },
    ],
    sitemap: `${SITE_URL}/sitemap.xml`,
    host: SITE_URL,
  };
}

import type { NextConfig } from "next";
import { initOpenNextCloudflareForDev } from "@opennextjs/cloudflare";

if (process.env.NODE_ENV === "development") {
  initOpenNextCloudflareForDev();
}

const nextConfig: NextConfig = {
  compress: true,
  poweredByHeader: false,
  // Resolve metadata before the first byte for every visitor, not only bots.
  // With streaming metadata the 200 status is sent before generateMetadata or
  // the page can call notFound(), so missing profiles, posts and events came
  // back as soft 404s (HTTP 200 + noindex).
  htmlLimitedBots: /.*/,
  experimental: {
    staleTimes: {
      dynamic: 180,
      static: 600,
    },
    // ── Build memory budget ──
    webpackMemoryOptimizations: true,
    webpackBuildWorker: true,
    memoryBasedWorkersCount: true,
    optimizePackageImports: [
      // Server code imports only `HexclaveServerApp`. Without this, every page that checks the
      // session also shipped the SDK's whole client UI (about 400 KB compressed).
      "@hexclave/next",
      "lucide-react",
      "framer-motion",
      "motion",
      "date-fns",
      "@tiptap/react",
      "@tiptap/starter-kit",
      "sonner",
      "swr",
      "@radix-ui/react-icons",
      "@animateicons/react",
    ],
  },
  images: {
    formats: ["image/avif", "image/webp"],
    remotePatterns: [
      { protocol: "https", hostname: "media.giphy.com" },
      { protocol: "https", hostname: "i.giphy.com" },
      { protocol: "https", hostname: "i.ibb.co" },
      { protocol: "https", hostname: "images.unsplash.com" },
      { protocol: "https", hostname: "avatars.githubusercontent.com" },
      { protocol: "https", hostname: "api.dicebear.com" },
    ],
  },
  async headers() {
    return [
      {
        // Login with CampusLoop consent screen must never be framed (clickjacking).
        source: "/oauth/:path*",
        headers: [
          { key: "Content-Security-Policy", value: "frame-ancestors 'none'" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Referrer-Policy", value: "no-referrer" },
        ],
      },
      {
        source: "/icons/:path*",
        headers: [
          {
            key: "Cache-Control",
            value: "public, max-age=31536000, immutable",
          },
        ],
      },
      {
        // Launch video, poster and captions (Workers assets use public/_headers in production).
        // Unversioned filenames, so a week plus SWR rather than immutable.
        source: "/launch/:path*",
        headers: [
          {
            key: "Cache-Control",
            value: "public, max-age=604800, stale-while-revalidate=2592000",
          },
          { key: "Accept-Ranges", value: "bytes" },
        ],
      },
      {
        source: "/sw.js",
        headers: [
          {
            key: "Cache-Control",
            value: "public, max-age=0, must-revalidate",
          },
          {
            key: "Service-Worker-Allowed",
            value: "/",
          },
        ],
      },
      {
        source: "/manifest.json",
        headers: [
          {
            key: "Content-Type",
            value: "application/manifest+json",
          },
          {
            key: "Cache-Control",
            value: "public, max-age=86400, stale-while-revalidate=604800",
          },
        ],
      },
      {
        source: "/:path*",
        headers: [
          {
            key: "X-DNS-Prefetch-Control",
            value: "on",
          },
          {
            key: "Strict-Transport-Security",
            value: "max-age=63072000; includeSubDomains; preload",
          },
          {
            key: "X-Content-Type-Options",
            value: "nosniff",
          },
          {
            key: "X-Frame-Options",
            value: "SAMEORIGIN",
          },
          {
            key: "Referrer-Policy",
            value: "strict-origin-when-cross-origin",
          },
          {
            key: "Permissions-Policy",
            value: "camera=(self), microphone=(self), geolocation=(), interest-cohort=()",
          },
          {
            key: "X-Permitted-Cross-Domain-Policies",
            value: "none",
          },
          {
            key: "X-XSS-Protection",
            value: "1; mode=block",
          },
        ],
      },
    ];
  },
  async redirects() {
    return [
      {
        // Academics moved under /academics/study-material (Oct 2026); /academics is now the hub.
        source: "/academics/:path((?!study-material).+)",
        destination: "/academics/study-material/:path",
        permanent: true,
      },
      {
        source: "/c/:id",
        destination: "/communities/:id",
        permanent: true,
      },
      {
        source: "/discover",
        destination: "/explore",
        permanent: true,
      },
      {
        source: "/search",
        destination: "/explore",
        permanent: true,
      },
      {
        source: "/app",
        destination: "/feeds",
        permanent: true,
      },
      {
        source: "/u/:username",
        destination: "/@:username",
        permanent: true,
      },
      {
        source: "/academics/playlists",
        destination: "/academics",
        permanent: false,
      },
      // Old and duplicate app routes. Keep in sync with LEGACY_ROUTE_REDIRECTS
      // in src/constants/navigation.ts. Query strings are passed through.
      ...[
        ["/streak", "/streaks"],
        ["/ecosystem", "/more"],
        ["/overview", "/pitch"],
        ["/dating", "/matching"],
        ["/dating/discover", "/matching"],
        ["/dating/:path(filters|likes|matches|requests|settings)", "/matching/:path"],
      ].map(([source, destination]) => ({ source, destination, permanent: true })),
      // Focus release (Nov 2026): campus list pages merged into /board, and
      // removed features (random chat, gaming, atlas, living, capsules, AI,
      // marketplace, merchant portal) send visitors to the nearest kept page.
      // Temporary so the paths can be reused later. Only the list index pages
      // of the board sections redirect; /new and detail pages stay.
      ...[
        ["/rideshare", "/board?tab=rides"],
        ["/ride-share", "/board?tab=rides"],
        ["/housing", "/board?tab=housing"],
        ["/housing-and-flats", "/board?tab=housing"],
        ["/lost-and-found", "/board?tab=lost-found"],
        ["/buy-and-sell", "/board?tab=sell"],
        ["/living/:path*", "/board"],
        ["/utilities", "/board"],
        ["/campus", "/board"],
        ["/hub", "/board"],
        ["/global", "/feeds"],
        ["/polls", "/posts/POLL"],
        ["/random/:path*", "/feeds"],
        ["/gaming/:path*", "/feeds"],
        ["/gaming-arena", "/feeds"],
        ["/atlas/:path*", "/feeds"],
        ["/capsule/:path*", "/feeds"],
        ["/ai/:path*", "/feeds"],
        ["/marketplace/:path*", "/feeds"],
        ["/merchant-portal/:path*", "/"],
        ["/admin/marketplace/:path*", "/admin"],
        ["/docs/time-capsule", "/docs"],
        [
          "/guide/:slug(random-loop|gaming|time-capsule|campus-ai-and-atlas|campus-marketplace|online-payments|bike-rentals|merchant-portal)",
          "/guide",
        ],
      ].map(([source, destination]) => ({ source, destination, permanent: false })),
    ];
  },
};

export default nextConfig;

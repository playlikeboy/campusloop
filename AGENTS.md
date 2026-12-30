# 🤖 AGENTS.md — CampusLoop Instructions for AI Agents & Developers

Welcome to **CampusLoop**, a campus social network for college students worldwide, built for Next.js 16 (App Router), Cloudflare Workers, Neon PostgreSQL, Drizzle ORM, and Hexclave Auth.

---

## 🎯 Main Motive & Core Capabilities

CampusLoop is designed to empower college students with a safe, engaging, and feature-rich campus platform:
- **Campus Feed (`/feeds`)**: Dynamic feed supporting Confessions, Polls, Questions, Hashtags, and Twitter-style Reposts/Quotes.
- **Explore (`/explore`)**: Search people, posts, colleges and hashtags. The feed itself switches between your campus and all colleges worldwide. `/discover` and `/search` redirect here.
- **Stories / Vibes (`/stories/new`)**: 24-hour visual campus vibe sharing with interactive fullscreen viewer.
- **Campus Match (`/matching`)**: Swipe deck for connecting with verified fellow students, filtered by gender & scope.
- **Campus Directory (`/colleges`)**: About 35,000 college hubs in 199 countries, with instant search and a request form (`/college-request`) for missing ones. Read the live count from `getPublicStats()`; never hardcode it.
- **Sub-Hubs & Communities (`/communities`)**: Student-created interest groups and discussion spaces.
- **Clout & Gamification**: Loop Points (LP) system rewarding engagement, invites, and unlocking verified status.
- **Admin Moderation (`/admin`)**: Content reporting, automated keyword filtering, user management.

---

## 📌 Critical Architectural Rules

### 1. Hexclave Management
- User auth, sessions, and verification are handled by **Hexclave**.
- Server-side auth: `hexclaveServerApp.getUser()` in API routes.
- Client-side auth & user profile: `useProfile()` custom hook.
- Reference documentation: https://skill.hexclave.com

### 2. Next.js App Router & Metadata Rule
- **NEVER** add `"use client"` on `page.tsx` or `layout.tsx` when exporting `metadata` or `generateMetadata`.
- Delegate interactive UI to dedicated client component files (e.g. `feed-client.tsx`, `dating-client.tsx`, `post-composer.tsx`).

### 3. High Modularity & Component Architecture
- Keep component files concise (~150-200 lines max).
- Store feature-specific subcomponents in dedicated component folders:
  - `src/components/feed/` — `feed-card-header`, `feed-card-actions`, `feed-card-repost-modal`
  - `src/components/stories/` — `story-avatar-item`, `story-viewer-modal`
  - `src/components/dating/` — `swipe-deck`, `swipe-card`, `dating-match-modal`, `secret-crush-panel`
  - `src/components/explore/` — `explore-client`, `unified-search-view`
  - `src/components/colleges/` — `college-hub-client`, `college-directory-list`, `add-college-modal`
  - `src/components/post/` — `comment-item`, `post-composer-toolbar`
- Do **NOT** inline API fetchers or re-implement standard hooks. Use centralized helpers in `@/lib/api.ts` and custom hooks in `@/hooks/`.

### 4. Database & Drizzle ORM Best Practices
- Schema is centralized in [`src/server/db/schema/index.ts`](src/server/db/schema/index.ts).
- Database connection uses Neon serverless Postgres driver via [`src/server/db/index.ts`](src/server/db/index.ts).
- When querying Drizzle Relational Query Builder (`db.query`), avoid deep self-referential nested relational queries (e.g., `with: { repostOf: { with: { ... } } }`) to prevent worker query cache errors. Batch-fetch relational references when needed.

### 5. Qdrant Cloud Vector Search & Zero-Downtime Fallback Rule
- **Qdrant Vector Database** is integrated for semantic search, related post recommendations, and dating compatibility (`src/lib/qdrant/`).
- **CRITICAL INVARIANT**: Vector DB is strictly an asynchronous enhancement layer. Any query to Qdrant is protected by a strict 600ms timeout and circuit breaker.
- If Qdrant is unavailable, times out, or encounters network errors, the application **MUST gracefully fallback 100% to PostgreSQL relational queries** with zero interruption to users.

### 6. Mobile Bottom Navigation Bar & Anonymity Mode Switcher
- **Mobile Bottom Navigation**: The mobile bottom bar has 4 tabs: **Feed (`/feeds`)**, **Chat (`/chat`)**, **Courses (`/courses`)** and **Notes (`/academics`)**. CampusLoop is a social app first: keep the social tabs in front, and never lead public copy with courses. Guests do not see Chat. They come from `MOBILE_BOTTOM_ITEMS` in `src/config/navigation.ts`, the single source for every nav surface.
- **Anonymity Mode Switcher**: Desktop sidebar and mobile drawer feature a quick switcher between **All Posts & Anon 🎭** and **Public Only (No Anon) 🛡️**. Switching dispatches `campusloop_feed_visibility_change` on the window and saves to `localStorage` + `/api/profile/me` for instant zero-reload timeline filtering.

### 7. Dedicated Full-Page Routes (`page.tsx`) with Maximum SEO Over Popups for Creation & Editing
- **ALWAYS** create dedicated Next.js App Router full-page routes (`page.tsx`) with maximum SEO metadata, OpenGraph tags, JSON-LD Schema.org structured data, Twitter/X-style full-width clean UX, and robust backend/frontend, instead of modal popups for creation and editing workflows (e.g. Note/Resource Upload at `/academics/upload`, Study Playlist creation at `/academics/playlists/new`, Campus Hub posting, community creation, listing creation).
- Popups/modals are strictly forbidden for complex creation and editing forms and are reserved ONLY for micro-interactions (e.g. fast comment reply, quick repost quote, quick reaction).
- Dedicated pages maximize Google/search indexing, utilize 100% of mobile screen real estate, avoid cramped modal scrolling, and enable deep linkability and shareability.

### 8. PeerJS WebRTC Calling & Control vs. Media Plane Isolation
- Control plane (authentication, authorization, session state, ringing timeouts, block verification) runs strictly through Cloudflare Workers and PostgreSQL (`call_sessions` table).
- Media plane (PeerJS, getUserMedia, direct audio/video tracks) connects P2P directly between student browsers. **NEVER** route or relay raw WebRTC media streams through the worker.
- Encapsulate all WebRTC and PeerJS event handling inside `src/features/calls/lib/call-engine.ts` instead of scattering across React components.

### 9. Upstash Redis & User Behavior Personalization
- Low-latency cache, signaling, and user behavior analytics ingestion are supported via Upstash Redis (`@upstash/redis` via `src/server/platform/redis.ts`).
- High-frequency tracking (`trackUserBehavior`) updates real-time user affinity sets (`user:<id>:interests`) in Redis within 5ms, backed asynchronously by durable audit rows in `user_behavior_events`.
- If Redis is unavailable or unconfigured, all endpoints must continue functioning seamlessly with zero disruption.

### 10. Official Social Media Channels Priority
- The single source is `SOCIAL_LINKS` / `SOCIAL_SAME_AS` in `src/config/social.ts`. Never hardcode a social URL in a component, footer, JSON-LD `sameAs` or email template; import the constant.
- Priority order:
  1. **Instagram (Highlighted)**: `https://www.instagram.com/campusloop.space/` (`@campusloop.space`)
  2. **LinkedIn**: `https://www.linkedin.com/company/mycampusloop/` (`CampusLoop`)
  3. **X**: `https://x.com/mycampusloop` (`@mycampusloop`)

### 11. Iconography Standard: Zero Raw Emojis & Professionally Creative Form UX
- **NEVER** use raw emoji characters in UI labels, badges, tabs, buttons, or toast notifications. Emojis look amateurish and inconsistent across platforms.
- **ALWAYS** use `lucide-react` icons or custom animated SVGs (`@/components/ui/animated-icon`).
- The root layout and the app shell (`src/components/shells`, `src/components/navigation`) are on every page, so they must not import `motion/react`, `@animateicons/react` or `@/components/ui/animated-icon` (about 70 KB). Use `AnimatedIcon` from `@/components/ui/motion-icon` and the `cl-*` classes in `globals.css`. A route that uses `motion` wraps its layout in `MotionProvider`. Closed dialogs in the shell load after `useIdle()`.
- **NO Primitive Form UI**: Avoid generic, plain forms with bare inputs. Form experiences must be creatively professional: visual category cards, drag-and-drop file upload with live previews, auto-detection (e.g. Drive permissions), tag generators, and sticky live preview cards with real-time validation checklists.

### 12. Link & Music Embed Engine & Sanitization
- Rich link previews and embedded media players are centralized through `@/lib/embeds.ts` and `@/components/embeds/post-embed-renderer.tsx`.
- Supported providers: **9GAG** (memes, player, `/home` portal), **Spotify** (tracks, playlists, albums), **SoundCloud** (HTML5 player), **Apple Music** (tracks & albums), **YouTube**, **Vimeo**, **Loom**, **CodePen**, **Instagram**.
- **Sanitization**: All RSS and third-party ingested content must be cleaned using `cleanPostHtml` (`@/lib/html-sanitize.ts`) to eliminate raw HTML table artifacts (`<table>`, `<!-- SC_OFF -->`, `&#32;`).
- Post composer features real-time embed extraction, live preview cards, and per-item dismissal.

### 13. Borderless Clean Design & Admin Console Architecture
- **Borderless Aesthetic**: High-density timelines and exploration hubs (`/birthdays`, `/explore`, feed cards) avoid harsh bounding borders. Use subtle tonal backgrounds (`bg-card/60`), soft ambient shadows (`shadow-2xs`), and borderless pill switchers.
- **Admin Operations Hub**: The Admin Console (`/admin`) lists real tools only. Navigation lives in `ADMIN_NAV_SECTIONS` (`src/config/navigation.ts`), which also feeds the mobile drawer and Cmd+K search:
  - **Overview**: Overview (`/admin`), Inbox (`/admin/inbox`), Analytics, Experiments.
  - **Growth**: Colleges, Outreach, Short links, Feed boosts, Reddit import (`/admin/composio`).
  - **Users**: Members, Member access, Developer apps (`/admin/oauth-apps`).
  - **Content**: Moderation, Review queue, Reports, Confessions, Posts, Comments, Study material.
  - **Messaging**: Emails, Nudges, Broadcasts, Polls and Telegram.
  - **AI**: AI personas (`/admin/ai-buddy`).
  - **Settings**: Platform settings, Seasons, System health and the audit log.
  - Never add placeholder pages or hardcoded "healthy/99.9%" stats; every number shown must come from the database.
- **Rate limits**: all public endpoint limits live in `src/server/platform/rate-limits.ts` and are enforced by `src/middleware.ts`. Add a rule there instead of limiting inside a route.
- **Member spam**: a new way to publish text calls `decidePostStatus` (posts), `refuseSpamComment` (comments) or `refuseMemberLink` (no review queue) after `requireProfile` and `requireCapability`. Rules and limits are in `src/server/moderation/link-spam.ts`. Links written by members use `MEMBER_LINK_REL`.
- **Bot check**: a form that works without an account, or creates one, uses `useHumanCheck` in the browser and `verifyHuman` on the server with the same action name (`src/lib/security/`).

### 14. Impeccable Design Guidelines & Quality Floor (https://impeccable.style/#why)
- **Eliminate AI Slop & Cookie-Cutter Layouts**: Never generate repetitive same-size 3-card rows, cheesy gradient-text hero metrics, or faux-brutalist zero-blur block shadows. Interfaces must feel custom-crafted, intentional, and production-grade.
- **Strict Craft Floor Checks**:
  - **Contrast**: Body text and placeholder contrast must strictly satisfy ≥4.5:1 (large text ≥3:1). Never use unreadable washed-out grays.
  - **Depth & Hierarchy**: Declare elevation once (subtle border or soft shadow, never competing double-elevation). Radii stay cohesive (12–16px for cards, pills reserved strictly for small interactive chips).
  - **Spacing & Typography**: Maintain deliberate typographic hierarchy without gradient text hacks. Tight element clusters with generous whitespace between sections; headings carry more spacing above than below.
  - **Browser Surfaces**: Theme native focus rings (`focus-visible:ring-2`), carets, scrollbars, and selection styling (`selection:bg-primary/20`).
  - **Iconography**: Icons must be drawn from `lucide-react` or custom SVGs in uniform stroke and weight. Zero raw emojis in UI.
  - **Complete States**: Every component and view must handle hover, focus, disabled, loading, empty, and error states gracefully.

### 15. Product Guide & Docs Sync Rule (MANDATORY on every feature change)
- **Single source of truth**: `src/lib/guide/entries/*.ts` (types in `src/lib/guide/types.ts`). One entry = one public page at `/guide/[slug]`, one block in `/llms.txt` + `/llms-full.txt`, and one sitemap URL. All are generated; never hand-edit generated output.
- **Whenever you add, change, rename, or remove a feature or user-facing page, update the guide in the same change**:
  - New feature → add a `GuideEntry` (summary, purpose, whyUse, howToUse steps, useCases, privacy, investorAngle, faq, related, routes, keywords) in the right category file, with `updated` set to today.
  - Changed behaviour, UI flow, ranking, privacy, pricing or routes → edit the affected entries' steps/FAQ/privacy and bump `updated`.
  - Removed feature → delete its entry and any `related` references.
  - Product-level changes (positioning, revenue, moats, stack) → update `PRODUCT_OVERVIEW` / `INVESTOR_POINTS` in `src/lib/guide/index.ts`.
  - Engineering deep dives stay in `src/lib/guide/docs-features.ts` (`/docs/[slug]`); link them via `essaySlug`.
- **Audiences**: write for students (how/why), investors (purpose/value), and AI models (literal, complete). Plain language, no raw emojis, no unverifiable claims.
- **Guardrail**: `src/lib/guide/guide.test.ts` fails on missing sections, broken `related`/`essaySlug` links, or `routes` that don't exist under `src/app`. Run `bun run test src/lib/guide` before committing.
- Public entry points: landing nav "Guide", landing footer "Learn", marketing footer "Resources", `/investors`, `/llms.txt`, `/llms-full.txt`.

---

## 📁 Workspace Directory Sitemap

```
campusloop/
├── docs/                      # Architectural docs & design guidelines
│   ├── ARCHITECTURE.md
│   ├── DESIGN_SYSTEM.md
│   ├── PLANS.md               # State of every plan. Read it before starting planned work
│   ├── REBUILD.md             # The leading plan
│   ├── STRUCTURE.md           # Where code lives and what may import what
│   ├── RULES.md               # The numbered rules and how each is checked
│   ├── RECOMMENDATION_ALGORITHMS_DEEP_DIVE.md
│   └── CHANGELOG.md
├── src/
│   ├── app/                   # Next.js App Router (Pages & API routes)
│   │   ├── (app)/             # Logged-in shell; (main)/ holds feeds, explore, colleges, confessions, etc.
│   │   ├── (dating)/          # Standalone Campus Match route (/matching)
│   │   ├── api/               # REST API endpoints (/feed, /posts, /chat, /dating, /stories, etc.)
│   │   └── admin/             # Admin moderation dashboard
│   ├── components/            # Feature subcomponents & Shadcn primitives
│   │   ├── feed/
│   │   ├── stories/
│   │   ├── dating/
│   │   ├── explore/
│   │   ├── colleges/
│   │   ├── post/              # Post comments & related-posts-widget
│   │   ├── chat/              # Messenger pane, conversation drawers
│   │   └── ui/
│   ├── db/                    # Schema & Drizzle ORM client initialization
│   │   ├── schema/            # Sub-schemas (users, posts, institutions, chat, dating, etc.)
│   │   └── schema.ts          # Centralized export barrel
│   ├── hexclave/              # Hexclave SDK configuration
│   ├── hooks/                 # Centralized React hooks (useProfile, useFeed, usePostActions, etc.)
│   └── lib/                   # API client (api.ts), utils, moderation, gamification
│       ├── qdrant/            # Qdrant client, embeddings, collections, async indexer
│       └── recommendations/   # Semantic related posts & deep compatibility matching
├── scripts/
│   ├── growth/weekly-report.ts    # Read-only growth numbers
│   └── qa/page-audit.mjs          # Browser audit of any page
└── .agents/
    └── skills/                    # One real copy of each skill; .claude/skills links here
        ├── campusloop-guide/      # Architecture, conventions, workflows: read first
        ├── campusloop-design-qa/  # Design, trust and accessibility review
        ├── campusloop-ui-check/   # Open the screens in a browser, phone and desktop
        ├── campusloop-growth/     # Who joins, where they stop, what to change next
        ├── campusloop-ship/       # Checks, commit, push, watch the deploy, look at the live site
        └── add-courses/           # Import and publish courses
```

## graphify

This project can have a knowledge graph at graphify-out/ with god nodes, community structure, and cross-file relationships. The folder is gitignored, so a fresh clone has none; build it with `/graphify`. Without `graphify-out/graph.json`, skip these rules and search the code directly.

When the user types `/graphify`, use the installed graphify skill or instructions before doing anything else.

Rules:
- When graphify-out/graph.json exists, run `graphify query "<question>"` before your first grep, search or source-file read for a codebase question, and put this rule in every subagent prompt that explores code. Read raw files only for lines the graph or an earlier read already located. Use `graphify path "<A>" "<B>"` for relationships and `graphify explain "<concept>"` for focused concepts. These return a scoped subgraph, usually much smaller than GRAPH_REPORT.md or raw grep output.
- Dirty graphify-out/ files are expected after hooks or incremental updates; dirty graph files are not a reason to skip graphify. Only skip graphify if the task is about stale or incorrect graph output, or the user explicitly says not to use it.
- If graphify-out/wiki/index.md exists, use it for broad navigation instead of raw source browsing.
- Read graphify-out/GRAPH_REPORT.md only for broad architecture review or when query/path/explain do not surface enough context.
- After modifying code, if the graph exists, run `graphify update .` to keep the graph current (AST-only, no API cost).

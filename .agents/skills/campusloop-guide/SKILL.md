---
name: campusloop-guide
description: Detailed architectural handbook, coding standards, database patterns, and workflow guidelines for AI agents working on the CampusLoop codebase.
---

# 🎓 CampusLoop — AI Agent Skill & Codebase Guide

This skill provides AI agents with comprehensive context, architectural rules, code conventions, and workflows required to safely and effectively extend the **CampusLoop** platform.

---

## 🚀 1. Platform Motive & Overview

**CampusLoop** is a social platform for college students worldwide. Anyone can join; verifying a college email adds a badge. Key surfaces:

- **Campus Feed (`/feeds`)**: Public posts, 100% anonymous confessions, polls, questions, memes, hashtag filtering, double-tap hearts, and Twitter-style 1-tap & quote reposts.
- **Scope Switching**: Toggle between **Campus** (my college only) and **Global** (all colleges worldwide).
- **Stories / Vibes (`/stories`)**: 24-hour visual campus stories with progress-bar viewer, DM reply integration, archive and profile highlights.
- **Chat & Calling (`/chat`)**: Direct and group messaging, plus 1-to-1 WebRTC audio/video calls over PeerJS.
- **Campus Match (`/matching`)**: Swipeable deck with gender & scope filters, match overlay, and Secret Crush escrow (`/crush`).
- **Notifications (`/notifications`)**: Web Push to phones, per-category switches, and per-person mutes. See §6.
- **Campus Directory (`/colleges`)**: About 35,000 college hubs in 199 countries, with a request form for missing ones.
- **Sub-Hubs & Communities (`/communities`, `/hub`)**: Interest-based student sub-communities.
- **Campus Board (`/board`)**: Lost and found, buy and sell, rideshare and housing as tabs. Also `/academics`, `/events` and `/birthdays`.
- **Removed features** (redirected in `next.config.ts`): random chat, gaming, time capsule, marketplace and the merchant portal.
- **Articles (`/articles`)**: Long-form student writing with its own comment and vote tables.
- **Clout & Gamification (LP)**: Loop Points rewarding activity, referrals (+20 LP), "Verified Star" at 150+ LP.
- **Hexclave Authentication**: Auth, phone/email verification, session management.

---

## 🏗️ 2. Core Architecture & Tech Stack

| Layer | Technology |
|---|---|
| **Framework** | Next.js 16.2.6 (App Router). **Production builds use webpack** (`next build --webpack`) — that is what OpenNext consumes |
| **Runtime & Hosting** | Cloudflare Workers via OpenNext (`@opennextjs/cloudflare`) |
| **Database** | Neon Serverless PostgreSQL (`@neondatabase/serverless`) |
| **ORM** | Drizzle ORM (`drizzle-orm`, `drizzle-kit`) |
| **Authentication** | Hexclave Next SDK (`@hexclave/next`) |
| **Cache / Presence** | Upstash Redis (`@upstash/redis`) |
| **Vector Search** | Qdrant Cloud — strictly optional enhancement layer (see Rule 7) |
| **Push** | Web Push over VAPID, signed with Web Crypto (`src/lib/web-push.ts`) so it runs on workerd |
| **Realtime Media** | PeerJS / WebRTC, peer-to-peer — media never traverses the worker |
| **State & Data Fetching** | SWR with centralized helpers (`src/lib/api.ts`) |
| **UI & Styling** | Tailwind CSS v4, Motion (`motion`), Lucide Icons, Sonner toasts, Radix/Base UI |
| **Rich Text Editor** | Tiptap (`@tiptap/react`, `@tiptap/starter-kit`) |
| **Lint / Format** | ESLint (`bun run lint`, required in CI); Biome for formatting |
| **Tests** | Vitest (`bun run test`); CI also runs lint, typecheck and the design check |

---

## 📁 3. Codebase Directory Layout

~700 files, ~115k lines under `src/`.

```
src/
├── app/
│   ├── (app)/                      # Logged-in app shell
│   │   ├── (main)/                 # feeds, explore, colleges, confessions, board, profile, settings
│   │   ├── (chat)/chat/            # Messenger
│   │   ├── (academics)/            # academics/ and courses/
│   │   ├── (events)/ (post)/ (reels)/
│   │   └── (articles)/             # Long-form writing
│   ├── (dating)/matching/          # Campus Match
│   ├── [username]/                 # Public profile + followers / following / friends
│   ├── api/                        # REST endpoints
│   │   ├── feed/route.ts           # Dynamic feed with filters, sorts & backfill
│   │   ├── posts/                  # Create, vote, comment, repost, save, archive, report
│   │   ├── chat/                   # Conversations & messages
│   │   ├── notifications/          # List, latest, unread-count, preferences, mute
│   │   ├── push/subscribe/         # Web Push subscription registry
│   │   ├── profile/                # Profile CRUD, follow, suggestions
│   │   ├── dating/ stories/ events/ courses/ cron/ …
│   └── admin/                      # Moderation & audit console
├── components/
│   ├── feed/ stories/ dating/ chat/ post/ profile/ communities/ landing/
│   ├── notifications/              # Push opt-in, preference panel, per-person mute
│   └── ui/                         # Base Shadcn/Radix primitives
├── db/
│   ├── schema/                     # 26 domain modules (posts, users, chat, notifications…)
│   ├── schema.ts                   # Barrel re-export — the only import site for tables
│   └── index.ts                    # Neon client (`getDb()`)
├── hooks/                          # useProfile, useFeed, useNotifications, useUserMute, …
├── hexclave/server.ts              # Hexclave server SDK instance
└── lib/
    ├── api.ts                      # Centralized fetcher & mutation helpers
    ├── feed.ts                     # Feed SQL, ranking algorithms & affinity weighting
    ├── notifications.ts            # createNotification / createNotificationsForMany
    ├── notification-preferences.ts # Channels, per-account switches, per-person mutes
    ├── chat-notifications.ts       # Message pings + per-thread collapsing
    ├── post-notifications.ts       # Followed-post fan-out (anonymity-guarded)
    ├── push-dispatch.ts            # Per-device wake-ups, prunes dead endpoints
    ├── web-push.ts                 # VAPID signing on Web Crypto
    ├── follows.ts                  # Follow graph, mutual promotion, keyset pagination
    ├── gamification.ts             # LP & Clout tier calculations
    ├── qdrant/ recommendations/    # Vector search & related-content engines
    └── moderation/                 # PII & content filtering rules
```

---

## 📜 4. Guidelines & Rules for AI Agents

### Rule 1: Next.js App Router & Metadata Rule
- **NEVER** place `"use client"` in `page.tsx` or `layout.tsx` when exporting `generateMetadata` or `metadata`.
- Always split interactive UI into separate client component files (`feed-client.tsx`, `dating-client.tsx`, `edit-profile-client.tsx`).

### Rule 2: High Modularity & Component Sizing
- Keep individual component files under ~150–200 lines.
- Break complex UI into subcomponents inside the designated feature folders (`src/components/feed/`, `src/components/stories/`, `src/components/dating/`, `src/components/notifications/`).

### Rule 3: Centralized API Fetchers & Custom Hooks
- Do **NOT** write ad-hoc `fetch()` calls or re-implement standard hooks inside components.
- Use `fetcher` / `apiRequest` from [`src/lib/api.ts`](../../../src/lib/api.ts) and hooks from [`src/hooks/`](../../../src/hooks/).

### Rule 4: Drizzle ORM on Cloudflare Workers
- Import every table from `@/db/schema` (the barrel), never from a `schema/*` module directly.
- When using the Relational Query Builder (`db.query`), avoid deep self-referential nested queries (e.g. `with: { repostOf: { with: { ... } } }`) — they trigger worker query cache errors. Batch-resolve instead (`inArray(posts.id, ids)` after the primary query).
- **Schema changes are applied with `bun run db:push`, never `drizzle-kit generate`.** The `drizzle/` migration chain is stale — its newest snapshot predates most of the schema, so `generate` emits a destructive full recreate of every table. If you need explicit DDL for production, add an idempotent file to `drizzle/manual/`.

### Rule 5: User Verification & Auth
- All authenticated API routes must verify session via `await hexclaveServerApp.getUser()`.
- If no user is logged in, return `NextResponse.json({ error: "Unauthorized" }, { status: 401 })`.
- Write endpoints must additionally call `rejectViewerWrite(profile)` — Campus Preview (viewer) accounts can read but not post, comment, vote, chat or match.

### Rule 6: Full-Page Routes (`page.tsx`) Over Popups for Creation Workflows
- **ALWAYS** prefer dedicated App Router full-page routes with dynamic SEO metadata and Twitter/X-style full-width minimal UI over modals for creation workflows (Campus Hub posting, community creation, listing creation).
- Modals are for fast ephemeral actions only (likes modal, quick reply, repost confirmation, mute sheet).

### Rule 7: Qdrant Cloud Vector Search & Zero-Downtime Fallback
- **CRITICAL INVARIANT**: Qdrant is strictly an asynchronous enhancement layer, protected by a 600 ms timeout and circuit breaker.
- If Qdrant is unavailable, times out, or errors, the app **MUST fall back 100% to PostgreSQL relational queries** with zero user-visible interruption.

### Rule 8: Anonymity Is Load-Bearing
- Anonymous posts carry **no `author_id`** — only a `pseudonym`. The real profile id is AES-sealed into `anon_identity_vault`, which has **no foreign key** to `user_profiles`, so no SQL join can deanonymize content.
- `stripAuthorForAnonymity` in `src/lib/feed.ts` is the boundary: an anonymous post must never carry its author relation to the client.
- **Never attach an actor to anything derived from an anonymous post.** A "your friend just posted" notification beside an anonymous post deanonymizes it by correlation. `notifyFollowersOfNewPost` enforces this internally rather than trusting call sites.
- Ranking terms keyed on `posts.authorId` (such as the follow-affinity multiplier) are naturally inert for anonymous posts — keep it that way.

### Rule 9: Mobile Bottom Navigation & Anonymity Mode Switcher
- **Mobile Bottom Navigation**: 5 tabs — **Home (`/feeds`)**, **Explore (`/explore`)**, **Confessions (`/confessions`)**, **Learn (`/courses`)**, **Chat (`/chat`)**. Source: `MOBILE_BOTTOM_ITEMS` in `src/constants/navigation.ts`.
- **Anonymity Mode Switcher**: Desktop sidebar and mobile drawer switch between **All Posts & Anon 🎭** and **Public Only (No Anon) 🛡️**. Switching dispatches `campusloop_feed_visibility_change` on `window` and saves to `localStorage` + `/api/profile/me` for instant zero-reload filtering.

### Rule 10: Official Social Media Channels Priority
1. **Instagram (🔥 Highlighted)**: `https://www.instagram.com/campusloop.space/` (`@campusloop.space`)
2. **LinkedIn**: `https://www.linkedin.com/company/mycampusloop/?viewAsMember=true` (`CampusLoop`)
3. **X (Twitter)**: `https://x.com/company/mycampusloop/` (`@mycampusloop`)

---

## 🔔 5. Feed Ranking & Social Affinity

`src/lib/feed.ts` exposes nine sorts: `for_you`, `latest`, `trending`, `viral`, `spicy`, `memes`, `top_voted`, `most_discussed`, `random`.

**Social affinity** (`followAffinityMultiplierSql`) multiplies a post's score by who the viewer follows:

| Relationship | Multiplier |
|---|---|
| Mutual friend (`follows.is_mutual`) | **1.75×** |
| One-way follow | **1.4×** |
| Stranger | 1.0× |

- It is a **multiplier, not a flat bonus**, so it composes with any ranking scale — the gravity-decayed `trending` score and the log-scaled `viral` score differ by an order of magnitude, and a constant tuned for one would vanish or dominate in the other.
- Applied to `trending` and `viral`. `for_you` carries its own richer term (+120 friend / +80 follow, alongside campus locality, seen-post demotion and already-voted penalties).
- **`latest` is deliberately excluded** — chronological must stay chronological.
- When adding a new ranked sort, reach for `followAffinityMultiplierSql` rather than inventing another set of weights.

---

## 📈 5b. Editorial Feed Curation

`/admin/feed` lets an admin promote or bury a post, or a student's whole output. Engine: [`src/lib/feed-boosts.ts`](../../../src/lib/feed-boosts.ts).

**A boost is a tier, not just a multiplier.** Ranking scores span four orders of magnitude (measured: max 23.9, median 0.017), so multiplying a decayed score cannot lift an old post — 25× moved a stale post from rank #124 to rank #124, while a tier put it at #1. Modes: `PIN` (3) > `PROMOTE` (2) > organic (1) > `BURY` (0). `NUDGE` is purely multiplicative and the UI says so.

Rules when touching this code:
- **Never turn this into a join or a subquery.** The set is Redis-cached (60 s TTL), request-memoized with `cache()`, and inlined into `ORDER BY` as a constant `CASE`. When nothing is boosted the expression is omitted entirely, so an unboosted feed costs exactly what it did before the feature existed. Any change that adds a per-row table access defeats the entire design.
- **Compose ids with drizzle's `sql`, never `sql.raw`.** Every id is a bound parameter; there is no escaping step to get wrong.
- **Invalidate the cache on every write** (`invalidateBoostCache`), or admins will not see their change.
- `PROFILE` boosts key on `posts.authorId`, which is NULL for anonymous posts — that is the anonymity guarantee, and it must stay that way (see Rule 8).
- `random` must never be tiered.

**Postgres extensions**: `pg_trgm` is installed with GIN indexes on `posts.body`, `posts.title`, `user_profiles.username` and `user_profiles.display_name`. Several hot paths do `ILIKE '%needle%'` — the hashtag filter in `/api/feed`, global search, admin lookups — and a leading wildcard defeats a B-tree. The planner picks these up with no query changes.

---

## 🔔 6. Notification & Push Subsystem

### Delivery model
Pushes are **payload-free VAPID "tickles"**. The service worker (`public/sw.js`) wakes, fetches `/api/notifications/latest` over the student's own session, and renders from that — so notification content never passes through third-party push infrastructure, and there is no hand-rolled RFC 8291 encryption to get wrong.

### Types
`LIKE`, `COMMENT`, `REPLY`, `MENTION`, `REPOST`, `MATCH`, `CRUSH_ALERT`, `MILESTONE`, `FOLLOW`, `FRIEND`, `STORY_LIKE`, `STORY_REPLY`, `MESSAGE`, `NEW_POST`. `MATCH` and `MESSAGE` push at `high` urgency.

**When you add a type**, update all four: the `NotificationType` union (`src/lib/notifications.ts`), `channelForType` (`src/lib/notification-preferences.ts`), the `buildTitle` / `defaultBody` / `buildUrl` switches (`src/app/api/notifications/latest/route.ts`), and `getNotificationMeta` (`notifications-client.tsx`). An unmapped type in `channelForType` returns `null` and is **always delivered** — deliberately fail-open, so a new type is never silently swallowed.

### Two independent silencers

| | Scope | Table | Set from |
|---|---|---|---|
| **Preference** | A whole category | `notification_preferences` (one row per student, all-on default) | Settings → Platform Preferences |
| **Mute** | One person, one channel | `notification_mutes` `(user_id, muted_user_id, channel)` | Bell on that person's profile |

`channel` ∈ `POST`, `MESSAGE`, `LIKE`, `COMMENT`, `MENTION`, `REPOST`, `FOLLOW`, `STORY`, `MATCH`, or wildcard `ALL`. **Absence of a row means notify** — a mute is an explicit opt-out, which keeps the hot path one indexed lookup and makes the default right for a student who never opens settings.

**Muting is notification-only.** The muted person keeps their feed placement *and* their follow-affinity boost, and is never told. Do not "helpfully" extend a mute into the feed — silencing an alert is not unfollowing.

### Writing notifications
- **One recipient** → `createNotification(...)`. Guards self-notification, checks preference + mute, inserts, pushes, dispatches email.
- **Many recipients** → `createNotificationsForMany(...)`. Never loop `createNotification`: the fan-out batches the mute/preference filter into two `IN` queries, writes one multi-value insert, pushes in waves of 25, and caps the audience at 500 (mutual friends ordered first).
- **Never `await`** a notification helper in a request path. Fire-and-forget with `.catch(() => {})` — a failed push must not fail the message, post or like that triggered it.
- The preference/mute lookups **fail open**: if the check errors, deliver anyway. A dropped alert is worse than an extra one.

### Message notifications
`notifyNewMessage` additionally honours the per-conversation `conversation_participants.is_muted` flag, and **collapses**: any still-unread `MESSAGE` row for the same thread is deleted before the new one is written, so a back-and-forth leaves one entry per conversation. Read rows are untouched — they are history, not backlog.

---

## 🛠️ 7. Standard Verification & Deployment Workflow

1. **Verify Types** — must pass with 0 errors before completing work:
   ```bash
   bunx tsc --noEmit
   ```

2. **Lint and Format**:
   ```bash
   bunx biome check --write ./src
   ```
   ⚠️ Biome reformats pre-existing drift across the repo. **Revert files you did not intend to touch** (`git checkout -- <file>`) so the diff stays scoped to your change.

3. **Run Unit Tests**:
   ```bash
   bun run test
   ```

4. **Apply schema changes** (if any):
   ```bash
   bun run db:push
   ```

5. **Deploy to Cloudflare Workers**:
   ```bash
   bun run deploy
   ```

### Build memory budget

The webpack production build compiles ~700 files. On an **8 GB machine it used to be SIGKILLed by the OS** mid-build, surfacing as an opaque `signal: 'SIGKILL'` from OpenNext rather than an out-of-memory message. Four settings hold peak RSS down:

| Setting | Where | Effect |
|---|---|---|
| `experimental.webpackMemoryOptimizations` | `next.config.ts` | Frees webpack's cached module sources between compilations |
| `experimental.webpackBuildWorker` | `next.config.ts` | Each compilation gets a short-lived worker whose heap is reclaimed on exit |
| `experimental.memoryBasedWorkersCount` | `next.config.ts` | Sizes the static-generation pool from free memory, not CPU count |
| `NODE_OPTIONS='--max-old-space-size=5120'` | `package.json` `build` script | Raises the V8 ceiling from the 2.2 GB default |

**Do not remove these to "clean up" the config.** And note: a `next dev` server left running in another project holds ~1 GB — on 8 GB, stop other dev servers before building.

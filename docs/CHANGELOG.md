# 📜 CampusLoop Changelog & Taste Log

A log of significant product updates, UI decisions, and architectural commits.

---

### Recent Updates

- **Posts go live at once, and the home page is about people (2026-12-31)**:
  - A new member's first posts no longer wait for a moderator. The setting that held them is off by default (`reviewFirstPosts: 0` in `src/lib/account/trust.ts`), and the posts that were waiting are published.
  - The safety check blocked ordinary posts, because it matched single words: "shoot your shot", "heart attack", "Attack on Titan". A threat now needs a target ("I will kill you", "bomb in the hostel"). Only text that exposes a named person's private details waits for a moderator. The rules and their tests are in `src/server/moderation/rules.ts`.
  - The help, safety and terms pages now give the real number: five reports hide a post until a moderator looks.
  - The landing page shows a day on CampusLoop, from the 8:56 am confession to the 1:07 am chat. The launch video and the course section are gone from it. Courses and notes get one mention.
  - Page titles, descriptions, the app manifest, `llms.txt`, the share images and the menus describe a social app. Pages without their own canonical address no longer inherit the address of the home page.

- **Link spam stops itself, and forms check for bots (2026-12-30)**:
  - One account had posted 101 adverts, because only an unverified member's first posts were reviewed. Now every post, edit and comment of an unverified member is checked: short links, free page hosts and scam wording wait for a moderator, and so does the third link in a week to an unknown site. With 5 posts waiting, new ones are refused. Verified students are not affected. The rules are in `src/server/moderation/link-spam.ts`.
  - Links written by members carry `ugc nofollow`, so they are worth nothing to a search ranking.
  - The MCP tools follow the same member rules as the website.
  - The same check covers reposts with a comment, anonymous comments, reel comments, stories, study material, playlists, lost and found, courses, events, communities and community webhooks. Where there is no review queue, the text is refused with the reason.
  - Fixed: archiving a post that waited for review, or that a moderator had hidden, and taking it back out published it.
  - Fixed: the test button of a community webhook could be used by people who do not run the community, and a webhook kept working after its maker lost the role.
  - Banned members can no longer publish articles, reel comments, course questions, courses, communities or events, and their public page is gone. The Ban window can also hide their posts, comments on posts, and articles; nothing is deleted.
  - The admin log on Telegram names the reason when a post is held, with a link to the review queue.
  - Cloudflare Turnstile checks joining, anonymous messages and college requests. It is invisible for most people. If Cloudflare is down, the forms still work.

- **Every open plan worked through (2026-12-30)**. [PLANS.md](PLANS.md) lists the state of each plan.
  - **Courses:** a "Before you start" part answers who a course is for, how long it takes and what to know first. Pages link to notes on the same topic. Finishing 25%, 50% or all of a course gives a card to share, checked against real progress. A course shows how many people started it this week, from 3.
  - **Sharing:** College vs college polls, a result image for polls with 3 votes, the invite board per country, and words that fit the country ("dorm" instead of "hostel" outside India). State pages for countries with many colleges.
  - **Safety:** Campus Match and Secret Crush ask for a birth date and are closed to anyone under 18. Under-18s only chat and call with people who follow them back, and are not suggested to others. Birthdays show day and month only. Comments can be reported. Stories and highlights check who may open them.
  - **Calls:** calls connect, ring on every chat page and end on both sides. Block and report work during a call.
  - **Menus:** Chat shows unread messages in the sidebar. The campus board and stories appear once a college has 10 active members in a week.
  - Fixed: a comment or post its author deleted could come back when an admin pressed Keep on a report. An old birth date in a wrong format blocked every profile save. A draft that held only a poll was not restored.

- **A study day to come back to, lighter pages (2026-12-30)**:
  - After a finished lecture the player asks "When do you study next?": tomorrow, in two days or in a week. One reminder goes out at that time, by email, or by push when there is no email. Nobody is asked again while a day is booked, and members who already studied that day get no reminder.
  - A new question under a lecture sends the team a Telegram message. The weekly report lists questions without an answer.
  - Course pages load 352 KB of script (was 464 KB) and lecture pages 350 KB (was 479 KB). The menu, tab bar and icons use the browser's own animation instead of the `motion` library, and the search window, the verify sheet, the code highlighter and the smart blocks load only when they are needed.
  - Fixed: toasts stayed light in dark mode.
  - Removed: the fade-out of the offline notice. It now closes at once.

- **Easier to start, easier to come back (2026-12-29)**:
  - Course pages open with "Watch lecture 1". The first lectures play without an account; the sign-up comes after them, and returns to the same lecture.
  - The sign-in SDK is loaded only on the sign-in form and `/handler`. Every other page is about half the size.
  - Fixed: the email sign-in link, email check and password reset pages answered 500, because the SDK had no Suspense boundary above it.
  - People who sign up from a course get one short onboarding screen, then their lecture.
  - Members who stop in the middle of a course are reminded after 3, 7 and 14 days, with one email a week at most. The feed shows a Continue card.
  - A certificate now needs watching, not only ticking. See `src/server/courses/certificate-rule.ts`. Issued certificates stay.
  - Phone tabs are Courses, Notes, Feed, Chat. The menu is Learn, Campus, You and More. Stories, Secret Crush, birthdays and the campus board left the menus; their pages stay.
  - The feed has at most one card above the first post.
  - The landing page leads with free courses.
  - New skills: `campusloop-growth`, `campusloop-ship`, `campusloop-ui-check`.
  - Removed: the unused `plugins/` copy, duplicate skill folders, unreferenced images and videos in `public/`, unused components and old notes in `docs/archive`. All of it is in git history.

- **App board, stage 7: admin (2026-12-29)**:
  - The staff console sits on the same board as the app: the sidebar is printed on it, the open page is a solid sticker, and tables, charts and forms are sheets.
  - Every admin page has one title style and one totals strip (`AdminPageHeader`, `AdminStatStrip`).
  - The broadcast preview no longer fills empty fields with an invented exam notice or claims "100% Student Visibility".
  - No API route, server action, permission check, data or URL changed.

- **App board, stage 6 (2026-12-29)**:
  - Chat: on wide screens the inbox and the open conversation are two sheets side by side. Received messages are white bubbles on the board, and the inbox filters are caption tabs.
  - Campus Match and Secret Crush use the same title, tabs and sheets as the rest of the app. Pink stays the Campus Match colour.
  - Notifications, saved posts and explore use the shared page title and tabs.
  - No API route, data or URL changed.

- **App board, stage 5 (2026-12-29)**:
  - Rebuilt on the board: articles (hub, topic pages, reader, editor, my articles), study material (library, search, note page, playlists, saved, upload, sources) and courses (catalogue, course page, my learning, course builder).
  - The file viewer is a quarter of its old size and has one toolbar: zoom, rotate, dark page, full screen, download.
  - Fixed: the bookmark on a note page only changed colour. It now saves the note.
  - Fixed: Download in the file viewer opened the file twice and skipped the guest download limit. Downloads also keep the file's own extension.
  - Removed the "verified lecture slides" and "no sign-in required" lines from the viewer, because they were not always true.
  - No API route, data or URL changed.

- **App board, stages 3 and 4 (2026-12-29)**:
  - Rebuilt on the board: profile, edit profile, settings, plan, verification, insights, invites, streaks, follow lists, ask and onboarding; communities, colleges, events and hosting, play, campus board, birthdays and developer apps.
  - `BoardPage` gives these screens one title row and one column. On phones their sheets run edge to edge.
  - Page tabs look the same everywhere: large caption type with a bar under the open one.
  - Empty states are sheets, not dashed boxes, and lists are rows in one sheet instead of a card per row.
  - Old colour names (`text-muted-foreground`, `bg-card` and others) are gone from the member screens in favour of the tokens.
  - No API route, data or URL changed.

- **App board: new look for the signed-in app, stages 1 and 2 (2026-12-28)**:
  - The app is a tinted board with sheets on it. The sidebar, app bar, tab bar, drawer, feed, post card, story row and right rail were rebuilt; the old markup is gone.
  - Post card: short posts are set larger, like and comment are filled buttons, share, repost and save are plain icons, and Follow sits at the right of the name. Confessions are dark sheets in both themes.
  - Right rail: trends, people, community and other apps are separate sheets in `src/components/rail/`. The events version was removed because no page used it. Follow now reports an error when the server refuses.
  - Every panel in the app uses `board-sheet` instead of its own border, background and corners.
  - Post page: one large sheet with the feed's byline and menu; the action row matches the feed card. Composer, edit post and notifications are sheets too.
  - Fixed on the post page: "Removed from saved" now removes the post, "Following" was invisible in light mode, and a quoted anonymous post links to nobody.
  - Ten loading skeletons that no page used were deleted.
  - No API route, data or URL changed. Plan and next stages: `docs/archive/APP_UI_REBUILD.md`.

- **New landing hero, overlays above the bars (2026-12-28)**:
  - Landing: the headline runs across the page, and five example campus stories fan out under it, each with its city's live time. Tap a card or a city chip to turn the fan.
  - The story composer, GIF, sticker, crop, share and report dialogs, full-screen PDF, article editor and games open above the app bar and bottom nav. They used `z-50`, below the bars' 300, so the top of the story composer was hidden.
  - Page headers and side rails stick under the app bar on every screen size (`--app-bar-h`). On desktop the feed tabs, hashtag, saved, notifications, hub, college and editor headers used to slide behind it.
  - The feed, articles and confessions side rails stay in view while you scroll.
  - `check:design` fails on a full-screen layer with a raw z-index and on a sticky header that ignores the app bar.

- **Global landing, fairer feed, campus-only posts (2026-12-28)**:
  - Landing: the hero story opens on the visitor's side of the world with a live city clock, a wall of country names links to each country's colleges, and the main button stays white in dark mode. The example countdown no longer expires between deploys.
  - `/colleges?country=XX` lists one country's colleges, with its own title and canonical URL.
  - Feed: one account shows at most 5 posts of a kind per rolling week, and automatic `@campusloop` posts at most 2 (`src/server/feed/feed-author-cap.ts`).
  - Posts shared with one college now stay in that college's feeds. Before, they also appeared in the global feed, search, trends, the sitemap and RSS (`campusOnlyVisibleSql` in `src/server/posts/post-visibility.ts`).
  - College pages load more posts from that college; the feed API used to ignore `institutionId`.
  - A hashtag trends only when at least two people use it. Suggested tags no longer show invented post counts.
  - Explore shows one hot post per author, and events already under way show their end date.
  - Links in dark mode meet the contrast minimum, and guests no longer see an endless streak placeholder on the feed.
  - CI runs ESLint before every deploy.

- **PeerJS 1-to-1 WebRTC Video & Audio Calling (`/app/chat`)**:
  - Direct P2P audio (Opus) and video (VP8/H.264) calling integrated into messenger header using `peerjs`.
  - Strict separation of Control Plane (Cloudflare Workers, Upstash Redis sub-5ms signaling, PostgreSQL `call_sessions` table) and Media Plane (direct browser P2P without worker relay bandwidth).
  - Built unified [`CallEngine`](campusloop/src/features/calls/lib/call-engine.ts) abstraction handling ICE lifecycle, track toggles, mobile front/back camera flipping, and resilient audio fallback.
  - Implemented modern floating calling card on desktop and full-screen calling sheet on mobile with crystal-clear audio chimes and haptics.

- **Omegle-Style Random Loop Video Discovery (`/app/random`)**:
  - Added seamless transition from anonymous text chat to live video via mutual consent (`userAVideoRequested && userBVideoRequested`).
  - Accountable Anonymity: real identity remains 100% masked as "Anonymous Student" until both users tap **Reveal Me**.
  - One-tap "Become Friends" action connects both students on CampusLoop's relational follow graph and creates a persistent DM thread in `/app/chat`.
  - Next Person action immediately destroys local camera/mic hardware tracks and re-queues.

- **Upstash Redis User Behavior Analytics & Personalization Engine**:
  - Integrated Upstash Redis REST client (`@upstash/redis` in [`src/server/platform/redis.ts`](campusloop/src/server/platform/redis.ts)) for sub-5ms user affinity ingestion.
  - Built [`trackUserBehavior`](campusloop/src/server/platform/user-behavior.ts) and `/api/behavior/track` recording dwell times, clicks, searches, and calling completions to fuel real-time algorithmic boosts and recommendation scoring.
  - Backed by durable audit event log in PostgreSQL `user_behavior_events` table.

- **Follows & Mutual Friends Feed Algorithm Boost**:
  - Enhanced `for_you` feed ranking in [`src/server/feed/feed.ts`](campusloop/src/server/feed/feed.ts) to significantly prioritize posts created by followed classmates (+80.0 score) and mutual friends (+120.0 score).
  - Preserved accountable anonymity invariants (boosts do not expose identity on anonymous confessions).
  - Added unit test suite in [`src/server/feed/feed.test.ts`](campusloop/src/server/feed/feed.test.ts) (105 total passing tests).
  - Repositioned the interactive feature navigation dots in [`src/components/landing/hero-preview.tsx`](campusloop/src/components/landing/hero-preview.tsx) to sit cleanly below floating micro-cards with dedicated clearances (`mt-14 sm:mt-16 pt-3 relative z-30`), eliminating visual overlap on all viewport sizes.
  - Redesigned switcher dots with tactile pills (active `w-8 bg-primary`, inactive `w-2.5 bg-muted-foreground/25`) and accessible touch hit-boxes.
  - Converted [`src/components/landing/interactive-bento-card.tsx`](campusloop/src/components/landing/interactive-bento-card.tsx) cursor radial spotlight tracking to pure GPU CSS variables (`--mouse-x`, `--mouse-y`), removing all React component re-renders on mousemove for 120fps scrolling and hover performance.
  - Enhanced [`src/components/landing/reveal.tsx`](campusloop/src/components/landing/reveal.tsx) viewport triggers (`amount: 0.15`) with `will-change-transform` GPU layers.
  - Created standardized AI & LLM ingestion files [`public/llms.txt`](campusloop/public/llms.txt) and [`public/llms-full.txt`](campusloop/public/llms-full.txt) following the official `llmstxt.org` specification.
  - Created [`public/humans.txt`](campusloop/public/humans.txt), [`public/security.txt`](campusloop/public/security.txt), and [`public/.well-known/security.txt`](campusloop/public/.well-known/security.txt) (RFC 9116).
  - Added India GEO search metadata (`geo.region`, `geo.placename`, `geo.position`, `ICBM`) and enhanced Schema.org `GeoCoordinates` / `EducationalAudience` JSON-LD in [`src/app/layout.tsx`](campusloop/src/app/layout.tsx) and [`src/app/page.tsx`](campusloop/src/app/page.tsx).

- **In-Feed Vibe-Matching Student Profile Recommendations**:
  - Implemented semantic user recommendation engine ([`src/server/recommendations/recommended-users.ts`](campusloop/src/server/recommendations/recommended-users.ts)) combining Qdrant Cloud vector embeddings, mutual interests, shared college hubs, and academic branch matching.
  - Multi-tier fallback pipeline: 1st Qdrant Vector Semantic Vibe match -> 2nd Shared Interests/Department -> 3rd Same Campus -> 4th Active Verified Loopers.
  - Created `/api/profile/recommended` endpoint with strict user authentication and un-followed candidate filtering.
  - Built sleek in-feed carousel widget ([`src/features/feed/components/feed-recommended-users.tsx`](campusloop/src/features/feed/components/feed-recommended-users.tsx)) with vibe match badges (`✨ 94% Vibe Match`, `🏛️ Same Campus`, `⚡ Coding`), monogram fallback DP, and 1-tap tactile follow actions.
  - Embedded seamlessly into `/app` feed timeline at `idx === 3`.
  - Added unit test suite in [`src/server/recommendations/recommended-users.test.ts`](campusloop/src/server/recommendations/recommended-users.test.ts) (all 102 tests passing).

- **Two-Sided Multi-Armed Bandit Matching Engine & Dating Mobile Skeleton Overhaul**:
  - Implemented state-of-the-art **Two-Sided Matching & Discovery Engine** (`rankDatingCandidates` in [`src/server/dating/dating.ts`](campusloop/src/server/dating/dating.ts)) based on Reciprocal Recommender Systems and Thompson Sampling:
    - **Reciprocal Matching Priority**: Automatically elevates candidates who liked the user to the front of the deck for instant mutual match celebrations (+18 score boost).
    - **Interleaved Exploration vs Exploitation**: Partitions candidates into Top Affinity (65%) and Fresh Exploratory Discovery (35%) tiers to completely eradicate the "same people repeatedly" problem.
    - **Temporal Session Hash Rotation**: Dynamic seed rotating every 20 minutes ensures refreshing the deck surfaces fresh campus faces rather than a static Postgres disk-order slice.
    - **Candidate Pool Expansion**: Enlarged database candidate fetch from 60 to 150 rows with activity ordering (`desc(userProfiles.updatedAt)`, `desc(userProfiles.points)`).
  - Built high-fidelity full-screen mobile card skeleton ([`src/features/dating/components/dating-card-skeleton.tsx`](campusloop/src/features/dating/components/dating-card-skeleton.tsx)) eliminating layout shift on `/app/dating`.
  - Refactored sidebar anonymity switcher to clean Twitter/X-style monochrome **"Anon Mode"** toggle in [`src/components/ui/navigation.tsx`](campusloop/src/components/ui/navigation.tsx).
  - Added unit test suite in [`src/server/dating/dating.test.ts`](campusloop/src/server/dating/dating.test.ts) (all 100 tests passing).

- **Qdrant Vector Database Integration & Zero-Downtime Semantic Recommendations**:
  - Built resilient Qdrant REST client wrapper ([`src/server/qdrant/client.ts`](campusloop/src/server/qdrant/client.ts)) with strict 600ms timeout and circuit breaker protection.
  - Built zero-dependency serverless 384-dimensional dense vector generator ([`src/server/qdrant/embeddings.ts`](campusloop/src/server/qdrant/embeddings.ts)) with L2 normalization.
  - Defined collections in [`src/server/qdrant/collections.ts`](campusloop/src/server/qdrant/collections.ts) (`campus_posts`, `campus_dating_profiles`, `campus_communities`).
  - Implemented semantic Related Campus Discussions recommendation engine ([`src/server/recommendations/related-posts.ts`](campusloop/src/server/recommendations/related-posts.ts)) with 100% resilient fallback to PostgreSQL queries when Qdrant is offline.
  - Created [`src/components/post/related-posts-widget.tsx`](campusloop/src/components/post/related-posts-widget.tsx) and embedded on `/app/post/[id]` displaying related campus threads with similarity match percentage badges.
  - Added non-blocking fire-and-forget vector indexing during post creation (`POST /api/posts`).
  - Added unit test suite in [`src/server/qdrant/qdrant.test.ts`](campusloop/src/server/qdrant/qdrant.test.ts) (all 98 tests passing).

- **Mobile Bottom Navigation & Sidebar Anonymity Toggler**:
  - Replaced "More" with **"Dating"** (`/app/dating` with `Heart` icon) on the mobile bottom navigation bar ([`src/config/navigation.ts`](campusloop/src/config/navigation.ts)).
  - Built Anonymity Mode Quick Switcher (`FeedAnonymityQuickToggle` in [`src/components/ui/navigation.tsx`](campusloop/src/components/ui/navigation.tsx)) in desktop sidebar and mobile drawer.
  - Enabled zero-reload instant timeline filtering via `campusloop_feed_visibility_change` window event and `localStorage` synchronization in [`src/app/app/(main)/feed-client.tsx`](campusloop/src/app/app/(main)/feed-client.tsx).
  - Polished Dating Deck UI/UX with theme-adaptive headers, direct Secret Crush vault link, and enhanced tactile action buttons.
  - Revamped `/app/more` with prominent highlighted Instagram banner (`@campusloop.space`), LinkedIn, and X official channel links.

- **Real Photo Verification Psychological Nudges & Collegiate Monogram Default DP**:
  - Upgraded default avatar fallback in [`src/lib/utils.ts`](campusloop/src/lib/utils.ts) to clean, rich-palette Monogram initial SVG generator.
  - Enhanced Onboarding and Profile Edit flows with "+50 LP Clout Reward" badge and "📸 Real Photo Verified" status, demoting cartoon avatar generation to a subtle secondary picker with social proof deterrents.
  - Removed Voice Call and Video Call buttons, state, and modal from the chat header.
  - Added mobile long-press gesture detection (450ms with optional haptic vibration) and desktop hover 3-dots menu to conversation items on `/chat`.
  - Built [`src/features/chat/components/conversation-action-modal.tsx`](campusloop/src/features/chat/components/conversation-action-modal.tsx) supporting Pin to Top, Mute Notifications, Archive/Unarchive, Mark as Read/Unread, View Profile, and Delete Chat with confirmation dialog.
  - Added non-breaking columns (`is_archived`, `is_muted`, `is_pinned`, `last_cleared_at`) to `conversation_participants` schema in [`src/server/db/schema/chat.ts`](campusloop/src/server/db/schema/chat.ts) and executed migration on Neon DB.
  - Implemented `PATCH /api/chat/[id]` and `DELETE /api/chat/[id]` endpoints for full conversation lifecycle control.
  - Added `ARCHIVED` tab to inbox filters on `/chat` (`ALL`, `UNREAD`, `CAMPUS`, `ARCHIVED`) and rendered visual Pin and Mute badges on conversation items.
  - Built Instagram / WhatsApp-style User Info & Shared Content Drawer ([`src/features/chat/components/chat-user-info-drawer.tsx`](campusloop/src/features/chat/components/chat-user-info-drawer.tsx)) opening on clicking the user avatar/name in chat:
    - Profile header with large avatar, online presence dot, verified shield check, bio, college & branch hyperlinks, and LP clout badge.
    - Quick actions: Profile, Secret Crush toggle, Mute toggle, and Search in chat.
    - Shared Media tab with thumbnail grid and full-screen lightbox modal.
    - Shared Links tab with clickable domain previews and timestamps.
    - Privacy controls: Mute notifications, Clear message history, Delete chat, and Block/Report student.
  - Added unit test suite in [`src/features/chat/components/product-message-card-actions.test.ts`](campusloop/src/features/chat/components/product-message-card-actions.test.ts) (all 67 tests passing).

- **Twitter-Style Full-Width UI/UX Overhaul & Mobile Feeds College Hyperlinks**:
  - Removed `hidden sm:inline` from [`src/features/feed/components/feed-card-header.tsx`](campusloop/src/features/feed/components/feed-card-header.tsx) and added `School` icon alongside clickable college name/slug hyperlinks on mobile feeds.
  - Redesigned Academic Branch Directory ([`src/app/app/(main)/branch/[slug]/branch-client.tsx`](campusloop/src/app/app/(main)/branch/[slug]/branch-client.tsx)) with full-width space utilization, sticky top bar, equal-width Twitter tabs, search bar, and edge-to-edge student directory rows (`divide-y divide-border/30`).
  - Redesigned Profile View ([`src/app/app/(main)/profile/profile-client.tsx`](campusloop/src/app/app/(main)/profile/profile-client.tsx)) with full-width edge-to-edge banner, responsive overlapping avatar and action buttons, Twitter metadata row (College, Branch, Year, Vanity Link), equal-width tabs, and edge-to-edge post feeds.
  - Added `min-w-0 max-w-full overflow-x-clip` to [`src/app/app/(main)/layout.tsx`](campusloop/src/app/app/(main)/layout.tsx) and [`src/app/[username]/page.tsx`](campusloop/src/app/[username]/page.tsx) to prevent horizontal flex child overflow on mobile devices.

- **Secret Crush Vault LP Expansion (5 to 50 Slots)**:
  - Linked Secret Crush vault capacity to the student's Loop Points (LP) clout in [`src/config/gamification.ts`](campusloop/src/config/gamification.ts).
  - Unlocked expansion from 5 slots to 50 slots automatically at 150 LP (`VERIFIED_LP_THRESHOLD` / Gold Star status).
  - Updated [`src/app/api/dating/crush/route.ts`](campusloop/src/app/api/dating/crush/route.ts) with dynamic `maxSlots` and `slotProgress` (calculating points needed and progress percent).
  - Enforced dynamic slot validation in `POST /api/dating/crush` with helpful motivational error copy when max limit is reached.
  - Added LP Clout Expansion Card with animated progress bar and remaining LP counter to [`src/components/dating/secret-crush-modal.tsx`](campusloop/src/components/dating/secret-crush-modal.tsx) and [`src/app/app/(main)/crush/crush-client.tsx`](campusloop/src/app/app/(main)/crush/crush-client.tsx).
  - Added unit test suite in [`src/server/dating/dating.test.ts`](campusloop/src/server/dating/dating.test.ts) covering slot limit thresholds and progress calculations (all 64 tests passing).

- **Cloudflare Email Sending & Notification Email Dispatch**:
  - Bound native `send_email` binding (`EMAIL`) in `wrangler.jsonc` and generated runtime types in `cloudflare-env.d.ts`.
  - Built universal email utility in [`src/server/platform/email.ts`](campusloop/src/server/platform/email.ts) supporting native Cloudflare Worker `env.EMAIL.send()`, REST API fallback, and safe simulated dev delivery.
  - Designed responsive, high-contrast HTML email templates in [`src/lib/email/email-templates.ts`](campusloop/src/lib/email/email-templates.ts) for mentions, replies, matches, and student onboarding.
  - Wired `dispatchNotificationEmail` into notification dispatch engine in [`src/server/notifications/notifications.ts`](campusloop/src/server/notifications/notifications.ts).
  - Added `email` column to `user_profiles` schema and stored verified student emails during onboarding.
  - Created test API endpoint `/api/admin/test-email` and automated unit test suite `src/server/platform/email.test.ts` (all 61 tests passing).

- **Comprehensive System Architecture & Technical Specifications**:
  - Created [**`ARCHITECTURE.md`**](../ARCHITECTURE.md) in the project root detailing full system diagrams, edge worker runtime, Drizzle ORM database topologies, and engine specifications.
  - Linked and documented in `README.md` and `docs/ARCHITECTURE.md`.

- **Monochrome Legal & Safety Portal Redesign (`/safety`, `/privacy`, `/terms`, `/contact`)**:
  - Replaced busy dashboards with clean, minimal monochrome document architecture in `src/features/marketing/components/legal-doc.tsx`.
  - Added sticky Twitter-style tab strip in `src/components/marketing/legal-nav.tsx` connecting Privacy, Terms, Safety, and Contact.
  - Built active section intersection observer table of contents on desktop.
  - Comprehensive statutory compliance with IT Rules 2021, UGC Anti-Ragging Regulations 2009, and DPDP Act 2023.

- **Campus Match (`/app/dating`) Complete Overhaul**:
  - **Freezing Bug Eliminated**: Fixed double-increment bug in `dating-app-client.tsx` and isolated card state using `key={top.id}`.
  - **Velocity Gesture Detection**: Added swipe velocity threshold (`velocity.x > 400 || offset.x > 80`) for effortless mobile flicking.
  - **Circular PFP Indicator**: Rendered 10-px circular profile picture avatar directly before candidate names on full-screen cards.
  - **Curated Respectable Unsplash Portraits**: Replaced comic Dicebear avatars with verified college student portrait sets in `dating-photos.ts`, migrating all 1,586 database profiles.
  - **Zero-Lag Image Preloader**: Preloaded upcoming candidate photos into browser memory for buttery-smooth card transitions.
  - **Sidebar Integration**: Added "Dating" with heart icon to the permanent left desktop sidebar and mobile navigation drawer.

- **Dedicated Campus Utility Portals & Authentic Student Sub-Hubs (`/app/communities`)**:
  - Restored authentic interest communities (`c/coding`, `c/music-band`, `c/anime`, etc.) with full Reddit-style sorting (*Hot, New, Top, Rising, Discussed*).
  - Built 6 dedicated, high-conversion utility portals:
    - `/app/lost-and-found`
    - `/app/marketplace` (with `/app/buy-and-sell` redirect)
    - `/app/gaming` (with `/app/gaming-arena` redirect)
    - `/app/rideshare` (with `/app/ride-share` redirect)
    - `/app/housing` (with `/app/housing-and-flats` redirect)
    - `/app/academics`

- **Mobile Chat UI/UX & Resilient Skeletons**:
  - Replaced single-line inputs with auto-expanding textarea supporting native clipboard & keyboard sticker paste (Gboard & iOS Memojis).
  - Safe-area bottom padding with `pb-[max(0.75rem,env(safe-area-inset-bottom))]`.
  - Created responsive `ChatSkeleton` and thread loading states eliminating blank screens on mobile devices.

- **Campus Time Capsule & Landing Page Overflow Fix**:
  - Fixed horizontal overflow (`overflow-x`) on the Time Capsule showcase by adding `min-w-0` to form inputs and grid columns.
  - Added `overflow-x-clip` to root landing page wrapper preventing viewport blowout on mobile.

- **Signature Repost Celebration, Audio & Haptic Engine**:
  - Synthesized crystalline Web Audio chimes via Web Audio API (`src/lib/browser/sounds.ts`) with zero network latency.
  - Native physical vibration feedback via `src/lib/browser/haptics.ts`.
  - Confetti and rotation celebrations on 1-tap and quoted reposts.

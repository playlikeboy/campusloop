# CampusLoop

<p align="center">
  <img src="public/logo.png" alt="CampusLoop logo" width="88" height="88" />
</p>

<p align="center">
  <strong>Where college hangs out</strong><br />
  The social app for college students, on every campus. Free to join from any country.
</p>

<p align="center">
  <a href="https://campusloop.space"><strong>Website</strong></a> ·
  <a href="https://campusloop.space/download"><strong>Android beta</strong></a> ·
  <a href="https://campusloop.space/launch/campusloop-launch.mp4"><strong>Launch film</strong></a> ·
  <a href="https://www.instagram.com/campusloop.space/"><strong>Instagram</strong></a> ·
  <a href="https://www.producthunt.com/products/campusloop"><strong>Product Hunt</strong></a>
</p>

---

## What it is

College life is spread across WhatsApp groups, confession pages, Discord servers and event links. CampusLoop puts it in one app. The directory lists about 35,000 colleges in 199 countries, each with its own campus space. Anyone can join and look around; verifying a college email adds the verified badge.

The app has five tabs:

| Tab | What you get |
|---|---|
| **Home** (`/feeds`) | Your campus feed, polls, stories and communities |
| **Explore** (`/explore`) | Search people, posts, colleges and hashtags |
| **Confessions** (`/confessions`) | Anonymous posts from your campus |
| **Learn** (`/courses`, `/academics`) | Free courses, notes and past papers for your branch |
| **Chat** (`/chat`) | Direct messages and group chats with your batch |

Also inside: events (`/events`), the campus board (`/board`), Secret Crush (`/crush`), your profile with streaks and Loop Points (`/profile`), invites, and push notifications for replies, events and streaks. The tabs are defined in [`src/config/navigation.ts`](src/config/navigation.ts).

## Android betas

Three Android builds run side by side while we pick one. All are signed with the same release key.

| App | Package | Source | Download |
|---|---|---|---|
| Native (Expo) | `space.campusloop.app` | [`apps/mobile`](apps/mobile) | [campusloop-beta.apk](https://github.com/playlikeboy/campusloop/releases/download/beta/campusloop-beta.apk) |
| Web app (Capacitor) | `space.campusloop.web` | [`apps/capacitor`](apps/capacitor) | [campusloop-web-beta.apk](https://github.com/playlikeboy/campusloop/releases/download/beta-web/campusloop-web-beta.apk) |
| Chrome app (TWA) | `space.campusloop.twa` | [`apps/twa`](apps/twa) | [campusloop-twa-beta.apk](https://github.com/playlikeboy/campusloop/releases/download/beta-twa/campusloop-twa-beta.apk) |

GitHub Actions builds each APK when its folder changes and uploads it to the matching release (`beta`, `beta-web`, `beta-twa`).

## Tech stack

- **Web:** Next.js 16 (App Router), React 19, Tailwind CSS v4, SWR
- **Data:** PostgreSQL on Neon, Drizzle ORM, Upstash Redis
- **Auth:** Hexclave (college email + Google), plus an OAuth/OIDC server for the mobile app
- **Hosting:** Cloudflare Workers via OpenNext, KV incremental cache (R2 is switched off for now), D1 tag cache
- **Push:** Web Push (RFC 8291, VAPID) and Expo push
- **Feed ranking:** value model with per-post engagement stats, test pools for new posts and a personal interest vector ([docs/RECOMMENDATION_ALGORITHMS_DEEP_DIVE.md](docs/RECOMMENDATION_ALGORITHMS_DEEP_DIVE.md))
- **Tooling:** Bun, TypeScript 7, Vitest, oxlint, Biome

## Project layout

```
src/app/            routes (App Router); (app)/(main) holds the logged-in tabs
src/components/     UI, shells, feature components
src/lib/            feed ranking, push, growth, auth helpers, analytics
src/server/db/schema/index/      Drizzle schema
drizzle/manual/     hand-applied SQL for production
apps/mobile/        Expo Android app
apps/capacitor/     Capacitor Android app
apps/twa/           Trusted Web Activity Android app
scripts/            seeding, data import, launch film, design checks
docs/               architecture, analytics, API and feature notes
.github/workflows/  lint and deploy, APK builds, daily data jobs, manual cron runs
```

## Run it locally

```bash
git clone https://github.com/playlikeboy/campusloop.git
cd campusloop
bun install
cp .env.example .env    # then fill in the values
bun run dev
```

The minimum to boot is `DB_URL`, `NEXT_PUBLIC_HEXCLAVE_API_URL`, `NEXT_PUBLIC_HEXCLAVE_PROJECT_ID` and `HEXCLAVE_SECRET_SERVER_KEY`. Everything else (push, email, Redis, image upload) is optional and turns off cleanly when missing. See [`.env.example`](.env.example) for the full list.

### Database

Apply schema changes with `bun run db:push`. Don't use `drizzle-kit generate`: the old migration chain in `drizzle/` is stale. SQL for production goes in [`drizzle/manual/`](drizzle/manual/).

### Checks

Run these before pushing. CI runs lint, typecheck, tests and the design check on every push to `main`, then deploys if they pass.

```bash
bun run typecheck      # 0 errors
bun run lint           # 0 errors
bun run test           # vitest
bun run check:design   # design-system rules
bun run build
```

The build needs about 5 GB of memory. Stop other `next dev` servers first.

## Deploy

Pushing to `main` runs [`deploy.yml`](.github/workflows/deploy.yml), which lints, type-checks and tests, then builds with OpenNext and deploys to Cloudflare Workers. To deploy by hand: `bun run deploy`.

### Scheduled jobs

A Cloudflare cron trigger fires every 5 minutes ([`wrangler.jsonc`](wrangler.jsonc), [`custom-worker.ts`](custom-worker.ts)). [`src/lib/cron/schedule.ts`](src/lib/cron/schedule.ts) decides which `/api/cron/*` routes are due:

| Job | When |
|---|---|
| Email campaigns | Every 5 min |
| AI buddy | Every 10 min |
| Telegram tick | Every 15 min |
| Engagement reminders and nudges | Every 30 min |
| Plan expiry and streak freezes | Hourly, at :20 |
| Telegram digest | Daily, 03:30 UTC |

The matching `*-cron.yml` workflows in GitHub Actions have no schedule. They are kept for manual runs.

These still run on a GitHub Actions schedule: `daily-academic-materials.yml`, `daily-opportunities.yml`, `bing-submit.yml` and `bluesky-promote.yml`.

## Docs

- [Architecture](docs/ARCHITECTURE.md)
- [Feed ranking](docs/RECOMMENDATION_ALGORITHMS_DEEP_DIVE.md)
- [Mobile API and auth](docs/mobile-api.md)
- [Analytics events](docs/analytics.md)
- [Design system](DESIGN.md)
- [Changelog](docs/CHANGELOG.md)

## Policies

[Safety](https://campusloop.space/safety) · [Privacy](https://campusloop.space/privacy) · [Terms](https://campusloop.space/terms) · [Contact](https://campusloop.space/contact)

## License

Proprietary. The source is public to read, but all rights are reserved. See [LICENSE](LICENSE).

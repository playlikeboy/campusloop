# The rebuild

Started 2026-12-31. This is the leading plan for CampusLoop. When another document disagrees with it, this one counts.

CampusLoop is a social app for college students: one place for people, posts, chat, clubs, events and study. It is not a notes site. The old interface showed everything at once. The new one shows five places and keeps the rest one tap deeper.

Read with:

- [STRUCTURE.md](STRUCTURE.md): where code lives and what may import what.
- [RULES.md](RULES.md): the numbered product and code rules, and how each one is checked.
- [../DESIGN.md](../DESIGN.md): the visual system.

## 1. Every feature, and where it goes

**Keep** means it is in the tab bar or on a first screen. **Discover** means one tap inside Discover. **Profile** means it lives under your own profile. **Archive** means the page still works and stays in search engines, but no menu shows it. It is listed on `/everything`. **Remove** means the feature is gone and its URL redirects.

| Feature | URL | Place | Reason |
|---|---|---|---|
| Feed | `/feeds` | **Keep**, Home tab | The core of the app |
| Post, comments | `/post/*` | **Keep**, centre button | Text, photo, poll, question, confession in one composer |
| Reels | `/reels` | **Keep**, Reels tab | Full-screen posts: photos, video, and text as posters |
| Chat and calls | `/chat` | **Keep**, Home header | Friends bring people back |
| Activity | `/notifications` | **Keep**, Home header | Real replies first |
| Discover and search | `/explore` | **Keep**, Discover tab | The door to everything below |
| Profile, follows | `/profile`, `/@name` | **Keep**, Profile tab | Identity, posts, green and blue ticks |
| Streak and Loop Points | `/streaks` | **Keep**, small flame on Home and Profile | Rewards any real action |
| Polls | `/posts/poll` | **Keep**, inside the feed | One question of the day |
| Stories | `/stories/new`, `/story/*` | **Keep**, row on Home | The first item is always "Add story" |
| Courses | `/courses/*`, `/learn/*` | **Discover**, first row | Works alone, strong in search |
| Notes and PYQs | `/academics/*` | **Discover** | Works alone, strong in search |
| Communities | `/communities/*` | **Discover**, called Clubs | |
| Events | `/events/*`, `/e/*` | **Discover** | |
| Confessions | `/confessions` | **Discover** | Moderated posts, never private anonymous messages |
| Colleges | `/colleges`, `/college/*` | **Discover** | Every college page stays public |
| Articles | `/articles/*` | **Discover** | Search traffic |
| Originals | `/originals/*` | **Archive**, linked from the Instagram page and the sitemap | Our own series. They bring Instagram followers to the site. See `ORIGINALS.md` |
| Attendance calculator | `/tools/attendance` | **Archive**, linked from the sitemap and Seventy-Five | Search traffic |
| Play hub and daily trivia | `/play`, `/play/trivia` | **Discover** | A daily habit that needs nobody else |
| Hashtags | `/hashtag/*` | **Discover**, trending row | |
| Saved | `/saved` | **Profile** | Posts and notes on one screen |
| Certificates | `/certificates/*` | **Profile** | |
| Badges | `/play/achievements` | **Profile** | |
| Invites | `/invites` | **Profile** | |
| Plans | `/pricing`, `/settings/plan`, `/insights` | **Profile** | The blue tick |
| Settings, verification, connected apps | `/settings/*`, `/developer` | **Profile** | The green tick |
| Campus Match | `/matching/*` | **Archive**, 18 and over | Needs many active people. Not in the store apps |
| Secret Crush | `/crush` | **Archive**, 18 and over | Same |
| Anonymous questions | `/ask/*` | **Archive** | Not in the store apps |
| Birthdays, branch directory | `/birthdays`, `/branch/*` | **Archive** | Thin at small colleges |
| Campus board: housing, rides, buy and sell, lost and found | `/board`, `/hub/new` | **Archive** until a campus is busy | Opens by itself through the campus unlock |
| Browser games | `/play/games/*` | **Archive** | Search traffic only |
| This or That, Branch Wars, Seasons | `/play/*` | **Archive** | |
| Developer pages, aspirants, products, investors, guide | public pages | **Archive**, in the footer | |
| DP Battle | `/play/dp-battle` | **Remove** | Voting on people's photos. Unsafe for minors and against store rules |
| Meme War | `/play/meme-war` | **Remove** | Memes are normal posts |
| Season themes, light theme | | **Remove** | One look |
| Reddit reels and Reddit import | | **Remove** | Not our members' content |

### What we show in marketing

1. Your college, in one app: the feed, the people, the clubs.
2. Real students only: the green tick comes from a college email.
3. Confessions and polls that stay kind, because people moderate them.
4. Chat and stories with people from your campus.
5. Free courses and notes for the week before the exam.

We never market dating, anonymity as the main point, or games.

## 2. Screens

The tab bar has five items: Home, Discover, Create, Reels, Profile. Chat and Activity are round buttons at the top of Home. Nothing else is in the navigation. A desktop shows the same five places, plus Chat and Activity, in a rail on the left.

One shell wraps every app page and never remounts. It holds the tab bar, the rail and the global sheets. A page never brings its own shell. That was the cause of the jumps between sections.

| Group | Shell | Pages |
|---|---|---|
| `(site)` | Marketing header and footer | Landing, about, help, legal, guide, pricing, colleges request, `/everything` |
| `(auth)` | None | Sign in, sign up, onboarding, OAuth |
| `(app)/(browse)` | App shell | Public pages that search engines read. They never read the session on the server |
| `(app)/(member)` | App shell | Pages that need an account. One layout checks the session, onboarding and bans |
| `(app)/(focus)` | App shell without the tab bar | Composer, chat thread, story viewer, lecture player |
| `admin` | Admin shell | Seven sections |
| `api` | None | |

## 3. Redirects

Every old public URL still answers. Permanent redirects (308) live in `next.config.ts`:

| Old | New |
|---|---|
| `/academics/study-material` | `/academics` |
| `/academics/study-material/saved`, `/academics/saved` | `/saved?tab=notes` |
| `/colleges/:slug` | `/college/:slug` |
| `/c/:id` | `/communities/:id` |
| `/a/:slug` | `/articles/:slug` |
| `/profile/:username` | `/@:username` |
| `/events/:id` | `/e/:slug` |
| `/dating/*`, `/matching/filters` | `/matching/*`, `/matching/settings` |
| `/dating/requests`, `/matching/requests` | `/crush` |
| `/stories` | `/feeds` |
| `/more`, `/sitemap`, `/ecosystem` | `/everything` |
| `/docs`, `/docs/:slug` | `/guide`, `/guide/:slug` |
| `/pitch`, `/overview` | `/investors` |
| `/housing/new`, `/rideshare/new`, `/buy-and-sell/new`, `/lost-and-found/new` | `/hub/new?type=…` |
| `/play/dp-battle` | `/play` |
| `/play/meme-war`, `/play/meme-war/new` | `/posts/meme`, `/post/new?type=MEME` |
| `/posts/confession` | `/confessions` |

## 4. Stack

| Layer | Choice | Why |
|---|---|---|
| Web | Next.js 16.5, React 19.3, Turbopack | Server HTML for search engines, and the newest security fixes |
| Host | Cloudflare Workers through OpenNext, pages cached in KV | Close to every student |
| Data | Neon Postgres, Drizzle, Upstash Redis | Already in use; the queries were the slow part, not the database |
| UI | Tailwind 4 tokens, Base UI, CSS motion, view transitions | No animation library in the bundle |
| Lists | `content-visibility`, then virtua | 4 KB |
| Client data | SWR with a saved first page per user | Opens with content |
| Phone apps | Expo SDK 58 in `apps/mobile` | Native screens. Apple refuses wrapped websites |
| Checks | TypeScript 7, oxlint, Biome, Vitest, our own scripts | The whole check runs in seconds |

Looked at and not used: Blood for the website, login or payments (its own notes say it is for local tools until version 1.0), vinext (promising, but unproven with our login and cache), partial prerendering (not finished on Cloudflare), Capacitor and TWA wrappers for the stores.

## 5. Order of work

1. Upgrade the stack. One deploy, no visual change.
2. Move the code into the new structure. One deploy, no visual change.
3. Design tokens, primitives, shell. Then Home, Discover, Create, Reels, Profile, post, chat, activity, sign-in, onboarding and the landing page.
4. Every other page, admin last.
5. Seeded data: a register for every seeded row, a trash table, an admin page to delete a batch. Then remove the old seeds.
6. Faster reads: placement near the database, cached public pages, one badge request instead of four pollers.
7. The phone apps.

Each step goes through a pull request, the checks, and a look at the live site.

## 6. What must not break

- The address, title, description, canonical and structured data of every page in the sitemaps.
- Real members, their posts, chats, courses and certificates.
- The API used by the phone app (`docs/mobile-api.md`).

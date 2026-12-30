# AGENTS.md: instructions for agents and developers

CampusLoop is a social app for college students: feed, chat, clubs, events, reels, courses and notes in one place. It runs on Next.js 16 (App Router), Cloudflare Workers, Neon Postgres with Drizzle, Upstash Redis and Hexclave Auth.

## Read first

| Document | What it decides |
|---|---|
| [docs/REBUILD.md](docs/REBUILD.md) | The leading plan: every feature and its place, screens, stack, order of work |
| [docs/STRUCTURE.md](docs/STRUCTURE.md) | Where code lives and what may import what |
| [docs/RULES.md](docs/RULES.md) | The numbered product and code rules, and how each is held |
| [DESIGN.md](DESIGN.md) | The visual system |
| [docs/PLANS.md](docs/PLANS.md) | State of every older plan. Read it before starting planned work |

## The code in one minute

```
src/app/            routes only
src/features/<name> one product area: components, hooks, lib
src/ui/             the design system
src/server/<domain> database, secrets, rules a browser must not see
src/lib/<topic>     pure helpers
src/config/         constants, navigation, seasons, social links
```

`bun run check` runs lint, types, design, structure and all tests at the same time, the same list as CI. Run it before every push. `scripts/structure-baseline.json` holds what is still wrong. Its numbers may fall and never rise. After you improved something, run `bun run check:structure --update`.

## Rules that are easy to break

**Never do these**

- Never run `deploy`, `upload`, `db:push`, `db:migrate`, `db:rollback-500`, `db:backfill-anon` or any `db:seed*` script against production.
- Never delete member data. Never edit `.env*` secrets.
- Never invent statistics, testimonials or member counts. Every number on a screen comes from the database. The college count comes from `getPublicStats()`.
- Never put member data, private numbers or contact lists into this repository. It is public.

**Accounts**

- Sessions come from Hexclave. A route calls `requireProfile` first, then `requireCapability` for the action. Client components use `useProfile()`.
- `src/server/auth/user-sanctions.ts` decides whether a banned or suspended member may act.
- A form that works without an account, or creates one, uses `useHumanCheck` in the browser and `verifyHuman` on the server with the same action name (`src/server/security`).

**Posting**

- Every way to publish text calls `decidePostStatus` (posts), `refuseSpamComment` (comments) or `refuseMemberLink` (no review queue). The rules and limits are in `src/server/moderation/link-spam.ts`.
- A normal post goes live at once. Nothing is held only because its author is new.
- An anonymous post never carries its author to the browser. `stripAuthorForAnonymity` in `src/server/feed/feed.ts` is the boundary.
- Links written by members use `MemberLink` or `MEMBER_LINK_REL`.
- Third-party HTML goes through `cleanPostHtml` before it is shown.

**Server**

- Every public limit is a row in `src/server/platform/rate-limits.ts`, enforced by `src/middleware.ts`. No route has its own limiter.
- Redis, Qdrant and AI providers may be down. Every page works without them. Qdrant has a 600 ms limit and falls back to Postgres.
- Calls: signalling runs through the worker and `call_sessions`. Audio and video go from browser to browser. The worker never relays media. All WebRTC code is in `src/features/calls/lib/call-engine.ts`.
- Avoid nested `with` on the same table in `db.query`. Load the second level in one batch.
- Schema changes add only. Production SQL lives in `drizzle/manual/` and is applied by hand.

**Pages**

- `page.tsx` and `layout.tsx` are server components. Interactive parts are client components in a feature.
- Creating and editing happen on their own page, not in a dialog. Dialogs and sheets are for one small action.
- A public URL never becomes a 404. A moved page redirects with 308.
- The root layout and the app shell load on every page. They never import `motion/react`, `@animateicons/react` or `@/ui/animated-icon`. Use `AnimatedIcon` from `@/ui/motion-icon` and the `cl-*` classes.
- Navigation has one source: `src/config/navigation.ts`. Social links have one source: `src/config/social.ts`.
- No emoji in the interface. Icons come from `lucide-react`.

**Admin**

- `/admin` lists real tools only. Navigation lives in `ADMIN_NAV_SECTIONS` (`src/config/navigation.ts`), which also feeds the mobile drawer and the search.
- Every action writes an audit row.

## Update the guide with every feature change

`src/lib/guide/entries/*.ts` is the source for `/guide`, `/llms.txt`, `/llms-full.txt` and the guide sitemap. When a feature, a flow, a price or a route changes:

1. Edit the entry, or add one, and set `updated` to today. Remove the entry of a removed feature and every `related` link to it.
2. Product-level changes go into `PRODUCT_OVERVIEW` and `INVESTOR_POINTS` in `src/lib/guide/index.ts`.
3. Longer engineering texts live in `src/lib/guide/docs-features.ts`.
4. Write for students first. Plain words, no claims that cannot be checked.

`src/lib/guide/guide.test.ts` fails on missing parts, broken links and routes that do not exist.

## Git and deploy

- Work on a branch, open a pull request, merge when the checks pass. A merge to `main` deploys (`.github/workflows/deploy.yml`).
- One pull request does one thing. Moving code and changing behaviour are two requests.
- After a deploy, open the live site and look at what changed.
- Commit messages: `feat:`, `fix:`, `refactor:`, `docs:`, `test:`, `chore:`, `perf:`, `ci:`.

## Skills in this repository

`.agents/skills` holds one real copy of each skill. `.claude/skills` links to it.

| Skill | Use it for |
|---|---|
| `campusloop-guide` | Architecture, conventions and workflows |
| `campusloop-design-qa` | Design, trust and accessibility review |
| `campusloop-ui-check` | Opening screens in a browser, phone and desktop |
| `campusloop-growth` | Who joins, where they stop, what to change next |
| `campusloop-ship` | Checks, commit, push, deploy, look at the live site |
| `add-courses` | Importing and publishing courses |

## graphify

This project can have a knowledge graph at graphify-out/ with god nodes, community structure, and cross-file relationships. The folder is gitignored, so a fresh clone has none; build it with `/graphify`. Without `graphify-out/graph.json`, skip these rules and search the code directly.

When the user types `/graphify`, use the installed graphify skill or instructions before doing anything else.

Rules:
- When graphify-out/graph.json exists, run `graphify query "<question>"` before your first grep, search or source-file read for a codebase question, and put this rule in every subagent prompt that explores code. Read raw files only for lines the graph or an earlier read already located. Use `graphify path "<A>" "<B>"` for relationships and `graphify explain "<concept>"` for focused concepts. These return a scoped subgraph, usually much smaller than GRAPH_REPORT.md or raw grep output.
- Dirty graphify-out/ files are expected after hooks or incremental updates; dirty graph files are not a reason to skip graphify. Only skip graphify if the task is about stale or incorrect graph output, or the user explicitly says not to use it.
- If graphify-out/wiki/index.md exists, use it for broad navigation instead of raw source browsing.
- Read graphify-out/GRAPH_REPORT.md only for broad architecture review or when query/path/explain do not surface enough context.
- After modifying code, if the graph exists, run `graphify update .` to keep the graph current (AST-only, no API cost).

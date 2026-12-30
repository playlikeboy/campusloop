# Code structure

Where code lives in `src`, what each folder may import, and how a check stops the rest. The rules here carry numbers in [RULES.md](RULES.md).

## The tree

```
src/
  app/                  Routes only: page, layout, route, loading, error, metadata
  features/<name>/      One product area
    components/
    hooks/
    lib/
  ui/                   The design system. Knows nothing about CampusLoop's features
    hooks/  styles/
  server/<domain>/      Database, secrets, and rules a browser must not see
    db/                 Schema and client
    platform/           Redis, cache, env, background work
  lib/<topic>/          Pure helpers that run anywhere
    browser/            The only part of lib that may touch window
  config/               Constants
  test/                 Test helpers
```

`middleware.ts` stays in `src`. Tests sit next to the file they test.

## What may import what

| Folder | May import |
|---|---|
| `app` | everything, except `server/db` |
| `features/<name>` | itself, the base features, `ui`, `lib`, `config`. From `server`: types and `"use server"` files only |
| `ui` | `ui`, `lib`, `config` |
| `server` | `server`, `lib`, `config` |
| `lib` | `lib`, `config` |
| `config` | `config` and icon packages |

Imports of types only (`import type`) from `server` are also allowed in `lib` and `config`, because they carry no code.

The base features are `session`, `auth`, `media`, `sharing` and `trust`. Any feature may import them. Other features import each other only when the pair is on the list in `scripts/structure-baseline.json`. The list gets shorter. When two features need the same thing, move it to `lib`, `ui` or a base feature.

`oxlint` enforces the table through `no-restricted-imports`, one block per folder in `.oxlintrc.json`. `scripts/check-structure.ts` covers what a linter cannot see: features that import each other, code beside routes, long files, `fetch` in components, browser dialogs, and write routes without a guard. It compares each count with the baseline. A count may fall and may never rise. `bun run check:structure --list <check>` shows the places.

## Route groups

A group exists because of its shell and its access rule, never because of a topic.

| Group | Shell | Access | Search engines |
|---|---|---|---|
| `(site)` | Marketing header and footer | Open | Index |
| `(auth)` | None | Open | No index |
| `(app)/(browse)` | App shell | Open. The server never reads the session | Index |
| `(app)/(member)` | App shell | Session, onboarding and ban are checked once, in the group layout | No index |
| `(app)/(focus)` | App shell without the tab bar | Same as `(member)` | No index |
| `admin` | Admin shell | Admin role | No index |
| `api` | None | Each route calls a guard | |

There is one root layout. The app shell is one client component in `(app)/layout.tsx`. It takes no server data, so moving between pages never remounts it and nothing on the screen jumps.

A new page goes into the group whose access rule it needs. If a page needs a different shell, the shell gets an option. The page never brings its own.

## Where does this go?

1. It answers a URL: `app`.
2. It reads or writes the database, or uses a secret: `server/<domain>`.
3. It looks the same for any product: `ui`.
4. It is a pure function with no React and no database: `lib/<topic>`.
5. It is a constant that more than one area reads: `config`.
6. Everything else belongs to one feature: `features/<name>`.

## Reading and writing data

- A page calls a read function in `server/<domain>` and passes plain props down. The page never writes a query.
- A client component reads through SWR with the shared fetcher in `lib/browser/api`. It never calls `fetch` itself.
- A write goes through a server action in `server/<domain>/actions.ts` or a route under `app/api`. Both call a guard first, then a schema, then a limit, then the work.
- Public pages carry no viewer data in their HTML. Votes, follows, progress and membership arrive from the browser afterwards, so the page can be cached for everyone.
- Every row a script or an admin seeds is written through `server/seeds`, which registers it. See the seeded data rules.

## Names

- Files: `kebab-case.tsx`. Components: `PascalCase`. Hooks: `use-something.ts` exporting `useSomething`.
- Server read functions start with `get`, `list` or `count`. Writes start with a verb: `createPost`, `banMember`.
- One component per file. Small private helpers may stay in the same file.
- No `index.ts` that re-exports a folder. Import the file.

## Size

A file has at most 400 lines and a function at most 150. Data files, schema files and generated files are exempt. When a file grows past the limit, split it by what it does, not by line count.

## Adding a feature

1. Read [REBUILD.md](REBUILD.md). A new feature starts inside Discover or Profile, never in the tab bar.
2. Add the row to the feature table and say what it replaces.
3. Create `features/<name>`, and `server/<name>` if it stores data.
4. Add the page to the right route group, with metadata, a loading state, an empty state and an error state.
5. Add its write routes to the guard and limit lists.
6. Add or update the guide entry in `src/lib/guide/entries`.
7. Run `bun run check`.

## Checks

| Command | What it does |
|---|---|
| `bun run lint` | oxlint: bugs, React rules, import boundaries, no `console.log` |
| `bun run typecheck` | TypeScript |
| `bun run test` | Vitest |
| `bun run check:design` | Colours, fonts, radii, icons, dialogs |
| `bun run check:structure` | Everything in this document that a linter cannot see |
| `bun run check` | All of the above. The same list runs before every deploy |
| `bun run check:seo take --base https://campusloop.space --out before.json` | Before a release: saves what search engines read on about 500 public pages of the live site |
| `bun run check:seo take --base https://campusloop.space --out after.json --urls before.json` | After the release: reads the same pages again |
| `bun run check:seo compare before.json after.json` | Fails when a page got worse: status, title, canonical, robots, H1, structured data, words. `--allow` takes a list of expected changes |

# Internal app UI rebuild

Goal: replace the look and layout of every signed-in screen without changing what the app does.

Size when this started (2026-12-28): 114 pages, about 700 component files, about 100,000 lines. It is replaced in stages. Each stage ships on its own and leaves the app working.

## Rules

- Only markup, classes and layout change. Hooks, API routes, server actions, database code, URLs and analytics events stay as they are.
- Old markup is deleted in the same commit that replaces it. No second copy of a screen, no feature flag.
- Shared parts first, pages after: a page should end up with less styling of its own.
- Every stage passes types, lint, `check:design`, all tests and a production build, and is looked at on phone and desktop in both themes before it is pushed.

## Direction

The app is a pinboard. The page is a tinted ground, and what people post sits on it as sheets.

- **Ground and sheets:** inside `.app-surface` the page is tinted, and posts, panels and forms are `bg-surface` sheets. On phones a sheet runs edge to edge; from 640px it has 20px corners.
- **One heading voice:** page titles use the sticker caption type through one shared header.
- **Where you are:** the open section in the sidebar and tab bar is a solid sticker, not a pale tint.
- **Colour laws** in `docs/DESIGN_SYSTEM.md` still apply: violet acts, yellow is Loop Points, pink is Campus Match, mint is verified.

## Stages

| Stage | Screens | State |
|---|---|---|
| 0 | Overlays and sticky headers across the app | Done |
| 1 | Shell (sidebar, app bar, tab bar, drawer), ground, feed, post card, right rail, sheets on every panel | Done |
| 2 | Post page, comments, composer, stories, confessions, hashtag, saved, notifications | Done |
| 3 | Profile, settings, invites, streaks, ask, onboarding | Done |
| 4 | Communities, campus board, events, play | Done |
| 5 | Courses, player, study material, articles | Done |
| 6 | Chat, calls, Campus Match, Secret Crush | Done |
| 7 | Admin | Done |

## Menus (2026-12-29)

Phone tabs are Courses, Notes, Feed and Chat, because studying is what most members come for. Guests do not see Chat. The menu has three groups, Learn, Campus and You, and everything used less is under More.

Stories, Secret Crush, birthdays and the campus board are not in the menus, because almost nobody opened them. Their pages, links and data are unchanged. To bring one back, add it to `src/constants/navigation.ts`.

---
name: campusloop-growth
description: Measures who joins CampusLoop, where they stop and whether they come back, then picks the next change from that evidence. Use for questions about users, sign-ups, retention, drop-off, traffic, reminders or "why are people leaving", and before planning any feature meant to bring people in or back.
---

# CampusLoop growth

Measure first, change one step of the path, measure again. The repo is public, so numbers go in the reply to the owner, never in a committed file.

## 1. Get the numbers

```bash
bun run scripts/growth/weekly-report.ts
```

Read only: it runs in a READ ONLY transaction and prints counts, no names or emails. It shows four tables: joiners per week and how many came back, the course steps, reminders sent and clicked, and what members do.

For traffic use Google Analytics (property in `docs/analytics.md`) and Search Console. Rules that keep the answer honest:

- Look at **India only** first. Most "Direct" desktop traffic from other countries is bots with a session of a few seconds.
- Compare **weeks of joiners** (cohorts), not totals. A total goes up even when everybody leaves.
- `last_seen_at` misses people who only study. The report uses the later of last seen and last lecture.
- Old lecture ticks do not prove watching. `position_sec` does.
- Under about 30 people in a group, say the number of people, not a percentage.

## 2. Know the path

| Step | Where it happens | Code |
| --- | --- | --- |
| Arrives, mostly on a course page from ChatGPT or Google | `/courses/[slug]` | `src/app/(app)/(main)/courses/[slug]`, `src/lib/courses/door.ts` |
| Watches the first lectures without an account | `/learn/[slug]/[lectureId]` | `src/features/courses/components/learn`, mainly `join-gate.tsx` |
| Signs up | `/sign-up` | `src/features/auth/components` |
| Onboards on one screen when they came for a course | `/onboarding` | `src/app/(app)/onboarding` |
| Comes back to the lecture they stopped at | feed card, email and push | `src/features/feed/components/continue-course-card.tsx`, `src/lib/nudges/course-*.ts` |
| Meets people | feed, communities, chat | `src/features/feed/components` |

Find the step that loses the most people, and work on that one. Do not add a new feature to fix a step that people never reach.

## 3. Rules for changes

- The first tap must give what the visitor came for. No account wall, popup or banner before it.
- Test the changed step on a slow phone (`campusloop-ui-check`), not only on a laptop.
- Reminders: only in `src/lib/nudges`. At most one email a week for each person, always with an unsubscribe link. Never add a second sender.
- Never invent members, posts, reviews or statistics to make the site look busy.
- Removing a menu entry is fine when nobody uses it. Deleting member data is not.
- Add an event in `src/lib/browser/ga4.ts` for a new step, and list it in `docs/analytics.md`.

## 4. Judge the result

Wait until the new week of joiners is 7 days old. Compare it with the four weeks before. Report the number that moved, the number that did not, and what else changed in that week. If it did not move, remove the change or say why it stays.

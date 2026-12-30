# Global growth plan

Written 2026-12-28. The counts below are from the production database on that day.

## Where we are

| | |
|---|---|
| Colleges listed | 35,352 in 199 countries |
| Real members in India | 499, of whom 67 were active in the last 7 days |
| Real members outside India | 20, in 11 countries (UK 5, US 4, Pakistan 2, France 2, one each in 7 more) |
| Starter posts for colleges abroad | 312, with no comments or votes from real members |

What this says:

1. **The directory is global. The community is not.** A student in Lagos can find their college, but nobody is there yet.
2. **Starter posts alone do not bring people in.** 312 of them got no replies. They stop a page looking empty. They do not make anyone return.
3. **Density beats reach.** One college with 20 active students is worth more than 20 countries with one each, because people come back for people they know.

So the plan is to win a few campuses abroad, one at a time, and to give every new member a reason to bring classmates.

## The loop

1. A student sees something worth sharing: a poll result, a story image, their college page.
2. They open it without signing up, and it is about their college or their country.
3. They join, and the first screen asks for one small thing: vote, or answer one question.
4. They see how many classmates are still needed to start the campus (the goal is 5), and invite them.
5. Both people get 50 Loop Points when a friend joins.

Every step exists today. The work is to make each one land outside India.

## Phase 1: make the first visit feel local (shipped with this change)

- The landing story opens on the visitor's side of the world, with that city's time.
- Each country has its own college list at `/colleges?country=XX`, which search engines can index.
- The feed is no longer mostly `@campusloop` and one busy account.
- Welcome posts for one college stay at that college.
- 40 new conversation starters written for students abroad (`scripts/db/seed-global-starters.ts`). They are questions and polls, because those are the easiest things to answer. Each carries the "Starter post" label.

## Phase 2: win five campuses (weeks 1 to 4)

> Paused on 2026-12-29. Most new members come for a course and leave within a day, so keeping them comes first. Start this phase when a week of joiners keeps clearly more people after 7 days (`campusloop-growth` skill).

Pick the five colleges abroad that already have a real member, or where the team knows someone. Do not start with the most famous names.

For each one:

- **Find one founder.** Message the existing member personally. Ask them to bring four classmates, which starts the campus.
- **Give them something to post in the class group chat.** The invite story image already works in WhatsApp and Instagram.
- **Reply to every post within a day**, from a real person on the team. The first reply decides whether a new member posts again.
- **Time it.** Post when that campus is awake. Orientation, exam week and election week are the best moments.

Stop working on a campus that has not reached 5 members after three weeks, and move to the next.

## Phase 3: things people share (weeks 3 to 8)

> Items 1 to 4 were built on 2026-12-30. Result images need 3 votes. Translation waits for its condition: no country abroad has 100 active members.

In order of expected effect for the work involved:

1. **College against college polls.** One question, two campuses, a result image that names the winner. People share to win, and every share needs votes from classmates.
2. **Country boards.** The invite leaderboard split by country, so a small country can have a winner.
3. **Result images for every poll**, with the college name on them. Story images exist for invites; polls need the same.
4. **Local words in the app.** "Hostel", "mess" and "branch" mean little in Manchester. Use "dorm", "dining hall" and "major" where they fit the country. Do this before translating anything.
5. **Translation**, only when a country passes 100 active members and people there post in that language.

## Phase 4: search (starts now, pays off over months)

> State pages exist for countries with 300 or more colleges, for each state with at least 10. Most colleges abroad have no state saved, so few pages qualify until that data is filled in. The articles need students who live there, so nobody else should write them.

- Country pages are live. Add state or city pages only for countries with 300 or more colleges listed, so no page is thin.
- Write one honest article per target country about student life there, by a student there.
- Every college page should answer one question the college's own site does not, such as where students live or what the food is like, using members' posts.

## What we will not do

- No invented numbers, testimonials or member counts.
- No fake replies or votes on starter posts.
- No messages to people who did not ask for them.
- No starter posts at a college that has real activity. The feed already hides them there.

## What to measure

Check weekly. Every one of these comes from data the app already stores.

| Measure | Now | Target after 8 weeks |
|---|---|---|
| Colleges outside India with 5 or more real members | not measured yet | 5 |
| Real members outside India | 20 | 150 |
| New members who invite at least one friend who joins | not measured yet | 1 in 5 |
| New members who come back in their second week | not measured yet | 1 in 4 |
| Starter posts abroad with a real reply | 0 of 312 | 1 in 10 of the new ones |

The targets are goals the team can change, not forecasts. Measure the "not measured yet" rows in week 1, before starting phase 2.

If second-week return is under 1 in 10, stop inviting and fix the first week instead. More people joining an empty room makes it worse.

## Running the starter posts

```bash
bun run scripts/db/seed-global-starters.ts              # preview, writes nothing
bun run scripts/db/seed-global-starters.ts --apply      # posts the next 6
bun run scripts/db/seed-global-starters.ts --rollback   # removes the unanswered ones
```

Paused on 2026-12-29: starter posts get almost no replies. Do not run `--apply` before phase 2 starts again.

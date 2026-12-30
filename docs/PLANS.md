# Plans: what is done and what is open

Last checked: 2026-12-31. One row per plan in this repo. When two plans disagree, the newer decision counts. Update this file when a plan changes state, and write new plans here as a row.

| Plan | State | Open |
|---|---|---|
| [The rebuild](REBUILD.md) | **Leading plan.** Started 2026-12-31. | Its section 5 lists the steps |
| Retention plan (kept outside this public repo, because it has private numbers) | Its first steps are built. Since 2026-12-31 the site is social first, so "courses first" no longer applies. | Measure who returns after a week |
| [Global growth](GLOBAL_GROWTH_PLAN.md) | Phases 1 and 3 built, phase 4 partly. Phase 2 paused. | State data for colleges abroad, articles by local students, translation at 100 active members in a country |
| [Courses](COURSES_PLAN.md) | Built | Quizzes, transcripts, instructor analytics, paid courses |
| [Calls](WEBRTC_CALLING_DESIGN.md) | One-to-one calls built | A TURN server, the preview before a call |
| [Stories](STORIES_AUDIT.md) | Security findings fixed | New tables, richer viewer and editor, when stories are used |
| [Campus preview](CAMPUS_PREVIEW_FEATURE.md) | Viewer accounts built | Nothing planned |

Finished and retired plans are in [archive](archive). They are history, not instructions.

## Waiting for a database change

Each one changes the production database, so the founder approves it first:

1. `consented_at` and `policy_version` on profiles, to record who accepted which terms.
2. `authorship_tag` on posts and comments and a log of every time an anonymous author is looked up, so that "is this mine?" needs no decryption.
3. `is_dob_private` true by default, and for members who joined before 2026-12-30.
4. A `story_views` table, so that seen stories follow a member to another device.
5. States for colleges outside India, which opens more state pages.
6. Tables for quizzes.

Approved on 2026-12-31: the register and the trash table for seeded data, described in [REBUILD.md](REBUILD.md).

## Waiting for a person

- Answer questions under lectures within a day.
- Ask members who left what stopped them.
- A TURN server account for calls.
- The accounts and forms for the App Store and Google Play.

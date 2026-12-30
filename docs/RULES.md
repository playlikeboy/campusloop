# The rules

Two hundred rules for the product and the code. Each has a number, so a review can point at it. The last column says how the rule is held:

- **lint**: oxlint fails the build.
- **script**: `check:structure`, `check:design` or `check:seo` fails the build.
- **test**: a unit test fails the build.
- **type**: TypeScript fails the build.
- **server**: the API refuses the action while the app runs.
- **review**: a person or an agent checks it in the pull request.

When a rule and the code disagree, fix one of them in the same pull request. A rule nobody holds is deleted.

## 1. Product

| # | Rule | Held by |
|---|---|---|
| 1 | CampusLoop is a social app for college students. Copy starts with people, posts and campus life, never with courses or notes. | review |
| 2 | The tab bar has five places: Home, Discover, Create, Reels, Profile. A sixth is never added. | test |
| 3 | Chat and Activity sit at the top of Home. Nothing else does. | review |
| 4 | A new feature starts inside Discover or Profile. It reaches a first screen only when members use it. | review |
| 5 | One screen has one main action. | review |
| 6 | Every screen has a loading, an empty, an error and a signed-out state. | review |
| 7 | An empty screen says what to do next and has one button for it. | review |
| 8 | An archived feature keeps its URL, has no menu entry, and is listed on `/everything`. | script |
| 9 | A removed feature redirects. A public URL never becomes a 404. | script |
| 10 | Only true counts are shown. A quiet campus shows its real number and what is missing. | review |
| 11 | One word per thing, on every screen: Home, Discover, Clubs, Activity, Loop Points. | review |
| 12 | At most one prompt per visit: install, push, profile or verify. | test |
| 13 | A permission is asked after the action it helps, never on the first screen. | review |
| 14 | Posts, colleges, clubs, events, courses and notes can be read without an account. Writing needs one. | server |
| 15 | After signing in, people return to the page and the action they came from. | test |
| 16 | Every feature has a guide entry, updated in the same change. | test |
| 17 | A feature that depends on other people being active stays closed until the campus is large enough. | server |
| 18 | One number decides when a campus opens, and every screen reads that number. | test |

## 2. Accounts and ticks

| # | Rule | Held by |
|---|---|---|
| 19 | The sign-in page says "Use your college email" in its largest text and explains why: so we can check which college you are from. | review |
| 20 | The sign-in page lets anyone check whether their college is on the list and ask for it to be added. | review |
| 21 | Google and personal email addresses may join. They get no tick. | server |
| 22 | The green tick means one thing: this person proved they are a student, with a confirmed college email, the GitHub Student Pack, or a check by an admin. | test |
| 23 | A college-looking address that was never confirmed gives no tick. | test |
| 24 | The blue tick means one thing: an active paid plan. It says nothing about being a student. | test |
| 25 | The amber tick belongs to CampusLoop's own accounts. | test |
| 26 | With several ticks, the order is amber, green, blue. | test |
| 27 | Ticks are decided on the server and drawn by one component. | script |
| 28 | The blue tick ends when the plan ends. The green tick stays while the proof stays. | test |
| 29 | Without a green tick, a person can read, post, comment, vote, chat, join clubs and register for events, inside hourly limits. | server |
| 30 | Anonymous posts, new clubs, new events, Campus Match and Secret Crush need a green tick. | server |
| 31 | New members give their birth date. The minimum age is 16. | server |
| 32 | An unknown age counts as under 18 wherever age matters. | test |
| 33 | A member who said they are under 18 cannot make themselves older. Support can correct it. | test |
| 34 | One person has one account. An account made to get around a ban is banned. | review |
| 35 | Usernames have 3 to 24 letters, numbers or underscores. Names of colleges, staff and CampusLoop are reserved. | server |
| 36 | New members accept the terms. The version and the time are stored. | server |
| 37 | An account can be deleted in the app and on the web, without writing to support. | review |
| 38 | Deleting an account removes the posts, messages, media and anonymous posts that belong to it. | test |
| 39 | A ban has a reason. The banned person sees it and can answer. | server |
| 40 | Only an admin bans, and every ban can be undone. | server |
| 41 | The public demo account is for looking around. It never counts as a member. | server |

## 3. Posting

| # | Rule | Held by |
|---|---|---|
| 42 | There is one composer. Text, photo, video, poll, question, meme and confession are choices inside it. | review |
| 43 | A normal post goes live at once. It is never held only because its author is new. | test |
| 44 | A post waits for review only when a named rule caught it. The author sees that it waits and why. | test |
| 45 | Website, phone app and MCP use the same decision for a new post. No door is easier than another. | test |
| 46 | Editing a post runs the same checks as writing it. | test |
| 47 | Adverts with outside links are refused or held. Links to useful pages are fine. | test |
| 48 | An anonymous post never carries an outside link. | test |
| 49 | An anonymous author is never named to other members, in the page, the API, a notification or an email. | test |
| 50 | Writing a member's name in a confession is held for review. | server |
| 51 | Five different people reporting a post hides it until a moderator looks. | server |
| 52 | Reports about threats, sexual content or minors hide the post at once. | server |
| 53 | A report has an answer: kept, hidden or removed, and the reporter is told. | server |
| 54 | A hidden post can be restored. A moderator never deletes for good. | server |
| 55 | A blocked person's posts, comments, stories and messages never appear to the blocker. | test |
| 56 | If a block list cannot be read, the content stays hidden, not shown. | test |
| 57 | Every image has a description or the author's caption as one. | review |
| 58 | A member may delete their own post. The replies of others stay as replies to a deleted post. | server |
| 59 | Reposted content keeps its source. | review |
| 60 | AI-written posts and accounts are labelled as AI. | server |

## 4. Safety and people under 18

| # | Rule | Held by |
|---|---|---|
| 61 | Campus Match and Secret Crush are for adults with a green tick. The server checks both. | server |
| 62 | Adults cannot start a chat or a call with a member under 18 unless both follow each other. | test |
| 63 | People are never rated or compared by their looks. | review |
| 64 | Nobody can pay, invite or collect points to learn who likes them. | review |
| 65 | Random chat between strangers is not built. | review |
| 66 | Anonymous messages to a person are never promoted. | review |
| 67 | Every profile, post, comment, message, story and club has Report and Block within two taps. | review |
| 68 | A blocked person is not told. | server |
| 69 | A post that mentions self-harm shows help lines. It is not simply removed. | server |
| 70 | A member's exact position is never stored or shown. | test |
| 71 | A birthday shows day and month only, and only when the member allows it. | server |
| 72 | A new member's real name is never put into a post that search engines read. | server |
| 73 | Sexual content about minors is removed, preserved for the law, and reported. The page `/safety/child-safety` says how. | review |

## 5. Habit, without tricks

| # | Rule | Held by |
|---|---|---|
| 74 | A push says something real that happened: a reply, a message, a follow, a post at your college. | review |
| 75 | If nothing happened, no push is sent. | server |
| 76 | No push between 22:00 and 08:00 local time, except a message or a call. | server |
| 77 | At most two pushes a day that are not messages or calls. | server |
| 78 | A streak counts any real action and forgives missed days by itself. | test |
| 79 | No message threatens the loss of a streak. | review |
| 80 | A badge number counts unread things only. | test |
| 81 | The first thing on Activity is replies from people. | review |
| 82 | The feed ends. After the last new post it says so. | review |
| 83 | A card from another college, state or country says where it is from. | review |
| 84 | Video starts muted. The next one starts only when the person moves to it. | review |
| 85 | There are no invented likes, views, online people, members or countdowns. | review |
| 86 | Leaving is as easy as joining: notifications, email and plan each end in one place. | review |

## 6. Privacy

| # | Rule | Held by |
|---|---|---|
| 87 | An email address, a phone number and a birth date never leave the server for another member's screen. | test |
| 88 | Queries name their columns. A full profile row is never sent to a browser. | script |
| 89 | Private pages are never cached for others. | test |
| 90 | Signing out clears every cache on the phone. | test |
| 91 | Analytics gets no names, emails or message text. | review |
| 92 | Chat text goes to an AI provider only after the member agreed, and never for members under 18. | server |
| 93 | The privacy page names every company that receives data. | review |
| 94 | This repository is public. No member data, private numbers or contact lists go into it. | script |

## 7. Seeded data

| # | Rule | Held by |
|---|---|---|
| 95 | Every row that a script or an admin seeds is written through `server/seeds` and registered with a batch name. | script |
| 96 | A seed without a batch name fails. | test |
| 97 | Admin, Seeded data lists each batch, shows a sample, and deletes it. | review |
| 98 | Deleting a batch first copies the rows to the trash table. A batch can be restored for 30 days. | test |
| 99 | Deleting a batch never touches a real member's account or content. When a real row depends on a seeded one, the seeded row stays and is shown to the admin. | test |
| 100 | Seeded people have no real person's name or photo and carry a label. | review |
| 101 | Seeded posts carry the label "Starter post" and stay out of search engines. | server |
| 102 | Seeds never add likes, votes, views, followers or downloads. | script |
| 103 | Counts shown to members leave seeded rows out. | test |
| 104 | Seed scripts never run in CI. | review |

## 8. Admin

| # | Rule | Held by |
|---|---|---|
| 105 | Admin works on a phone: Today, Queue, People, Send, More. | review |
| 106 | Every admin action goes through `adminAction()`: session, role, schema, limit, audit row. | script |
| 107 | An audit row holds who, what, when, why, and the state before. | test |
| 108 | An action on more than one row shows the count and asks once. | review |
| 109 | Everything an admin does can be undone, or says clearly that it cannot. | review |
| 110 | Admin rights come from the role in the database. No email address in the code gives them. | script |
| 111 | A shared key never opens the admin panel. | test |
| 112 | Admin screens never show the author of an anonymous post, except behind a logged "reveal" for a legal reason. | server |

## 9. Design

| # | Rule | Held by |
|---|---|---|
| 113 | Every screen is designed at 390 px first, then at 1440. | review |
| 114 | The app is black. The warm glow sits at the top of a screen and nowhere else. | script |
| 115 | Colours, radii, shadows and spacing come from the tokens. No hex value stands outside `ui/styles`. | script |
| 116 | Urbanist is the only typeface. Devanagari has its own fallback. | script |
| 117 | The main button is a white pill with black text. A screen has at most one. | review |
| 118 | Amber marks what is active or needs attention. It never fills large areas. | review |
| 119 | Buttons, inputs, sheets, dialogs, menus and tabs come from `ui`. A feature never draws its own. | script |
| 120 | A choice on a phone opens in a sheet, not in a centred dialog. | review |
| 121 | Every touch target is at least 44 px. | script |
| 122 | Text is at least 12 px, inputs at least 16 px. | script |
| 123 | Text has a contrast of at least 4.5 to 1. On photos it sits on a gradient. | review |
| 124 | An icon without text has a name for screen readers. | lint |
| 125 | The focus ring is visible on every control. | script |
| 126 | No emoji in the interface. Icons come from one set, with one stroke width. | script |
| 127 | Only the tab bar and the page header blur what is behind them. | script |
| 128 | Motion explains a change, lasts at most 300 ms and moves only transform and opacity. | script |
| 129 | With reduced motion, things appear without moving. | script |
| 130 | Nothing moves after it appeared. Images, embeds and late content have reserved space. | review |
| 131 | Words are plain, short and in sentence case. A button says what it does. | review |
| 132 | An error says what happened and what to do. It never says "something went wrong" alone. | review |

## 10. Code structure

| # | Rule | Held by |
|---|---|---|
| 133 | Folders import only what the table in STRUCTURE.md allows. | lint |
| 134 | `app` holds routes. Components, queries and rules live elsewhere. | script |
| 135 | A page never imports the database. | script |
| 136 | Two features import each other only when the pair is on the baseline list. The list gets shorter. | script |
| 137 | There are no import cycles. | lint |
| 138 | A file has at most 400 lines, a function at most 150. | script |
| 139 | File names are kebab-case. | script |
| 140 | No file re-exports a folder. | script |
| 141 | No unused file, export or package. | script |
| 142 | The same helper exists once. | script |
| 143 | Commented-out code is deleted. | review |
| 144 | A comment says why, never what. | review |
| 145 | A constant that two areas read lives in `config`. | review |
| 146 | Environment variables are read in one file for the server and one for the browser. | script |
| 147 | A new package needs a reason in the pull request: size, last release, what it replaces. | review |
| 148 | Documents describe what is true today. Old plans go to `docs/archive`. | script |

## 11. TypeScript and React

| # | Rule | Held by |
|---|---|---|
| 149 | No `any`. Unknown data is `unknown` until a schema has read it. | lint |
| 150 | Exported functions state their return type. | review |
| 151 | No `@ts-ignore`. `@ts-expect-error` carries a reason. | lint |
| 152 | A component is a server component unless it needs state, an event or a browser API. | script |
| 153 | `page.tsx` and `layout.tsx` are never client components. | script |
| 154 | An effect connects to something outside React. It never computes state from state. | review |
| 155 | Every timer, listener and request is cleaned up. | review |
| 156 | List keys are ids, never indexes, when the list can change. | lint |
| 157 | Client data comes through SWR and the shared fetcher. A component never calls `fetch`. | script |
| 158 | An optimistic change is rolled back on failure and says so. | review |
| 159 | HTML from a member is cleaned in one place before it is shown. | script |
| 160 | Dates are formatted only through `lib/dates`. | script |
| 161 | No `alert`, `confirm` or `prompt`. | script |
| 162 | No `console.log`. The server logs with `console.error`, `console.warn` or `console.info` and a tag. | lint |

## 12. Server and database

| # | Rule | Held by |
|---|---|---|
| 163 | A write runs in this order: who is it, may they, is the input valid, is it within limits, then the work. | script |
| 164 | Every write route calls a known guard or is on the public list. | script |
| 165 | Input is read with a schema. Unknown fields are dropped. | review |
| 166 | Every rate limit is in `rate-limits.ts`. | script |
| 167 | A page makes at most three trips to the database one after another. Independent reads run together. | review |
| 168 | A list has a limit and a cursor. | review |
| 169 | Counting happens in SQL. Rows are never loaded to be counted. | review |
| 170 | A schema change adds. Removing or renaming a column is its own step, after the code stopped using it. | review |
| 171 | An index is added without locking the table, after `EXPLAIN` showed the need. | review |
| 172 | Work the answer does not need runs after the answer. | review |
| 173 | A cache holds ids or public content. Blocks, bans and age are checked after reading it. | test |
| 174 | When Redis, search or AI is down, the page still works. | test |
| 175 | A secret is never logged, sent to a browser or written into the repository. | script |
| 176 | A member's own words reach a prompt as data, never as instructions. | review |

## 13. Speed

| # | Rule | Held by |
|---|---|---|
| 177 | A public page is static or cached. Its HTML never depends on who asks. | script |
| 178 | Changing a tab shows the next screen at once, from the phone's own cache. | review |
| 179 | First-load JavaScript: 150 KB for the landing page, 300 KB for an app page, compressed. | script |
| 180 | The largest element shows within 2.5 s on a mid-range phone. A tap answers within 200 ms. Layout shift stays under 0.1. | review |
| 181 | The editor, charts, video player and calls load only when opened. | script |
| 182 | Images are asked for at the size they are shown, with width and height. | script |
| 183 | Nothing polls faster than every 30 s, except an open chat or a call. | review |

## 14. Search engines

| # | Rule | Held by |
|---|---|---|
| 184 | Every page has a title, a description, a canonical address and one main heading. | script |
| 185 | The content of a public page is in its HTML, not only in JavaScript. | script |
| 186 | A page with little content is kept out of the index, not deleted. | test |
| 187 | A missing thing answers 404. A moved thing answers 308, in one step. | script |
| 188 | Every indexable page is linked from another page. | review |
| 189 | Facts about a college come from its own website, a public register or a person. | review |
| 190 | Before a release, title, canonical, robots and heading of the public pages are compared with the last release. | script |

## 15. Phone apps and stores

| # | Rule | Held by |
|---|---|---|
| 191 | The store apps leave out Campus Match, Secret Crush and anonymous questions. | review |
| 192 | The store apps do not show prices or payment pages until store billing exists. | review |
| 193 | The phone app shares its colours, sizes and icon names with the web through one file. | script |
| 194 | An API used by the phone app keeps its shape. A change adds a field or a new route. | test |
| 195 | Store builds are signed in CI with a key that is not in the repository. | review |

## 16. Working on this repository

| # | Rule | Held by |
|---|---|---|
| 196 | Work goes through a branch and a pull request. A merge to `main` deploys. | review |
| 197 | Lint, types, tests, design and structure checks pass before the merge. | script |
| 198 | A pull request does one thing. A move and a change of behaviour are two requests. | review |
| 199 | After a deploy, someone opens the live site and looks. | review |
| 200 | A check that fails is fixed or removed with a reason. It is never skipped. | review |

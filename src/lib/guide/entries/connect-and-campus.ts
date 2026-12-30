import type { GuideEntry } from "@/lib/guide/types";

const U = "2026-10-16";

export const CONNECT_AND_CAMPUS: GuideEntry[] = [
  {
    slug: "play",
    title: "Play: campus games and badges",
    summary:
      "Weekly games with students at your college: DP Battle, Meme War, a daily quiz, This or That and Branch Wars, with shareable badges.",
    category: "Campus life",
    audiences: ["Students", "Investors"],
    routes: [
      { path: "/play", label: "Play" },
      { path: "/play/dp-battle", label: "DP Battle" },
      { path: "/play/meme-war", label: "Meme War" },
      { path: "/play/trivia", label: "Campus Trivia" },
      { path: "/play/this-or-that", label: "This or That" },
      { path: "/play/branch-wars", label: "Branch Wars" },
      { path: "/play/achievements", label: "Badges" },
    ],
    purpose:
      "Students already run DP battles, meme wars and branch rivalries in WhatsApp groups and on Instagram. Play gives them a safe, campus-only home with fair scoring.",
    whyUse: [
      "A 2-minute daily quiz on tech, GK, campus life and placements.",
      "Enter your DP or a meme and let your college vote.",
      "Every point you score counts for your branch in Branch Wars.",
      "Badges pay Loop Points and can be shared to your story as an image.",
    ],
    howToUse: [
      "Open More and tap Play.",
      "Take the daily quiz: 5 questions, 20 seconds each. Faster right answers score more.",
      "In DP Battle, tick the box and enter your current profile photo, then tap the better DP in each pair.",
      "In Meme War, post one meme a week on the theme. Upvote the ones you like.",
      "Answer This or That polls to see how your college voted.",
      "Open Badges to see what you have won and tap Share to post the image.",
    ],
    useCases: [
      { who: "First-year student", scenario: "Plays the daily quiz between lectures and keeps a 10-day streak." },
      { who: "CSE batch", scenario: "Pushes the branch to the top of Branch Wars before Sunday night." },
      { who: "Meme page admin", scenario: "Wins Meme War and shares the badge to their story." },
    ],
    tips: [
      "Weeks run Monday to Sunday in India time. DP Battle and Meme War start fresh every Monday.",
      "A DP is ranked after 5 battles, so early entries settle quickly.",
    ],
    privacy: [
      "DP Battle only ever shows students who entered that week. You can withdraw at any time and it stops showing at once.",
      "Nobody can see who voted for what in any game. Only totals are shown.",
      "Everything is limited to students at your college. Blocked students never see each other's entries.",
      "Any entry or meme can be reported. Three reports hide it.",
    ],
    investorAngle:
      "Daily quiz streaks and weekly campus rounds give students a reason to open the app every day, and shared badge images bring new students in from Instagram.",
    faq: [
      { q: "Is DP Battle about looks?", a: "No. The question is Better DP?, about the photo. Only people who opt in are shown, and voting is anonymous." },
      { q: "Can I play the quiz twice?", a: "No. One quiz a day keeps the campus leaderboard fair. A new one opens at midnight." },
      { q: "How do I get Loop Points from Play?", a: "Each badge pays Loop Points once, such as 75 LP for winning Meme War." },
      { q: "Why is my branch not on the table?", a: "Add your branch on your profile. Points only count once it is set." },
    ],
    related: ["loop-points-and-streaks", "share-to-stories", "privacy-and-anonymity"],
    keywords: ["dp battle", "meme war", "campus quiz", "this or that", "branch wars", "college games", "badges"],
    updated: "2026-12-29",
  },
  {
    slug: "chat-and-calls",
    title: "Chat and calls",
    summary: "Private messages, plus voice and video calls, with verified students.",
    category: "Connect",
    audiences: ["Students"],
    routes: [
      { path: "/chat", label: "Chats" },
      { path: "/chat/[id]", label: "Conversation" },
    ],
    purpose: "Talk to classmates without handing out your phone number.",
    whyUse: [
      "Message anyone on your campus without sharing WhatsApp.",
      "Voice and video calls connect directly between browsers.",
      "Block anyone in one tap.",
    ],
    howToUse: [
      "Tap Chat in the mobile bar, or Message on a profile.",
      "Type, send photos, or record a voice note.",
      "Tap the call icons for a voice or video call. The other person must accept, and it rings on any page inside Chat.",
      "During a call, tap the shield to block the person or report them.",
      "Use the conversation menu to mute, block or report.",
    ],
    useCases: [
      { who: "Student", scenario: "Messages a senior about a project without exchanging numbers." },
      { who: "Match", scenario: "Two Campus Match matches move from chat to a video call before meeting." },
    ],
    privacy: [
      "Call audio and video go peer to peer between the two browsers. They are not routed through or recorded by CampusLoop servers.",
      "Blocked users cannot message or call you.",
      "Members under 18 only start chats and calls with people who follow them back, and nobody else can start one with them.",
    ],
    investorAngle:
      "Messaging converts discovery (feed, match, marketplace) into relationships, which is what keeps students on a network for years.",
    faq: [{ q: "Are calls recorded?", a: "No. Media goes directly between the two devices." }],
    related: ["campus-match", "verification-and-safety"],
    keywords: ["student chat", "video call", "messages"],
    updated: "2026-12-30",
  },
  {
    slug: "campus-match",
    title: "Campus Match (dating)",
    summary: "Swipe to connect with verified students, ranked for mutual interest.",
    category: "Connect",
    audiences: ["Students", "Investors"],
    routes: [
      { path: "/matching", label: "Swipe deck" },
      { path: "/matching/likes", label: "Who liked you" },
      { path: "/matching/matches", label: "Matches" },
      { path: "/matching/settings", label: "Match settings" },
    ],
    purpose: "A safer way to meet people on and around campus, where everyone is a verified student.",
    whyUse: [
      "Only verified students aged 18 and over, so no catfish from outside college.",
      "Your deck favours people likely to like you back, so fewer swipes go nowhere.",
      "Filter by campus or all of India and by who you want to see.",
    ],
    howToUse: [
      "Open /matching. Add your birth date if you have not yet: Campus Match is for people aged 18 and over.",
      "Set your gender once; it is required for matching.",
      "Swipe right (or tap heart) to like, left to pass. Undo the last swipe if you change your mind.",
      "A mutual like is a match. Chat opens automatically.",
      "Check Likes to see who already liked you.",
      "Optionally turn on location to rank nearby students higher.",
      "Pause matching any time in settings.",
    ],
    useCases: [
      { who: "Student", scenario: "Finds someone from the same branch who also loves indie music." },
      { who: "Student", scenario: "Pauses matching during exams and resumes after." },
    ],
    tips: ["Two or more photos and a short bio make your profile rank better."],
    privacy: [
      "You are only shown to people whose own preferences include you.",
      "Others see only a rough distance like 'Within 5 km', never your location.",
      "Blocked users never appear in each other's decks.",
      "Your birth date is used only to check your age here. Other people do not see it.",
    ],
    investorAngle:
      "Dating is a top driver of daily active use among 18 to 24 year olds. Verification removes the biggest trust problem of open dating apps, and reciprocal ranking increases match rates.",
    faq: [
      {
        q: "How is my deck ordered?",
        a: "By two-sided compatibility (shared interests, campus, branch, year), how likely they are to like you back, recent activity, distance, and fair exposure for less-seen profiles.",
      },
      { q: "Can people outside my college see me?", a: "Only if you or they choose All India scope." },
    ],
    related: ["secret-crush", "chat-and-calls", "nearby-location", "personalized-ranking"],
    keywords: ["college dating app", "campus match", "student dating India"],
    essaySlug: "campus-match",
    updated: "2026-12-30",
  },
  {
    slug: "secret-crush",
    title: "Secret Crush",
    summary: "Privately pick up to five crushes. You are only told if it is mutual.",
    category: "Connect",
    audiences: ["Students"],
    routes: [{ path: "/crush", label: "Crush vault" }],
    purpose: "Remove the risk of rejection: nobody sees your name unless they picked you too.",
    whyUse: ["Zero awkwardness if it isn't mutual.", "Works for people you already know on campus."],
    howToUse: [
      "Open /crush. It is for people aged 18 and over, so add your birth date if you have not yet.",
      "Search and add up to five students to your vault.",
      "If any of them also add you, you both get notified and can chat.",
      "Remove someone at any time.",
    ],
    useCases: [
      { who: "Student", scenario: "Adds a lab partner. The name stays hidden unless the partner does the same." },
    ],
    privacy: [
      "The person you pick hears that someone from their college added them, but not who.",
      "Your name is shown only when you have both picked each other.",
    ],
    investorAngle:
      "A low-risk, high-curiosity mechanic that brings users back to check, with built-in virality when matches happen.",
    faq: [{ q: "Will they know I added them?", a: "They hear that someone from their college did, without a name. They see that it was you only if they added you too." }],
    related: ["campus-match", "chat-and-calls"],
    keywords: ["secret crush", "mutual crush"],
    essaySlug: "secret-crush",
    updated: "2026-12-30",
  },
  {
    slug: "nearby-location",
    title: "Nearby and location",
    summary: "Optional location that ranks nearby students and campuses higher.",
    category: "Connect",
    audiences: ["Students", "Investors"],
    routes: [
      { path: "/feeds", label: "Feed (opt-in card)" },
      { path: "/matching", label: "Campus Match" },
    ],
    purpose:
      "Make discovery more relevant by favouring people and campuses close to you, without exposing where you are.",
    whyUse: ["Matches and suggested people near you.", "Posts from nearby colleges in For You."],
    howToUse: [
      "Tap Use my location on the card in the feed or dating page, and allow it in your browser.",
      "It refreshes quietly at most every 6 hours while allowed.",
      "To stop, revoke the permission in your browser. Your saved location can be deleted.",
    ],
    useCases: [
      { who: "Student", scenario: "Sees students from the neighbouring college in their match deck." },
    ],
    privacy: [
      "Precise location is opt-in and rounded to about 1 km before it is stored.",
      "Without opt-in, only a city-level estimate from your network is used.",
      "Other students only ever see a rough distance (for example 'Within 5 km'), never coordinates.",
    ],
    investorAngle:
      "Location enables hyperlocal discovery and, later, local commerce and events, while privacy-first design keeps trust intact.",
    faq: [
      {
        q: "Can someone find my room?",
        a: "No. Locations are rounded to about 1 km and never shown, only coarse distance labels.",
      },
    ],
    related: ["campus-match", "personalized-ranking", "privacy-and-anonymity"],
    keywords: ["nearby students", "location privacy"],
    updated: U,
  },
  {
    slug: "birthdays",
    title: "Birthdays",
    summary: "See whose birthday it is on campus and send wishes.",
    category: "Connect",
    audiences: ["Students"],
    routes: [{ path: "/birthdays", label: "Birthdays" }],
    purpose: "Small social rituals strengthen campus friendships.",
    whyUse: ["Never miss a friend's birthday.", "A friendly reason to message someone."],
    howToUse: ["Open /birthdays.", "Tap a student to wish them."],
    useCases: [
      { who: "Student", scenario: "Wishes a classmate they barely know, which starts a friendship." },
    ],
    privacy: [
      "Birthdays of new members are private until they choose to show them.",
      "Others see the day and month only, never the year.",
    ],
    investorAngle: "Birthdays drive recurring, positive interactions at zero content cost.",
    faq: [{ q: "How do I hide my birthday?", a: "Mark date of birth private in profile settings." }],
    related: ["profiles-and-follows"],
    keywords: ["birthdays"],
    updated: "2026-12-30",
  },
  {
    slug: "communities",
    title: "Communities (Sub-Hubs)",
    summary: "Student-created interest groups with their own feed and members.",
    category: "Campus life",
    audiences: ["Students", "Clubs"],
    routes: [
      { path: "/communities", label: "Communities" },
      { path: "/communities/new", label: "Create community" },
      { path: "/communities/[id]", label: "Community page" },
    ],
    purpose:
      "Give clubs and interest groups a permanent home that does not die when a group chat goes quiet.",
    whyUse: [
      "Find your people: coding, music, photography, startups and more.",
      "Clubs get a public page and member list.",
    ],
    howToUse: [
      "Browse /communities and tap Join.",
      "Create one at /communities/new with a name, description, image and rules.",
      "Post inside the community; members see it in their feed.",
      "Admins manage members and settings.",
    ],
    useCases: [
      { who: "Coding club", scenario: "Runs weekly contest threads and recruitment in its community." },
      { who: "Student", scenario: "Starts a community for people preparing for GATE." },
    ],
    privacy: [
      "Anyone can see who is in a public community. In a private community only members can.",
      "Join requests and bans are shown to the community's own admins only.",
      "A banned member cannot post in the community or join it again.",
    ],
    investorAngle:
      "Communities create sub-networks that retain users through shared identity, and are the natural channel for club and brand partnerships.",
    faq: [
      { q: "Can communities span colleges?", a: "Yes, communities can be open to students from any campus." },
    ],
    related: ["events-and-tickets", "campus-feed"],
    keywords: ["college clubs", "student communities"],
    essaySlug: "communities",
    updated: "2026-12-31",
  },
  {
    slug: "events-and-tickets",
    title: "Events and tickets",
    summary:
      "Discover campus events, RSVP or get tickets, and run your own events with check-in and analytics.",
    category: "Campus life",
    audiences: ["Students", "Clubs"],
    routes: [
      { path: "/events", label: "Events" },
      { path: "/events/new", label: "Create event" },
      { path: "/events/my-tickets", label: "My tickets" },
      { path: "/events/dashboard", label: "Organiser dashboard" },
    ],
    purpose: "Replace scattered posters and forms with one place to find, join and run campus events.",
    whyUse: [
      "See fests, workshops and meetups by category.",
      "Keep tickets on your phone.",
      "Organisers get attendee lists, broadcasts, QR check-in and analytics.",
    ],
    howToUse: [
      "Browse /events or filter by category.",
      "Open an event and RSVP or get a ticket; it appears in My tickets.",
      "To organise, create one at /events/new with date, venue, capacity and details.",
      "From Manage, view attendees, send a broadcast, check people in at the door and see analytics.",
    ],
    useCases: [
      { who: "Fest team", scenario: "Sells passes and scans them at the gate." },
      { who: "Student", scenario: "Finds a weekend hackathon at a nearby college." },
    ],
    privacy: [
      "A private event is for students of the host college. People from other colleges cannot see it or register.",
      "If an organiser removes you from an event, you cannot register for it again.",
    ],
    investorAngle:
      "Events are a direct path to revenue (ticketing, sponsorship) and a strong reason for clubs to bring their members onto the platform.",
    faq: [
      {
        q: "Who can register for my event?",
        a: "You choose when you create it: students of every college, or only students of your college.",
      },
      {
        q: "Can I message all attendees?",
        a: "Yes, organisers can broadcast to attendees from the manage page.",
      },
    ],
    related: ["communities", "colleges-directory"],
    keywords: ["college events", "fest tickets", "event check-in"],
    updated: "2026-12-31",
  },
  {
    slug: "colleges-directory",
    title: "College directory",
    summary: "Search our college directory, open a college page, and ask us to add a missing one.",
    category: "Campus life",
    audiences: ["Students", "Aspirants", "Investors"],
    routes: [
      { path: "/colleges", label: "Colleges" },
      { path: "/colleges/[slug]", label: "College page" },
      { path: "/college-request", label: "Request a college" },
    ],
    purpose:
      "Every college gets a home page with its feed, students, events and information, and the directory maps the whole network.",
    whyUse: ["Look up any college and see its activity.", "Get your college added if it is missing."],
    howToUse: [
      "Search /colleges by name, city or state, or open one country's list, such as /colleges?country=NG.",
      "On a country's page, tap a state to see only the colleges there.",
      "Open a college page to see its posts, people and details.",
      "Your own campus is at /campus.",
      "If your college is missing, fill in /college-request.",
    ],
    useCases: [
      { who: "Aspirant", scenario: "Compares the activity on three college pages before counselling." },
    ],
    investorAngle:
      "A complete college map is the expansion plan: each college page is a new closed network that can be activated campus by campus.",
    faq: [
      {
        q: "How long does a college request take?",
        a: "Requests are reviewed by the team; you will be notified when the college page opens.",
      },
    ],
    related: ["getting-started", "aspirant-viewer-mode"],
    keywords: ["colleges by country", "Indian colleges list", "college hub"],
    updated: "2026-12-30",
  },
  {
    slug: "articles",
    title: "Articles and smart blocks",
    summary:
      "Long-form student writing with interactive smart blocks: charts, comparisons, timelines, checklists, calculators, quizzes and more.",
    category: "Campus life",
    audiences: ["Students", "Aspirants", "Clubs", "Developers", "Investors"],
    routes: [
      { path: "/articles", label: "Articles" },
      { path: "/articles/new", label: "Write an article" },
      { path: "/articles/dashboard", label: "My articles" },
    ],
    purpose:
      "Some knowledge needs more than a post: placement experiences, semester plans, cost breakdowns. Smart blocks bring the interactive answers popularised by ChatGPT's Intelligent UI to student writing, so readers can sort, chart, compare, calculate and check their understanding inside the article.",
    whyUse: [
      "Paste an answer from ChatGPT and keep its structure: tables become sortable, chartable tables and Note or Tip quotes become callouts.",
      "Add a chart, comparison, timeline, checklist, key stats, calculator, quiz or FAQ from the slash menu.",
      "Every chart and stat can show its source, so readers know where numbers come from.",
      "Embed almost anything: YouTube (with a start time), X posts, Reddit threads, CodePen, CodeSandbox, GitHub Gists, Figma, Google Docs and Maps, Spotify and 25+ more.",
      "Readers get a table of contents and can listen to the article read aloud.",
      "AI agents can publish the same rich articles through the Articles MCP.",
      "Open to all students and community aspirants: anyone can write and upvote, while verified college students receive algorithmic priority in campus feeds.",
    ],
    howToUse: [
      "Open /articles/new and write in the editor.",
      "Type / and pick a smart block (Chart, Smart table, Comparison, Timeline, Steps, Callout, Key numbers, Calculator, Quiz, FAQ). It inserts a working example; edit the text inside it.",
      "To bring in a ChatGPT answer, copy it (select and copy, or use ChatGPT's Copy button) and paste into the editor. Headings, lists, code and tables are kept, and smart blocks are created automatically.",
      "To embed, paste a supported link on its own line, or use the Embed block for captions, a video start time or a gallery of several links.",
      "Use the preview to see blocks rendered. A block with a mistake shows the raw text and the reason, so nothing breaks.",
      "Add a cover, category and tags, then publish. Readers can switch charts between bar, line, area and pie, view the data table, tick off steps, and copy any block as Markdown.",
    ],
    useCases: [
      {
        who: "Senior",
        scenario:
          "Writes a placement guide with a salary chart by branch, a timeline of the season and an FAQ.",
      },
      {
        who: "Student",
        scenario:
          "Pastes a ChatGPT comparison of laptops and publishes it as a sortable table with a verdict.",
      },
      { who: "Club", scenario: "Publishes a fest budget with a calculator for ticket pricing." },
      {
        who: "Developer",
        scenario: "Has an AI agent publish weekly campus updates with charts through the MCP.",
      },
      {
        who: "Aspirant",
        scenario: "Writes and upvotes tech articles using a standard email before joining university.",
      },
    ],
    tips: [
      "Add a source: line to every chart and stats block that presents facts.",
      "Pick the simplest block that works. A short paragraph often beats a chart with two numbers.",
    ],
    privacy: ["Published articles are public and have shareable links."],
    investorAngle:
      "Interactive, structured articles are more useful, more shareable and better for search than plain text, and the same format is open to AI agents through MCP, making CampusLoop a destination for AI-assisted student publishing.",
    faq: [
      {
        q: "Can I paste from ChatGPT?",
        a: "Yes. Both copying a selection and ChatGPT's Copy button work. Tables and Note/Tip quotes become smart blocks automatically.",
      },
      {
        q: "What can I embed?",
        a: "YouTube, Vimeo, Loom, Twitch, TikTok, TED, X, Reddit, Instagram, LinkedIn, CodePen, CodeSandbox, StackBlitz, JSFiddle, Replit, GitHub Gist, Observable, Figma, Google Docs/Slides/Sheets/Forms/Drive/Maps, Desmos, GeoGebra, Miro, Canva, Calendly, Typeform, Spotify, SoundCloud, Apple Music, and direct video, audio, image and PDF links. Other links show a preview card.",
      },
      {
        q: "Can non-college or Gmail users publish and upvote articles?",
        a: "Yes. Standard email accounts (Campus Preview) can read, upvote, comment on, and publish articles freely. In feed discovery algorithms, articles by verified students rank a little higher.",
      },
      {
        q: "Will interactive blocks work everywhere?",
        a: "They render on CampusLoop. Elsewhere (RSS, AI tools, copy-paste) they appear as readable text, because each block is plain Markdown underneath.",
      },
      {
        q: "Can AI agents create these?",
        a: "Yes. The Articles MCP create_article tool accepts smart blocks; get_smart_blocks_spec returns the formats and validate_article_content checks them before publishing.",
      },
    ],
    related: ["academic-vault", "search-and-explore", "developer-mcp"],
    keywords: [
      "student articles",
      "interactive articles",
      "ChatGPT intelligent UI",
      "charts in articles",
      "smart blocks",
    ],
    updated: "2026-10-17",
  },
];

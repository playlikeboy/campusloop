import type { GuideEntry } from "@/lib/guide/types";

const U = "2026-10-23";

export const START_AND_SOCIAL: GuideEntry[] = [
  {
    slug: "getting-started",
    title: "Getting started",
    summary:
      "Join CampusLoop with any email, finish a short onboarding, and land in your campus feed.",
    category: "Start here",
    audiences: ["Students", "Investors"],
    routes: [
      { path: "/sign-up", label: "Sign up" },
      { path: "/onboarding", label: "Onboarding" },
      { path: "/colleges", label: "Find your college" },
    ],
    purpose:
      "CampusLoop is a campus network for colleges worldwide, started in India. Anyone can join, and students verify to get the green tick. The tick is what makes everything else (honest confessions, safe matching, real marketplace sellers) work.",
    whyUse: [
      "Verified students carry a green tick, so you can tell who really studies at your college.",
      "One app replaces dozens of college WhatsApp groups, notice boards and shared drives.",
      "Your campus is the default scope, with all of India one tap away.",
    ],
    howToUse: [
      "Open campusloop.space and tap Join free.",
      "Sign up with any email. Use your college email (for example name@college.ac.in) to get the green tick straight away.",
      "In onboarding, pick your college, course, branch, year and a few interests. These tune your feed, notes and matches. If you signed up from a course, it is one short screen and then your lecture opens.",
      "Set a display name, username and photo. You can change them later in Settings.",
      "You land on /feeds. Use the bottom bar on mobile (Feed, Chat, Courses, Notes) or the sidebar on desktop. More has Play, Campus Match and everything else.",
    ],
    useCases: [
      {
        who: "First-year student",
        scenario:
          "Joins in week one to find seniors, hostel tips and the right club groups without hunting for WhatsApp links.",
      },
      {
        who: "Final-year student",
        scenario: "Uses it for placement prep notes, batch memories before graduation.",
      },
      {
        who: "Student whose college isn't listed",
        scenario: "Requests a hub at /college-request; the team reviews and opens it.",
      },
    ],
    tips: [
      "Branch and department subdomains (e.g. @cse.iitism.ac.in, @kgpian.iitkgp.ac.in, @smail.iitm.ac.in) are automatically recognized for student verification.",
      "If your email domain is rejected, request your college hub so the domain can be added.",
      "Install the app to your home screen for push notifications (see Install the app).",
    ],
    privacy: [
      "Your college email is used only for verification and account recovery. It is never shown to other students.",
    ],
    investorAngle:
      "Student verification is hard to copy: the green tick marks real students, which makes Campus Match, buying and selling, and anonymous posts safe enough to use.",
    faq: [
      {
        q: "Do I need a college email?",
        a: "No. With any other email you pick your college in onboarding and join it as an unverified member. Verify later with your college email or the GitHub Student Developer Pack for the verified badge and full access.",
      },
      {
        q: "Is it free?",
        a: "Yes. CampusLoop is free for students.",
      },
    ],
    related: ["aspirant-viewer-mode", "campus-feed", "colleges-directory", "verification-and-safety", "verify-student-status"],
    keywords: ["sign up", "college email verification", "onboarding", "student network India"],
    essaySlug: "verification-safety",
    updated: "2026-12-29",
  },
  {
    slug: "aspirant-viewer-mode",
    title: "Campus Preview for prospective students",
    summary:
      "Join with any email to see real campus life before choosing a college, without the verified tick.",
    category: "Start here",
    audiences: ["Aspirants", "Investors"],
    routes: [{ path: "/aspirants", label: "Aspirants" }],
    purpose:
      "Prospective students pick colleges on rankings and brochures. Campus Preview lets them read authentic student discussions, hostel reviews and senior advice before they have a college email.",
    whyUse: [
      "See what daily life, hostels and placements are actually like at the colleges you are considering.",
      "Compare several target campuses side by side.",
      "No college email needed.",
    ],
    howToUse: [
      "Go to /aspirants and sign up with any email.",
      "Choose a few target colleges.",
      "Browse their hubs, feeds, confessions and the Academic Vault.",
      "When you get your college email, verify it and the same account gets the verified tick and full access.",
    ],
    useCases: [
      {
        who: "Prospective student",
        scenario: "Reads hostel and branch-change threads at three NITs before counselling.",
      },
      { who: "Parent", scenario: "Checks campus safety discussions and mess reviews." },
    ],
    privacy: [
      "Preview accounts have no verified tick. Spaces reserved for verified students, including Campus Match, open only after a college email is verified.",
      "Preview accounts are excluded from Campus Match and people recommendations.",
    ],
    investorAngle:
      "Campus Preview is a top-of-funnel acquisition channel: prospective students form the habit before enrolling, then convert to verified users on day one of college.",
    faq: [
      {
        q: "Can students see that I viewed their post?",
        a: "No. Viewing a post is not shown to its author.",
      },
    ],
    related: ["getting-started", "colleges-directory", "campus-feed"],
    keywords: ["prospective students", "college reviews", "campus preview"],
    updated: "2026-11-05",
  },
  {
    slug: "campus-feed",
    title: "Campus feed",
    summary: "The main timeline of posts, polls, questions, confessions and memes from verified students.",
    category: "Social",
    audiences: ["Students", "Clubs", "Investors"],
    routes: [
      { path: "/feeds", label: "Feed" },
      { path: "/posts/POLL", label: "Polls only" },
      { path: "/explore", label: "Explore" },
    ],
    purpose:
      "Give each campus one searchable, ranked place for announcements and conversation, replacing noisy group chats where important messages vanish in hours.",
    whyUse: [
      "Switch between your campus and students everywhere.",
      "Choose how it is sorted: For You, Latest, Trending, Viral, Spicy, Memes, Top voted, Most discussed or Random.",
      "Hide anonymous posts with one switch if you only want named voices.",
    ],
    howToUse: [
      "Open /feeds. The scope switch at the top toggles Campus and Global.",
      "Pick a sort. For You is personalised; Latest is strictly newest first.",
      "Upvote, comment, repost or quote, and save posts for later.",
      "Use the sidebar or mobile menu switch All & Anon versus Public only to filter anonymous posts.",
      "Tap a hashtag or college name to dive deeper.",
    ],
    useCases: [
      {
        who: "Student",
        scenario: "Checks Trending on campus each morning for exam date changes and fest news.",
      },
      {
        who: "Club lead",
        scenario: "Posts a recruitment announcement that ranks well because people comment on it.",
      },
      {
        who: "Curious student",
        scenario: "Switches to Global to see what other IITs are saying about placements.",
      },
    ],
    tips: [
      "Posts you scroll past quickly teach For You what to show less of; posts you reply to teach it what to show more of.",
      "Latest never reorders. Use it when you want zero algorithm.",
      "One busy account can't fill the feed: each shows up to 5 posts of a kind per week, and automatic CampusLoop posts at most 2. The rest stay on its profile.",
    ],
    privacy: [
      "A post shared with your college shows only in that college's feeds, and stays out of search, trends and Google. Anyone you send the link to can still open it.",
    ],
    investorAngle:
      "The feed is the daily habit loop that drives retention. Personalised ranking, per-campus network effects and a 50/50 ranking experiment give measurable engagement levers.",
    faq: [
      {
        q: "Why do I see posts from other colleges?",
        a: "You are on Global scope, or a nearby campus post ranked highly. Switch to Campus to see only your college.",
      },
      {
        q: "How does For You decide?",
        a: "See the Personalised ranking guide. In short: recency, engagement, your campus, who you follow and engage with, what you skip, and nearby campuses.",
      },
    ],
    related: ["posting", "confessions", "personalized-ranking", "hashtags-and-trending"],
    keywords: ["campus feed", "college timeline", "for you", "trending posts"],
    essaySlug: "campus-feed",
    updated: "2026-12-28",
  },
  {
    slug: "posting",
    title: "Creating posts",
    summary:
      "Write text posts, polls, questions, confessions and memes, with photos, links and music embeds.",
    category: "Social",
    audiences: ["Students", "Clubs"],
    routes: [
      { path: "/post/new", label: "New post" },
      { path: "/post/[id]/edit", label: "Edit post" },
    ],
    purpose:
      "Let students say anything from an urgent notice to a late-night confession in the right format, so the feed can rank and display it well.",
    whyUse: [
      "Polls and questions get quick answers from your campus.",
      "Paste a Spotify, YouTube, SoundCloud, Apple Music, Instagram or 9GAG link and it becomes a playable embed.",
      "Post under your name, or anonymously with a pseudonym.",
    ],
    howToUse: [
      "Tap Post in the mobile bar or the New post button.",
      "Choose a type: Post, Poll, Question, Confession or Meme.",
      "Write your text. Add #hashtags so others can find it. Add photos or paste links; embeds preview live and can be dismissed.",
      "Choose scope (your campus or all of India) and whether to post anonymously.",
      "For a poll between two colleges, choose Poll, turn on College vs college and pick both.",
      "Publish. You can edit or delete it later from the post menu.",
      "Once a poll has 3 votes, tap Share result to get an image of the result for WhatsApp or Instagram.",
    ],
    useCases: [
      { who: "Student", scenario: "Runs a poll on which mess has the best Sunday biryani." },
      { who: "Student", scenario: "Asks which of two colleges has the better fest and shares the result." },
      { who: "Club", scenario: "Shares an event poster with a registration link." },
      { who: "Student", scenario: "Asks an anonymous question about switching branches." },
    ],
    tips: ["Questions and polls get a ranking boost because they start conversations."],
    privacy: [
      "Anonymous posts never show your name. The link to your account is sealed and only revealed to moderators for serious safety cases, and every reveal is audit-logged.",
    ],
    investorAngle:
      "Rich formats (polls, embeds, anonymity) raise posting rates, and posting is the leading indicator of a healthy campus network.",
    faq: [
      {
        q: "Can I repost or quote?",
        a: "Yes. Use the repost button on any post to repost it or add your own comment as a quote.",
      },
    ],
    related: ["campus-feed", "confessions", "comments-and-reactions", "privacy-and-anonymity"],
    keywords: ["create post", "poll", "college vs college", "anonymous post", "music embed"],
    essaySlug: "polls-and-questions",
    updated: "2026-12-30",
  },
  {
    slug: "confessions",
    title: "Anonymous confessions",
    summary: "A dedicated space for anonymous campus confessions, ranked by discussion.",
    category: "Social",
    audiences: ["Students"],
    routes: [{ path: "/confessions", label: "Confessions" }],
    purpose:
      "Students need a safe outlet for honest thoughts they would never post under their name. Verification keeps it to real students; moderation keeps it humane.",
    whyUse: [
      "Say what you really think without it following you around.",
      "Read the most discussed and most divisive confessions on your campus.",
      "Only verified students can post, so it isn't flooded by outsiders.",
    ],
    howToUse: [
      "Open /confessions, or choose Confession when creating a post.",
      "Write your confession. It is always anonymous.",
      "Browse by Spicy (discussion and disagreement), Latest or Trending.",
      "Report anything harmful; moderators review quickly.",
    ],
    useCases: [
      {
        who: "Student",
        scenario: "Confesses a crush on someone in the library without revealing who they are.",
      },
      { who: "Student", scenario: "Shares anonymous feedback about a professor's grading." },
    ],
    privacy: [
      "Confessions show a pseudonym only. Identity is sealed and only revealed to moderators for serious safety cases, with an audit log.",
    ],
    investorAngle:
      "Anonymous confessions are historically the highest-engagement campus format. CampusLoop offers it with verification and moderation, which pages run on Instagram cannot.",
    faq: [
      {
        q: "Can the admin see who I am?",
        a: "Not by default. A sealed reveal exists only for serious safety reports, and it is logged.",
      },
    ],
    related: ["posting", "privacy-and-anonymity", "verification-and-safety"],
    keywords: ["college confessions", "anonymous confessions India"],
    essaySlug: "anonymous-confessions",
    updated: U,
  },
  {
    slug: "comments-and-reactions",
    title: "Comments, votes, reposts and saves",
    summary: "Interact with posts by voting, replying in threads, reposting, quoting and saving.",
    category: "Social",
    audiences: ["Students"],
    routes: [
      { path: "/post/[id]", label: "Post page" },
      { path: "/saved", label: "Saved posts" },
    ],
    purpose:
      "Conversation is the point of a campus network. These tools turn posts into discussions and help good content rise.",
    whyUse: [
      "Upvotes help useful posts reach more students.",
      "Threaded replies keep discussions readable.",
      "Saves build your personal collection of tips and resources.",
    ],
    howToUse: [
      "Tap the arrows to upvote or downvote.",
      "Tap comment to open the post and reply; reply to a comment to start a thread.",
      "Tap repost to repost or quote with your own text.",
      "Tap save to keep it in /saved.",
    ],
    useCases: [
      {
        who: "Student",
        scenario: "Saves a senior's internship guide and finds it again in /saved before applying.",
      },
      { who: "Student", scenario: "Quotes a fest announcement to invite friends." },
    ],
    investorAngle:
      "Replies are weighted far above likes in ranking, which rewards real conversation over passive scrolling.",
    faq: [
      {
        q: "Do downvotes hide posts?",
        a: "No. They lower ranking in sorted views; Latest still shows everything.",
      },
    ],
    related: ["campus-feed", "posting", "saved-posts"],
    keywords: ["comments", "upvote", "repost", "save post"],
    updated: U,
  },
  {
    slug: "hashtags-and-trending",
    title: "Hashtags and trending topics",
    summary: "Follow topics across campus through hashtags and live trending lists.",
    category: "Social",
    audiences: ["Students", "Clubs"],
    routes: [
      { path: "/hashtag/[tag]", label: "Hashtag page" },
      { path: "/explore", label: "Explore" },
    ],
    purpose:
      "Hashtags give scattered posts a shared address, so a fest, an exam or a hostel issue can be followed in one place.",
    whyUse: [
      "See everything about #TechFest or #placements in one list.",
      "Spot what your campus is talking about right now.",
    ],
    howToUse: [
      "Add #tags in your post text.",
      "Tap any hashtag to open its page.",
      "Check trending hashtags in Explore or the sidebar.",
    ],
    useCases: [
      {
        who: "Fest team",
        scenario: "Asks everyone to use #Pantheon2026 so all fest posts collect on one page.",
      },
    ],
    investorAngle:
      "Trending topics surface what each campus cares about, a signal for content, events and future partnerships.",
    faq: [
      { q: "Are hashtags case sensitive?", a: "No. #TechFest and #techfest go to the same place." },
      {
        q: "When does a hashtag trend?",
        a: "When at least two different people have used it recently. One account repeating a tag does not make it trend.",
      },
    ],
    related: ["campus-feed", "search-and-explore"],
    keywords: ["hashtags", "trending", "college topics"],
    updated: "2026-12-28",
  },
  {
    slug: "stories",
    title: "Stories",
    summary: "24-hour photo and text stories from people you follow, shown in a tray at the top of the feed.",
    category: "Social",
    audiences: ["Students"],
    routes: [
      { path: "/stories/new", label: "New story" },
      { path: "/story/[id]", label: "Story viewer" },
    ],
    purpose: "Share in-the-moment campus life that does not need to stay on your profile forever.",
    whyUse: [
      "Quick, casual sharing that disappears after a day.",
      "See your closest friends' updates first.",
    ],
    howToUse: [
      "Tap Add story at the start of the story tray.",
      "Upload a photo or write text on a colour background, then share.",
      "Tap an avatar in the tray to watch. Unwatched trays come first and resume where you left off.",
      "On your own story, tap the like count to see who liked it.",
    ],
    useCases: [{ who: "Student", scenario: "Posts the sunset from the hostel roof during exam week." }],
    privacy: ["Stories are shown to you and people who follow you. Blocked users never see them."],
    investorAngle:
      "Stories add a lightweight daily reason to open the app, and closeness-ranked trays strengthen the friend graph.",
    faq: [
      {
        q: "How is the tray ordered?",
        a: "Unwatched first, then by closeness: mutual follows, people you interact with most, and freshness.",
      },
    ],
    related: ["profiles-and-follows", "campus-feed"],
    keywords: ["stories", "campus vibes", "24 hour stories"],
    essaySlug: "stories-vibes",
    updated: "2026-12-30",
  },
  {
    slug: "reels",
    title: "Reels",
    summary: "A full-screen vertical feed of short campus videos and media posts.",
    category: "Social",
    audiences: ["Students"],
    routes: [{ path: "/reels", label: "Reels" }],
    purpose:
      "Give video and visual content a format built for it, instead of squeezing it into the text feed.",
    whyUse: [
      "Swipe through campus videos and memes quickly.",
      "Find the funniest content from across India.",
    ],
    howToUse: [
      "Open /reels.",
      "Swipe up for the next one; tap to pause.",
      "Like, comment or share as on any post.",
    ],
    useCases: [
      { who: "Student", scenario: "Watches fest highlight clips from other colleges between classes." },
    ],
    investorAngle:
      "Short video is the most time-intensive format in social apps and a natural future ad and sponsorship surface.",
    faq: [
      {
        q: "How are reels ranked?",
        a: "By watch behaviour (full watches, loops, skips), engagement and freshness.",
      },
    ],
    related: ["campus-feed", "posting"],
    keywords: ["reels", "campus videos"],
    updated: U,
  },
  {
    slug: "search-and-explore",
    title: "Search and Explore",
    summary:
      "Find posts, people, colleges, notes, communities and events from one search, or browse Explore.",
    category: "Social",
    audiences: ["Students"],
    routes: [{ path: "/explore", label: "Explore and search" }],
    purpose:
      "Make everything on CampusLoop findable, so knowledge does not disappear the way it does in chat apps.",
    whyUse: [
      "One search across posts, people, notes and more.",
      "Explore surfaces trending posts, featured campuses and suggested people.",
    ],
    howToUse: [
      "Press Ctrl or Cmd + K on desktop, or tap the search icon on mobile.",
      "Type a name, topic, subject code or college.",
      "Open Explore for trending posts, campuses and people to follow.",
    ],
    useCases: [{ who: "Student", scenario: "Searches 'CS301 PYQ' and lands directly on the notes page." }],
    investorAngle:
      "Search turns accumulated campus content into lasting value, increasing the network's worth with every post.",
    faq: [{ q: "Does search include anonymous posts?", a: "Yes, but it never reveals who wrote them." }],
    related: ["hashtags-and-trending", "academic-vault", "profiles-and-follows"],
    keywords: ["search", "explore", "find students"],
    updated: U,
  },
  {
    slug: "profiles-and-follows",
    title: "Profiles, follows and friends",
    summary: "Your public student profile, plus following people and seeing mutual friends.",
    category: "Social",
    audiences: ["Students"],
    routes: [
      { path: "/[username]", label: "Profile" },
      { path: "/profile/edit", label: "Edit profile" },
      { path: "/[username]/friends", label: "Friends" },
    ],
    purpose: "A profile shows who you are on campus; follows shape your feed and stories.",
    whyUse: [
      "Show your branch, year, interests, socials and Loop Points.",
      "Follow people to see their posts and stories first.",
      "Mutual follows count as friends.",
    ],
    howToUse: [
      "Open your profile from the menu. Tap Edit to change your photo, bio, interests and social links.",
      "Visit someone's profile and tap Follow.",
      "See suggested people in the feed and Explore. Reasons like 'N Mutuals' or 'Within 5 km' explain why.",
    ],
    useCases: [
      {
        who: "Student",
        scenario: "Adds LinkedIn and GitHub links so recruiters among alumni can find them.",
      },
    ],
    privacy: ["Your email, date of birth (if private) and exact location are never shown on your profile."],
    investorAngle:
      "The follow graph powers ranking, stories and suggestions; graph density per campus is a core health metric.",
    faq: [
      {
        q: "How are people suggested?",
        a: "Friends of friends, people you already engage with, shared interests, same campus or branch, and nearby students.",
      },
    ],
    related: ["stories", "personalized-ranking", "settings"],
    keywords: ["student profile", "follow", "friends"],
    updated: U,
  },
  {
    slug: "saved-posts",
    title: "Saved posts",
    summary: "A private list of posts you bookmarked.",
    category: "Social",
    audiences: ["Students"],
    routes: [{ path: "/saved", label: "Saved" }],
    purpose: "Keep useful posts (guides, deadlines, recommendations) where you can find them again.",
    whyUse: ["Build a personal library of campus knowledge.", "Only you can see it."],
    howToUse: ["Tap save on any post.", "Open /saved to see and filter them."],
    useCases: [{ who: "Student", scenario: "Saves every internship referral post in placement season." }],
    privacy: ["Saves are private."],
    investorAngle: "Saves are a strong signal of value and feed back into ranking.",
    faq: [{ q: "Does the author know I saved it?", a: "No." }],
    related: ["comments-and-reactions"],
    keywords: ["bookmarks", "saved posts"],
    updated: U,
  },
];

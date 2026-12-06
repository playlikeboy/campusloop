/**
 * Welcome DMs for new members: one from the official @campusloop account and
 * one from the founder (@sh20raj). Each message is assembled from many small
 * variants and the member's own details, picked with a random generator
 * seeded by the member id, so two members almost never get the same text and
 * a retry for the same member produces the same text.
 *
 * Only facts we actually have go in: name, college, branch, year, interests
 * and a real member count. Nothing is invented.
 */

export type WelcomeFacts = {
  memberId: string;
  displayName: string;
  collegeName: string | null;
  collegeSlug: string | null;
  branch: string | null;
  year: number | null;
  interests: string[];
  /** Real, non-seeded members at the same college, including this one. */
  collegeMembers: number;
};

export type WelcomeSender = "campusloop" | "founder";

const SITE = "campusloop.space";

/** FNV-1a hash, then mulberry32: small, deterministic, good enough for picking words. */
export function seededRandom(seed: string): () => number {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  let a = h >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function pick<T>(rand: () => number, items: readonly T[]): T {
  return items[Math.floor(rand() * items.length) % items.length];
}

function shuffle<T>(rand: () => number, items: readonly T[]): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/** "riya sharma" -> "Riya". Falls back to "there" for empty or odd names. */
export function firstName(displayName: string): string {
  const word = displayName.trim().split(/\s+/)[0]?.replace(/[^\p{L}\p{N}'-]/gu, "") ?? "";
  if (word.length < 2 || word.length > 20) return "there";
  return word.charAt(0).toUpperCase() + word.slice(1);
}

/** "Birla Institute of Technology, Mesra" -> "Birla Institute of Technology". */
export function shortCollege(name: string | null): string | null {
  if (!name) return null;
  const short = name.split(",")[0].trim();
  if (!short || /campusloop|viewer hub/i.test(short)) return null;
  if (short === short.toUpperCase() && /[A-Z]{4}/.test(short)) {
    // "K.R. MANGALAM UNIVERSITY" -> "K.R. Mangalam University"; short acronyms like "IIT" stay.
    return shortCollege(
      short
        .split(" ")
        .map((w) => (w.length <= 4 && !/^(OF|AND|THE|FOR)$/.test(w) ? w : w.charAt(0) + w.slice(1).toLowerCase()))
        .map((w) => (/^(Of|And|The|For|OF|AND|THE|FOR)$/.test(w) ? w.toLowerCase() : w))
        .join(" ")
    );
  }
  if (short.length <= 34) return short;
  // Long names read better as initials: "International Institute of Information Technology" -> "IIIT".
  const initials = short
    .split(/[\s-]+/)
    .filter((w) => /^[A-Z]/.test(w) && !/^(Of|And|The|For)$/i.test(w))
    .map((w) => w[0])
    .join("");
  return initials.length >= 3 && initials.length <= 6 ? initials : "your college";
}

function ordinal(n: number): string {
  if (n === 1) return "1st";
  if (n === 2) return "2nd";
  if (n === 3) return "3rd";
  return `${n}th`;
}

function cleanBranch(branch: string | null): string | null {
  const b = branch?.trim();
  if (!b || b.length > 40) return null;
  return b;
}

function cleanInterests(list: string[]): string[] {
  return list
    .map((s) => String(s).trim())
    .filter((s) => s.length >= 2 && s.length <= 30)
    .slice(0, 8);
}

type Tip = { key: string; lines: readonly string[] };

const TIPS: Record<string, Tip> = {
  academics: {
    key: "academics",
    lines: [
      `Notes and PYQs for your subjects live here: ${SITE}/academics`,
      `Exam season saver: notes and previous year papers at ${SITE}/academics`,
      `If you need notes or PYQs, check ${SITE}/academics (and upload yours, it earns points)`,
    ],
  },
  communities: {
    key: "communities",
    lines: [
      `Find your kind of people in communities: ${SITE}/communities`,
      `There are clubs and communities for almost everything: ${SITE}/communities`,
      `Join a community or two, that's where the good conversations happen: ${SITE}/communities`,
    ],
  },
  events: {
    key: "events",
    lines: [
      `Fests, hackathons and workshops near you: ${SITE}/events`,
      `Don't miss what's happening around you: ${SITE}/events`,
      `Upcoming fests and hackathons are all at ${SITE}/events`,
    ],
  },
  play: {
    key: "play",
    lines: [
      `Bored between classes? There are free games at ${SITE}/play`,
      `For study breaks: ${SITE}/play has quick games you can play on your phone`,
    ],
  },
  confessions: {
    key: "confessions",
    lines: [
      `Say what you can't say out loud, anonymously: ${SITE}/confessions`,
      `The confessions page is fully anonymous and very entertaining: ${SITE}/confessions`,
    ],
  },
  articles: {
    key: "articles",
    lines: [
      `Guides on placements, internships and college life: ${SITE}/articles`,
      `If you like reading (or writing), check out ${SITE}/articles`,
    ],
  },
  invites: {
    key: "invites",
    lines: [
      `CampusLoop is more fun with friends. Your invite link is at ${SITE}/invites`,
      `Bring your gang along, you both get points: ${SITE}/invites`,
    ],
  },
};

const INTEREST_TIPS: [RegExp, string][] = [
  [/cod|program|dev|tech|software|web|app|ai\b|ml|data|cyber|cs\b|computer|dsa/i, "academics"],
  [/study|exam|gate|jee|neet|upsc|cat\b|research|math|physics|chem|bio/i, "academics"],
  [/music|art|design|photo|dance|film|drama|theatre|anime|fashion|sing/i, "communities"],
  [/sport|cricket|football|basket|gym|fitness|run|yoga|badminton/i, "events"],
  [/hack|startup|business|entrepreneur|finance|market|consult/i, "events"],
  [/gam|bgmi|pubg|valorant|esport|chess/i, "play"],
  [/read|writ|book|poet|blog|journal/i, "articles"],
  [/meme|gossip|confess|crush|dating/i, "confessions"],
];

/** Two or three tips, led by whatever matches the member's interests. */
function chooseTips(rand: () => number, interests: string[], count: number): string[] {
  const keys: string[] = [];
  for (const interest of shuffle(rand, interests)) {
    for (const [re, key] of INTEREST_TIPS) {
      if (re.test(interest) && !keys.includes(key)) keys.push(key);
    }
  }
  for (const key of shuffle(rand, ["communities", "events", "academics", "confessions", "play", "articles"])) {
    if (!keys.includes(key)) keys.push(key);
  }
  return keys.slice(0, count).map((key) => pick(rand, TIPS[key].lines));
}

function yearBranch(year: number | null, branch: string | null): string | null {
  const y = year && year >= 1 && year <= 6 ? `${ordinal(year)} year` : null;
  if (y && branch) return `${y} ${branch}`;
  return branch ?? y;
}

/** Message from the official @campusloop account: a warm hello plus where to start. */
export function buildOfficialWelcome(facts: WelcomeFacts): string {
  const rand = seededRandom(`${facts.memberId}:campusloop`);
  const name = firstName(facts.displayName);
  const college = shortCollege(facts.collegeName);
  const interests = cleanInterests(facts.interests);

  const hello = pick(rand, [
    `Hey ${name}, welcome to CampusLoop! 🎉`,
    `Welcome aboard, ${name}! 👋`,
    `${name}, you made it! Welcome to CampusLoop ✨`,
    `Hi ${name}! So glad you joined CampusLoop 💜`,
    `Welcome to the loop, ${name}! 🙌`,
    `Hello ${name}! A big welcome from all of us at CampusLoop 🎈`,
  ]);

  const collegeLines: string[] = [];
  if (college && facts.collegeMembers >= 3) {
    collegeLines.push(
      `${facts.collegeMembers} people from ${college} are already here, so you're in good company.`,
      `You're one of ${facts.collegeMembers} students from ${college} on CampusLoop so far.`,
      `${college} has ${facts.collegeMembers} members here already. Go say hi on your campus feed.`
    );
  } else if (college) {
    collegeLines.push(
      `You're one of the first from ${college} here, which makes you an early member 🌱`,
      `${college} is just getting started on CampusLoop, and you're early.`,
      `Not many from ${college} yet, so you get to set the vibe for your campus.`
    );
  } else {
    collegeLines.push(
      `Students from colleges all over India hang out here.`,
      `You'll find students from hundreds of colleges here.`
    );
  }
  const collegeLine = pick(rand, collegeLines);

  const tipIntro = pick(rand, [
    "A few places to start:",
    "Here's where we'd start if we were you:",
    "Some things you might like:",
    "Quick tour:",
    "Picked a few things for you:",
  ]);
  const bullet = pick(rand, ["•", "→", "✦", "–"]);
  const tips = chooseTips(rand, interests, rand() < 0.5 ? 2 : 3).map((t) => `${bullet} ${t}`);

  const community = pick(rand, [
    "Also, come hang out with us on Telegram: t.me/campusloop",
    "We share updates and memes on Instagram too: instagram.com/campusloop.space",
    "Our Telegram group is where announcements drop first: t.me/campusloop",
    "Follow along on Instagram for updates: instagram.com/campusloop.space",
  ]);

  const closing = pick(rand, [
    "Have fun exploring!\nTeam CampusLoop",
    "Glad you're here.\nTeam CampusLoop",
    "See you on the feed!\nTeam CampusLoop",
    "Welcome again 💜\nTeam CampusLoop",
    "Enjoy!\nThe CampusLoop team",
  ]);

  return [hello, collegeLine, [tipIntro, ...tips].join("\n"), community, closing].join("\n\n");
}

/** Message from the founder's account: short, personal, asks one question. */
export function buildFounderWelcome(facts: WelcomeFacts): string {
  const rand = seededRandom(`${facts.memberId}:founder`);
  const name = firstName(facts.displayName);
  const college = shortCollege(facts.collegeName);
  const branch = cleanBranch(facts.branch);
  const interests = cleanInterests(facts.interests);
  const yb = yearBranch(facts.year, branch);

  const hello = pick(rand, [
    `Hey ${name}! Shaswat here 👋`,
    `Hi ${name}, this is Shaswat. I made CampusLoop.`,
    `${name}! Welcome in. I'm Shaswat, the person behind CampusLoop.`,
    `Hey ${name}, Shaswat this side 🙂`,
    `Hiii ${name}! Shaswat here, I built CampusLoop.`,
    `Hello ${name}! I'm Shaswat, I started CampusLoop.`,
  ]);

  const personal: string[] = [];
  if (yb && college) {
    personal.push(
      `${yb} at ${college}, nice! How's it going so far?`,
      `Saw you're ${yb} at ${college}. How's college treating you?`,
      `${yb} at ${college}, that's a fun (and busy) stretch.`
    );
  } else if (college) {
    personal.push(
      `Really happy to see someone from ${college} here.`,
      `Another ${college} student on CampusLoop, love it.`,
      `${college} on CampusLoop, nice! How's campus life there?`
    );
  } else if (yb) {
    personal.push(`${yb}, nice! How's it going so far?`, `How's ${yb} treating you so far?`);
  }
  if (interests.length) {
    const interest = pick(rand, interests).toLowerCase();
    personal.push(
      `You picked ${interest} in your interests, good taste.`,
      `Saw ${interest} in your interests. Same energy as a lot of people here.`,
      `${interest.charAt(0).toUpperCase()}${interest.slice(1)} person, nice. You'll find your people here.`
    );
  }
  const personalLine = personal.length ? pick(rand, personal) : null;

  const why = pick(rand, [
    "I'm a student too, and I started CampusLoop so finding your people on campus feels less awkward.",
    "I built this as a student because I wanted one place for notes, events and the people around me.",
    "We're a small student-run team, so honestly every new signup makes my day.",
    "It's still early days here, and every new person genuinely matters to us.",
    "Seeing new people join never gets old, so thank you for being here.",
  ]);

  const ask = pick(rand, [
    "What made you sign up? I read every reply.",
    "If anything feels confusing or broken, just reply here and I'll fix it.",
    "Tell me one thing you'd want CampusLoop to have. I'm all ears.",
    college ? `What should we build next for ${college}?` : "What should we build next?",
    "Reply anytime, this comes straight to me.",
    "Got feedback, ideas or a bug? Reply here, I'm listening.",
  ]);

  const close = pick(rand, ["Glad you're here 🙂", "See you around!", "Welcome again ✨", "Cheers,\nShaswat", "Have a great week!"]);

  return [hello, personalLine, why, ask, close].filter(Boolean).join("\n\n");
}

export function buildWelcome(sender: WelcomeSender, facts: WelcomeFacts): string {
  return sender === "campusloop" ? buildOfficialWelcome(facts) : buildFounderWelcome(facts);
}

/**
 * Public welcome post from @campusloop that tags the new member on their
 * campus feed and invites classmates to say hi. Uses only what their public
 * profile already shows: first name, @username, college, branch, interests.
 */
/** A member already here, tagged in the welcome post as someone to talk to. */
export type WelcomeBuddy = { username: string; displayName: string | null; sameCollege: boolean };

export function buildWelcomePost(facts: WelcomeFacts & { username: string; buddy?: WelcomeBuddy | null }): string {
  const rand = seededRandom(`${facts.memberId}:post`);
  const name = firstName(facts.displayName);
  const who = name === "there" ? `@${facts.username}` : `${name} @${facts.username}`;
  const college = shortCollege(facts.collegeName);
  const interests = cleanInterests(facts.interests);
  const yb = yearBranch(facts.year, cleanBranch(facts.branch));

  const opener = pick(rand, [
    `Say hi to ${who} 👋`,
    `New face alert 🎉 Welcome ${who}!`,
    `Give a warm welcome to ${who} 💜`,
    `${who} just joined CampusLoop ✨`,
    `Welcome to the loop, ${who}! 🙌`,
    `Look who's here: ${who} 🎈`,
  ]);

  const where: string[] = [];
  if (college && yb) where.push(`${yb} at ${college}.`, `Joining us from ${college} (${yb}).`);
  else if (college) where.push(`Joining us from ${college}.`, `Another one from ${college}!`, `Repping ${college}.`);
  else if (yb) where.push(`${yb}.`);
  const whereLine = where.length ? pick(rand, where) : null;

  let interestLine: string | null = null;
  if (interests.length) {
    const shown = shuffle(rand, interests).slice(0, 2).map((s) => s.toLowerCase());
    const list = shown.join(" and ");
    interestLine = pick(rand, [
      `Into ${list}. If that's you too, you know what to do.`,
      `Loves ${list}. Find your people!`,
      `${list.charAt(0).toUpperCase()}${list.slice(1)} fans, say hello.`,
    ]);
  }

  const ask = pick(rand, [
    "Drop a welcome in the comments 👇",
    "Leave a hi below and make their first day here a good one.",
    "Comment a welcome, first impressions matter 💬",
    "Say hi in the comments so it doesn't feel quiet in here.",
    college ? `${college} folks, show some love in the comments 👇` : "Show some love in the comments 👇",
  ]);

  let buddyLine: string | null = null;
  if (facts.buddy && facts.buddy.username !== facts.username) {
    const b = `@${facts.buddy.username}`;
    const short = name === "there" ? `@${facts.username}` : name;
    buddyLine = facts.buddy.sameCollege
      ? pick(rand, [
          `${b}, you're from the same college. Say hi to ${short}? 👋`,
          `${b} is from the same campus too. You two should talk!`,
          `${b}, a new face from your college. Go say hello 💬`,
        ])
      : pick(rand, [
          `${b}, want to be ${short}'s first friend here? 👋`,
          `${b}, show ${short} the ropes? 👋`,
          `Tagging ${b} so ${short} has someone to talk to. Say hi! 💬`,
        ]);
  }

  const tour = pick(rand, [
    `New here? Try a quick game in [Play](/play/games) or read what people are confessing in [Confessions](/confessions).`,
    `First stops: [games](/play/games) for a quick break and [confessions](/confessions) for campus tea ☕`,
    `Bored already? [Play a game](/play/games) or scroll some [anonymous confessions](/confessions) 👀`,
  ]);

  return [opener, [whereLine, interestLine].filter(Boolean).join(" "), buddyLine, ask, tour, "#NewOnCampusLoop"]
    .filter((line) => line && line.trim())
    .join("\n\n");
}

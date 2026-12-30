/**
 * Poll bank for the scheduled official polls (Telegram group + CampusLoop app).
 * Ids are stable: results in poll_results point at them, so never reuse or
 * renumber an id. Add new polls at the end of their block.
 *
 * kind: fun (campus life), research (product questions we learn from), study.
 * target: where it may run. thread: Telegram forum topic (undefined = General).
 */

export type PollKind = "fun" | "research" | "study";
export type PollTarget = "telegram" | "app" | "both";
export type PollPlatform = "telegram" | "app";

export interface BankPoll {
  id: string;
  kind: PollKind;
  topic: string;
  question: string;
  options: string[];
  target: PollTarget;
  /** Telegram topic thread id. */
  thread?: number;
}

const MEMES = 10;
const STUDY = 9;
const JOBS = 8;
const EVENTS = 7;
const FEEDBACK = 11;

export const POLL_BANK: BankPoll[] = [
  // ─── fun / campus ───
  { id: "fun-001", kind: "fun", topic: "food", question: "Maggi at 2am or chai at 6am?", options: ["Maggi at 2am", "Chai at 6am", "Both, no sleep", "Neither"], target: "both", thread: MEMES },
  { id: "fun-002", kind: "fun", topic: "fests", question: "Best fest season?", options: ["Tech fest", "Cultural fest", "Sports meet", "Freshers / farewell"], target: "both", thread: EVENTS },
  { id: "fun-003", kind: "fun", topic: "hostel", question: "Hostel mess food this week, honestly?", options: ["Surprisingly good", "Edible", "Ordering outside", "What mess?"], target: "both", thread: MEMES },
  { id: "fun-004", kind: "fun", topic: "attendance", question: "Your attendance right now?", options: ["90%+", "75-90%", "Just at 75%", "Medical certificate time"], target: "both", thread: MEMES },
  { id: "fun-005", kind: "fun", topic: "sleep", question: "When do you actually sleep?", options: ["Before 12", "12-2am", "2-4am", "After the 9am class"], target: "both", thread: MEMES },
  { id: "fun-006", kind: "fun", topic: "canteen", question: "Canteen order on autopilot?", options: ["Samosa", "Maggi", "Cold coffee", "Vada pav / dosa"], target: "both", thread: MEMES },
  { id: "fun-007", kind: "fun", topic: "travel", question: "Going home: how?", options: ["Train, sleeper", "Train, AC", "Bus", "Flight if sale"], target: "both" },
  { id: "fun-008", kind: "fun", topic: "backbench", question: "Where do you sit in class?", options: ["First bench", "Middle", "Last bench", "Proxy sits for me"], target: "both", thread: MEMES },
  { id: "fun-009", kind: "fun", topic: "weekend", question: "Ideal college weekend?", options: ["Sleep all day", "Trip with friends", "Hackathon / project", "Binge a series"], target: "both" },
  { id: "fun-010", kind: "fun", topic: "group-project", question: "In group projects you are the one who…", options: ["Does everything", "Makes the PPT", "Presents", "Is in the group"], target: "both", thread: MEMES },
  { id: "fun-011", kind: "fun", topic: "exam-night", question: "Night before the exam?", options: ["Revising calmly", "Starting the syllabus", "YouTube one-shots", "Praying"], target: "both", thread: MEMES },
  { id: "fun-012", kind: "fun", topic: "music", question: "Hostel room playlist is mostly…", options: ["Bollywood", "Punjabi", "English pop / rap", "Lo-fi for study"], target: "both" },
  { id: "fun-013", kind: "fun", topic: "cricket", question: "Watching a match in the hostel common room?", options: ["Always", "Only India games", "Only IPL", "I study, apparently"], target: "both" },
  { id: "fun-014", kind: "fun", topic: "freshers", question: "Best part of first year?", options: ["New friends", "Freedom", "Fests", "Mess food (kidding)"], target: "both" },
  { id: "fun-015", kind: "fun", topic: "late-night", question: "Late-night hostel plan?", options: ["Night canteen", "Gaming", "Deep talks", "Assignments"], target: "both", thread: MEMES },
  { id: "fun-016", kind: "fun", topic: "rain", question: "First rain on campus. You…", options: ["Dance in it", "Pakode and chai", "Bunk class", "Stay in, it's wet"], target: "both" },
  { id: "fun-017", kind: "fun", topic: "transport", question: "How do you get around campus?", options: ["Walk", "Cycle", "Scooty / bike", "Begging friends for rides"], target: "both" },
  { id: "fun-018", kind: "fun", topic: "club", question: "Which club would you join first?", options: ["Coding / tech", "Dance / music", "Drama / lit", "Sports"], target: "both", thread: EVENTS },
  { id: "fun-019", kind: "fun", topic: "roommate", question: "Your roommate is…", options: ["My best friend", "Fine", "A mystery", "Never in the room"], target: "both", thread: MEMES },
  { id: "fun-020", kind: "fun", topic: "pocket-money", question: "Pocket money lasts till…", options: ["End of month", "Mid month", "First week", "What pocket money"], target: "both", thread: MEMES },
  { id: "fun-021", kind: "fun", topic: "phone", question: "Screen time yesterday?", options: ["Under 3h", "3-5h", "5-8h", "Don't ask"], target: "both" },
  { id: "fun-022", kind: "fun", topic: "fest-night", question: "Best fest night act?", options: ["Celebrity singer", "DJ night", "Stand-up", "Band from our college"], target: "both", thread: EVENTS },
  { id: "fun-023", kind: "fun", topic: "proxy", question: "Ever given a proxy?", options: ["Never", "Once or twice", "I'm the proxy king", "Got caught"], target: "telegram", thread: MEMES },
  { id: "fun-024", kind: "fun", topic: "outing", question: "Weekend outing budget?", options: ["Under ₹200", "₹200-500", "₹500-1000", "Parents are paying"], target: "both" },

  // ─── product research ───
  { id: "res-001", kind: "research", topic: "roadmap", question: "What should CampusLoop build next?", options: ["Notes and PYQs per subject", "Internship board", "Campus marketplace", "Better group chats"], target: "both", thread: FEEDBACK },
  { id: "res-002", kind: "research", topic: "internships", question: "Where do you find internships today?", options: ["LinkedIn", "Internshala", "Seniors / WhatsApp groups", "College placement cell"], target: "both", thread: JOBS },
  { id: "res-003", kind: "research", topic: "acquisition", question: "How did you hear about CampusLoop?", options: ["A friend", "Instagram", "Telegram", "Google / other"], target: "both", thread: FEEDBACK },
  { id: "res-004", kind: "research", topic: "posting", question: "What stops you posting more?", options: ["Nothing to say", "People from my college see it", "Not enough people yet", "I prefer anonymous"], target: "both", thread: FEEDBACK },
  { id: "res-005", kind: "research", topic: "notes", question: "Where do you get notes before exams?", options: ["Seniors", "WhatsApp groups", "YouTube", "My own notes"], target: "both", thread: STUDY },
  { id: "res-006", kind: "research", topic: "events", question: "How do you find out about events at other colleges?", options: ["Instagram", "Friends there", "Unstop / Devfolio", "I usually don't"], target: "both", thread: EVENTS },
  { id: "res-007", kind: "research", topic: "feature", question: "Which CampusLoop feature do you use most?", options: ["Feed", "Confessions", "Notes / academics", "Chats"], target: "both", thread: FEEDBACK },
  { id: "res-008", kind: "research", topic: "notifications", question: "How many notifications a day is OK?", options: ["0-1", "2-3", "4-6", "As many as happen"], target: "both", thread: FEEDBACK },
  { id: "res-009", kind: "research", topic: "anonymity", question: "Would you rather post…", options: ["With my name", "Anonymously", "Depends on the topic", "I only read"], target: "both", thread: FEEDBACK },
  { id: "res-010", kind: "research", topic: "app", question: "How do you use CampusLoop?", options: ["Android app", "Website on phone", "Laptop", "Only Telegram so far"], target: "both", thread: FEEDBACK },
  { id: "res-011", kind: "research", topic: "payments", question: "Would you pay ₹49/month for anything on a campus app?", options: ["No", "For notes and PYQs", "For internship help", "For dating features"], target: "both", thread: FEEDBACK },
  { id: "res-012", kind: "research", topic: "marketplace", question: "What do you buy or sell on campus most?", options: ["Books", "Electronics", "Cycles / furniture", "Nothing yet"], target: "both", thread: FEEDBACK },
  { id: "res-013", kind: "research", topic: "dating", question: "Campus dating features: yes or no?", options: ["Yes, built in", "Only Secret Crush", "Keep it separate", "No thanks"], target: "both", thread: FEEDBACK },
  { id: "res-014", kind: "research", topic: "trust", question: "What makes you trust a post?", options: ["Verified student badge", "Someone I know", "Lots of upvotes", "Nothing on the internet"], target: "both", thread: FEEDBACK },
  { id: "res-015", kind: "research", topic: "invite", question: "What would make you invite a friend?", options: ["Loop Points", "A feature they need", "Their college is here", "I already did"], target: "both", thread: FEEDBACK },
  { id: "res-016", kind: "research", topic: "placement", question: "What do you need most for placements?", options: ["Interview experiences", "Referrals", "DSA practice", "Resume reviews"], target: "both", thread: JOBS },
  { id: "res-017", kind: "research", topic: "group", question: "What should this Telegram group do more of?", options: ["Events", "Internships", "Study help", "Memes"], target: "telegram", thread: FEEDBACK },
  { id: "res-018", kind: "research", topic: "time", question: "When do you open CampusLoop most?", options: ["Morning", "Between classes", "Evening", "Late night"], target: "both", thread: FEEDBACK },
  { id: "res-019", kind: "research", topic: "content", question: "What do you want more of in the feed?", options: ["Memes", "Campus news", "Opportunities", "Real talk / confessions"], target: "both", thread: FEEDBACK },
  { id: "res-020", kind: "research", topic: "competitor", question: "Which app do you use for college stuff today?", options: ["WhatsApp", "Instagram", "Telegram", "Discord / Reddit"], target: "both", thread: FEEDBACK },

  // ─── study ───
  { id: "study-001", kind: "study", topic: "semester", question: "Hardest sem so far?", options: ["1st / 2nd", "3rd / 4th", "5th / 6th", "7th / 8th"], target: "both", thread: STUDY },
  { id: "study-002", kind: "study", topic: "method", question: "How do you study best?", options: ["Alone, silent", "With friends", "YouTube lectures", "Night before"], target: "both", thread: STUDY },
  { id: "study-003", kind: "study", topic: "subject", question: "Toughest first-year subject?", options: ["Maths", "Physics", "Programming", "Engineering drawing"], target: "both", thread: STUDY },
  { id: "study-004", kind: "study", topic: "dsa", question: "DSA in which language?", options: ["C++", "Java", "Python", "Haven't started"], target: "both", thread: STUDY },
  { id: "study-005", kind: "study", topic: "pyq", question: "PYQs: how much do they help?", options: ["Half the paper repeats", "Some help", "Not much", "Never tried"], target: "both", thread: STUDY },
  { id: "study-006", kind: "study", topic: "library", question: "Where do you study on campus?", options: ["Library", "Hostel room", "Canteen", "Empty classroom"], target: "both", thread: STUDY },
  { id: "study-007", kind: "study", topic: "ai", question: "Do you use AI to study?", options: ["Every day", "For assignments", "Sometimes", "Never"], target: "both", thread: STUDY },
  { id: "study-008", kind: "study", topic: "cgpa", question: "Does CGPA matter after college?", options: ["A lot", "Only for the first job", "Skills matter more", "Depends on the field"], target: "both", thread: STUDY },
  { id: "study-009", kind: "study", topic: "higher-studies", question: "After graduation?", options: ["Job", "Masters in India", "Masters abroad", "Startup / not sure"], target: "both", thread: STUDY },
  { id: "study-010", kind: "study", topic: "exam-prep", question: "Exam prep starts…", options: ["From day one", "A month before", "A week before", "The night before"], target: "both", thread: STUDY },
  { id: "study-011", kind: "study", topic: "online-course", question: "Best place to learn a skill?", options: ["YouTube", "Coursera / NPTEL", "Udemy", "Building projects"], target: "both", thread: STUDY },
  { id: "study-012", kind: "study", topic: "project", question: "Your current side project is…", options: ["A web / app project", "ML / AI", "Hardware / IoT", "Still thinking"], target: "both", thread: STUDY },
  { id: "study-013", kind: "study", topic: "lab", question: "Lab records: written by…", options: ["Me", "Copied from a friend", "Senior's file", "Still pending"], target: "both", thread: MEMES },
  { id: "study-014", kind: "study", topic: "competitive", question: "Preparing for an exam beyond college?", options: ["GATE", "CAT", "UPSC / govt", "None"], target: "both", thread: STUDY },
  { id: "study-015", kind: "study", topic: "focus", question: "Biggest study distraction?", options: ["Phone", "Friends", "Sleep", "Overthinking"], target: "both", thread: STUDY },
  { id: "study-016", kind: "study", topic: "elective", question: "How do you pick electives?", options: ["Easy grading", "Interesting topic", "Good professor", "Whatever friends pick"], target: "both", thread: STUDY },
];

export function bankPoll(id: string): BankPoll | undefined {
  return POLL_BANK.find((p) => p.id === id);
}

export function pollsFor(platform: PollPlatform): BankPoll[] {
  return POLL_BANK.filter((p) => p.target === "both" || p.target === platform);
}

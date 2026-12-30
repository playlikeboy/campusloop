import type { GuideEntry } from "@/lib/guide/types";

const U = "2026-12-31";

export const ORIGINALS_AND_TOOLS: GuideEntry[] = [
  {
    slug: "originals",
    title: "Originals",
    summary: "Animated series about college, made by CampusLoop. Every episode that is out is free to watch, without an account.",
    category: "Social",
    audiences: ["Students", "Aspirants", "Investors"],
    routes: [
      { path: "/originals", label: "All series" },
      { path: "/originals/[show]", label: "Season and episodes" },
      { path: "/originals/[show]/[episode]", label: "Player" },
    ],
    purpose: "People who follow the stories on Instagram get one place with every episode in order, and a good reason to look at CampusLoop.",
    whyUse: [
      "All episodes in order, with nothing in between.",
      "No account and no pop-up before an episode that is out.",
      "Members watch the next episode a day before Instagram.",
    ],
    howToUse: [
      "Open /originals and pick Daksha or Seventy-Five.",
      "Tap play. An episode is about a minute long.",
      "At the end, go on to the next episode, or see the day it comes out.",
      "Join for free to watch the next episode a day early.",
    ],
    useCases: [
      { who: "Student", scenario: "Sees episode 4 on Instagram, opens the link in the bio and starts at episode 1." },
      { who: "Member", scenario: "Watches tomorrow's episode tonight." },
    ],
    privacy: ["The server decides who may watch early. A guest sees the cover and the date, never the video."],
    investorAngle: "Turns followers on Instagram into visitors and members with content that we own.",
    faq: [
      { q: "Is it free?", a: "Yes. Every episode that is out is free for everybody. The early episode only needs a free account." },
      { q: "When do new episodes come out?", a: "The page of each series shows the day and time of the next episode, in India time." },
    ],
    related: ["reels", "attendance-calculator"],
    keywords: ["animated college series", "Daksha", "Seventy-Five", "CampusLoop Originals"],
    updated: U,
  },
  {
    slug: "attendance-calculator",
    title: "Attendance calculator",
    summary: "Shows how many classes you need for 75% attendance, or how many you can skip. Any other target works too.",
    category: "Academics",
    audiences: ["Students"],
    routes: [{ path: "/tools/attendance", label: "Attendance calculator" }],
    purpose: "Many colleges let nobody into the exam below a set attendance. Students want to know where they stand in seconds.",
    whyUse: ["The answer comes while you type.", "Exact to the class, for every target from 1% to 100%.", "Works without a connection once it is open."],
    howToUse: ["Open /tools/attendance.", "Type the classes held and the classes you attended.", "Change the target if your college asks for another one.", "Read the answer: classes to attend in a row, or classes you can skip."],
    useCases: [{ who: "Student", scenario: "Is at 70% after 40 classes and learns that the next 8 in a row reach 75%." }],
    privacy: ["The numbers stay in your browser. Nothing is sent or saved."],
    investorAngle: "Brings students from search at the moment they need notes for the classes they missed.",
    faq: [
      { q: "Do I need an account?", a: "No." },
      { q: "Does it count each subject?", a: "It counts the numbers you type. Run it once for each subject when your college counts subjects one by one." },
    ],
    related: ["academic-vault", "originals"],
    keywords: ["attendance calculator", "75% attendance", "bunk calculator", "how many classes can I skip"],
    updated: U,
  },
];

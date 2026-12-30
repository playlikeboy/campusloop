import Link from "next/link";
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
import { ConfessDemo, GroupChatDemo, MatchDemo, MemeWarDemo, PlanDemo, RefreshDemo } from "./landing-day-demos";
import { FIELD_LINK, LANDING_CONTAINER, PAGE_LINK } from "@/features/landing/lib/landing-shared";

/** The day gets darker as you scroll. Pink is Campus Match and nothing else. */
const FIELDS = {
  morning: "bg-bg text-fg",
  noon: "bg-brand-subtle text-fg",
  evening: "story-field",
  dusk: "story-field story-frame-deep",
  night: "story-field story-frame-ink",
  match: "bg-crush text-crush-fg",
} as const;

type Field = keyof typeof FIELDS;

const TEXT: Record<Field, string> = {
  morning: "text-fg-muted",
  noon: "text-fg-muted",
  evening: "text-story-field-muted",
  dusk: "text-story-field-muted",
  night: "text-story-field-muted",
  match: "text-crush-fg",
};

const MATCH_LINK =
  "rounded-sm font-semibold text-crush-fg underline underline-offset-4 decoration-2 outline-none focus-visible:ring-2 focus-visible:ring-crush-fg";

const LINK: Record<Field, string> = {
  morning: PAGE_LINK,
  noon: PAGE_LINK,
  evening: FIELD_LINK,
  dusk: FIELD_LINK,
  night: FIELD_LINK,
  match: MATCH_LINK,
};

interface Hour {
  /** 24-hour time for the machine, and the way it is said for people. */
  at: string;
  clock: string;
  half: "am" | "pm";
  title: string;
  text: string;
  link: { href: string; label: string };
  field: Field;
  demo: ReactNode;
  /** Where the demo sits on a wide screen, so the page does not march in step. */
  place: string;
}

const HOURS: readonly Hour[] = [
  {
    at: "08:56",
    clock: "8:56",
    half: "am",
    title: "Is the 9 o'clock even on?",
    text: "Ask the whole college at once. Someone is already there, and someone is still in bed.",
    link: { href: "/feeds", label: "Read the feed" },
    field: "morning",
    demo: <RefreshDemo />,
    place: "lg:col-span-6 lg:col-start-7",
  },
  {
    at: "13:10",
    clock: "1:10",
    half: "pm",
    title: "Lunch, and a meme war",
    text: "One theme a week, one meme each, your college votes. DP Battle, This or That and a daily quiz run next to it.",
    link: { href: "/guide/play", label: "See the games" },
    field: "noon",
    demo: <MemeWarDemo />,
    place: "lg:col-span-7 lg:col-start-6",
  },
  {
    at: "17:40",
    clock: "5:40",
    half: "pm",
    title: "Two short for tonight",
    text: "Find players, a teammate or something to do. Clubs have their own pages, and events remind you, so you turn up.",
    link: { href: "/events", label: "See what's on" },
    field: "evening",
    demo: <PlanDemo />,
    place: "lg:col-span-5 lg:col-start-7",
  },
  {
    at: "21:30",
    clock: "9:30",
    half: "pm",
    title: "The group chat wakes up",
    text: "Chat with your batch, your club or just the four of you. And when it is that kind of night, notes and past papers are in here too.",
    link: { href: "/academics", label: "Find notes" },
    field: "dusk",
    demo: <GroupChatDemo />,
    place: "lg:col-span-5 lg:col-start-8",
  },
  {
    at: "23:48",
    clock: "11:48",
    half: "pm",
    title: "Say it without your name",
    text: "Verified students can post with no name and no profile on it. Try it here. What you type stays on this page.",
    link: { href: "/confessions", label: "Read confessions" },
    field: "night",
    demo: <ConfessDemo />,
    place: "lg:col-span-6 lg:col-start-7",
  },
  {
    at: "01:07",
    clock: "1:07",
    half: "am",
    title: "They liked you back",
    text: "Campus Match is for verified students, 18 and over. Nobody finds out you liked them unless they like you too.",
    link: { href: "/guide/campus-match", label: "How Campus Match works" },
    field: "match",
    demo: <MatchDemo />,
    place: "lg:col-span-5 lg:col-start-7",
  },
];

function HourBand({ at, clock, half, title, text, link, field, demo, place }: Hour) {
  return (
    <li className={cn("overflow-x-clip", FIELDS[field])}>
      <div
        className={`${LANDING_CONTAINER} grid gap-10 py-14 sm:py-16 lg:grid-cols-12 lg:items-center lg:gap-8 lg:py-20`}
      >
        <div className="lg:col-span-5 lg:row-start-1">
          <time
            dateTime={at}
            className="sticker-caption block text-[length:var(--text-hour)] leading-[0.8] whitespace-nowrap tabular-nums"
          >
            {clock}
            <span className="ml-[0.12em] text-[0.32em]">{half}</span>
          </time>
          <h3 className="sticker-caption mt-6 max-w-[16ch] text-balance text-3xl sm:text-4xl">{title}</h3>
          <p className={cn("mt-3 max-w-[42ch] text-pretty text-lg leading-snug", TEXT[field])}>{text}</p>
          <p className="mt-5">
            <Link href={link.href} className={LINK[field]}>
              {link.label}
            </Link>
          </p>
        </div>
        <div className={cn("min-w-0 lg:row-start-1", place)}>{demo}</div>
      </div>
    </li>
  );
}

/** One college day, first class to past midnight. Every hour has something you can press. */
export function LandingDay() {
  return (
    <section id="day" aria-labelledby="day-title">
      <div className={`${LANDING_CONTAINER} pt-16 pb-2 sm:pt-20 lg:pt-28`}>
        <h2
          id="day-title"
          className="max-w-[14ch] text-balance text-[length:var(--text-display-s)] leading-none text-fg"
        >
          One day at college, roughly
        </h2>
        <p className="mt-4 max-w-[46ch] text-pretty text-[length:var(--text-lead)] leading-snug text-fg-muted">
          The people and posts below are made up. The buttons work.
        </p>
      </div>
      <ol>
        {HOURS.map((hour) => (
          <HourBand key={hour.at} {...hour} />
        ))}
      </ol>
    </section>
  );
}

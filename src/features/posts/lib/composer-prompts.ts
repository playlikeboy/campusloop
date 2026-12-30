import type { PostType } from "@/features/posts/components/post-composer";
import { type LocalWords, localWords, wordLabel } from "@/lib/content/local-words";

type DayPart = "morning" | "afternoon" | "evening" | "night";

/**
 * Part of the day on the student's own clock (browser zone by default), so the
 * prompt fits wherever they study. Call it after mount, not during SSR.
 */
export function dayPartIST(date = new Date(), timeZone?: string): DayPart {
  const hour =
    Number(new Intl.DateTimeFormat("en-GB", { hour: "numeric", hourCycle: "h23", timeZone }).format(date)) % 24;
  if (hour >= 5 && hour < 12) return "morning";
  if (hour >= 12 && hour < 17) return "afternoon";
  if (hour >= 17 && hour < 22) return "evening";
  return "night";
}

function dayPartPrompts(dayPart: DayPart, words: LocalWords): string[] {
  switch (dayPart) {
    case "morning":
      return ["Who else has an 8 am class?", `Breakfast at the ${words.mess}: good or skip?`];
    case "afternoon":
      return ["How's the day going so far?", "Best thing that happened in class today?"];
    case "evening":
      return ["Plans for tonight?", "What's the evening scene on campus?"];
    default:
      return ["Still awake? Say what's on your mind.", "Late night thoughts?"];
  }
}

const VERSUS_PROMPTS = ["Which campus has better food?", "Who throws the better fest?", "Where would you study again?"];

/**
 * Friendly writing prompts for the empty editor, built only from what we
 * know: the post type, the student's first name, their campus, the time and
 * the campus words of their country.
 */
export function composerPrompts({
  type,
  firstName,
  campus,
  dayPart,
  words = localWords(),
  versus = false,
}: {
  type: PostType;
  firstName?: string;
  campus?: string | null;
  dayPart: DayPart;
  words?: LocalWords;
  /** A "College vs college" poll. */
  versus?: boolean;
}): string[] {
  switch (type) {
    case "CONFESSION":
      return [
        "Say it. Your name won't be shown.",
        "Something you've never told anyone on campus?",
        campus ? `What does nobody at ${campus} know about you?` : "What does nobody know about you?",
      ];
    case "POLL":
      if (versus) return VERSUS_PROMPTS;
      return [
        "Type the question people vote on",
        `${wordLabel(words.hostel)} food or outside food?`,
        "Ask your campus to pick one",
      ];
    case "QUESTION":
      return [
        campus ? `Ask anyone at ${campus}` : "Ask your campus",
        "Which elective is actually worth it?",
        "Need notes, a room or advice? Ask here.",
      ];
    case "MEME":
      return ["Add a caption, then a photo", "Caption the chaos", "Which prof is this about?"];
    default:
      return [
        firstName ? `What's happening, ${firstName}?` : "What's happening?",
        campus ? `What's going on at ${campus}?` : "What's going on on campus?",
        ...dayPartPrompts(dayPart, words),
      ];
  }
}

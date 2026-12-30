import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { checkCertificate } from "./certificate-rule";
import { type CourseFactsInput, courseFacts, courseLanguageCode, IMPORTER_REQUIREMENTS, studyPlan } from "./course-facts";
import { courseFaqJsonLd } from "./course-json-ld";

const HOUR = 3600;
const lecture = (i: number, over: Partial<CourseFactsInput["lectures"][number]> = {}): CourseFactsInput["lectures"][number] => ({
  id: `l${i}`,
  kind: "VIDEO",
  videoProvider: "youtube",
  videoRef: `yt${i}`,
  durationSec: HOUR,
  isPreview: i < 2,
  ...over,
});
const course = (over: Partial<CourseFactsInput> = {}): CourseFactsInput => ({
  source: "CREATOR",
  provider: "Gate Smashers",
  instructorName: "Gate Smashers",
  category: "Computer Science",
  level: "ALL",
  language: "Hindi",
  durationSec: 20 * HOUR,
  requirements: ["Basic programming knowledge helps", "A computer or phone with internet access"],
  lectures: Array.from({ length: 20 }, (_, i) => lecture(i)),
  ...over,
});
const answer = (question: string, over: Partial<CourseFactsInput> = {}) =>
  courseFacts(course(over)).find((f) => f.question === question)?.answer;

describe("courseFacts", () => {
  it("answers in the order a student asks", () => {
    expect(courseFacts(course({ level: "BEGINNER" })).map((f) => f.question)).toEqual([
      "Who is it for?",
      "What should I know first?",
      "How long does it take?",
      "Which language is it in?",
      "Is it free?",
      "Do I get a certificate?",
      "Can I watch without an account?",
    ]);
  });

  it("never repeats the fixed requirements of imported courses", () => {
    expect(answer("What should I know first?")).toBeUndefined();
    expect(JSON.stringify(courseFacts(course({ category: "Medicine" })))).not.toContain("programming");
    expect(answer("What should I know first?", { level: "ADVANCED" })).toBe(
      "The teacher lists no requirements. The course is marked as advanced, so learn the basics first."
    );
  });

  it("says when the level was read from the title", () => {
    expect(answer("Who is it for?", { level: "BEGINNER" })).toContain("going by the course title");
    expect(answer("Who is it for?", { level: "BEGINNER", source: "CS50" })).not.toContain("going by");
    expect(answer("Who is it for?")).toContain("No level is set");
    expect(answer("Who is it for?", { category: "Exam Prep" })).toContain("learn this subject");
  });

  it("quotes what a community creator wrote, not the importer's defaults", () => {
    const community = { source: "COMMUNITY", provider: null };
    expect(answer("What should I know first?", { ...community, requirements: ["Curiosity to learn", "Class 12 maths."] })).toBe(
      "The course creator asks for: Class 12 maths."
    );
    expect(answer("What should I know first?", { ...community, requirements: ["Basic computer access"] })).toBeUndefined();
  });

  it("knows every requirement the playlist importer fills in", () => {
    const source = readFileSync(new URL("./playlist-importer.ts", import.meta.url), "utf8");
    const filled = [...source.matchAll(/requirements: \["([^"]+)"(?:, "([^"]+)")?\]/g)].flatMap((m) => [m[1], m[2]]).filter(Boolean);
    expect(filled.length).toBeGreaterThan(5);
    expect(filled.filter((text) => !IMPORTER_REQUIREMENTS.has(text))).toEqual([]);
  });

  it("gives the real length and a plan", () => {
    expect(answer("How long does it take?")).toBe("20h of video in 20 lectures. At 1 hour a day, that is about 3 weeks.");
    expect(answer("How long does it take?", { durationSec: 0 })).toBeUndefined();
  });

  it("leaves the language out when nobody was asked for it", () => {
    expect(answer("Which language is it in?")).toBe("The lectures are in Hindi.");
    expect(answer("Which language is it in?", { source: "COMMUNITY" })).toBeUndefined();
  });

  it("states what the certificate rule asks for", () => {
    expect(answer("Do I get a certificate?")).toBe(
      "Yes, and it is free. CampusLoop issues it, not Gate Smashers. Finish all 20 lectures with a free account, and watch at least 14 of them past 60% of their length. You can get it 5h after you join, at the earliest."
    );
  });

  it("agrees with the rule itself", () => {
    const { lectures } = course();
    const check = (watched: number, hours: number) =>
      checkCertificate({
        lectures,
        completedIds: lectures.map((l) => l.id),
        positions: Object.fromEntries(lectures.slice(0, watched).map((l) => [l.id, 0.6 * HOUR])),
        enrolledAt: new Date(0),
        now: new Date(hours * HOUR * 1000),
      }).ready;
    expect([check(14, 5), check(13, 5), check(14, 4.9)]).toEqual([true, false, false]);
  });

  it("counts only the videos that play here, and names no teacher for community courses", () => {
    const links = Array.from({ length: 10 }, (_, i) => lecture(i, i < 5 ? { kind: "LINK", videoProvider: "link" } : {}));
    expect(answer("Do I get a certificate?", { lectures: links })).toContain(
      "watch at least 4 of the 5 videos that play on CampusLoop past 60%"
    );
    const text = answer("Do I get a certificate?", { source: "COMMUNITY", provider: null });
    expect(text).toContain("It is not from a college or university.");
  });

  it("tells guests which lectures open without an account", () => {
    const free = (...open: number[]) => ({ lectures: Array.from({ length: 5 }, (_, i) => lecture(i, { isPreview: open.includes(i) })) });
    const q = "Can I watch without an account?";
    expect(answer(q, free(0, 1))).toBe("Yes, the first 2 lectures. The other 3 need a free account.");
    expect(answer(q, free(0, 1, 2, 3))).toBe("Yes, the first 4 lectures. The other one needs a free account.");
    expect(answer(q, free(2))).toBe("Yes, 1 of the 5 lectures. The other 4 need a free account.");
    expect(answer(q, free())).toMatch(/^No\./);
    expect(answer(q, free(0, 1, 2, 3, 4))).toMatch(/^Yes, all 5 lectures\./);
  });

  it("leaves out what a course without lectures cannot answer", () => {
    expect(courseFacts(course({ lectures: [], durationSec: 0 })).map((f) => f.question)).toEqual([
      "Who is it for?",
      "Which language is it in?",
      "Is it free?",
    ]);
  });
});

describe("studyPlan", () => {
  it("uses days, then weeks, then months", () => {
    expect([0.5, 6.2, 14, 40, 204].map((h) => studyPlan(h * HOUR))).toEqual([
      "about 1 day",
      "about 7 days",
      "about 2 weeks",
      "about 6 weeks",
      "about 7 months",
    ]);
  });
});

describe("structured data", () => {
  it("uses the course language, and none when it is not known", () => {
    expect(courseLanguageCode({ source: "CREATOR", language: "Hindi" })).toBe("hi");
    expect(courseLanguageCode({ source: "CS50", language: "English" })).toBe("en");
    expect(courseLanguageCode({ source: "COMMUNITY", language: "English" })).toBeUndefined();
    expect(courseLanguageCode({ source: "CREATOR", language: "Hinglish" })).toBeUndefined();
  });

  it("has the FAQ for listed published courses only, with the same rows", () => {
    const facts = courseFacts(course());
    const page = { slug: "os", status: "PUBLISHED", listed: true };
    const faq = courseFaqJsonLd(page, facts) as { mainEntity: { name: string; acceptedAnswer: { text: string } }[] };
    expect(faq.mainEntity.map((q) => ({ question: q.name, answer: q.acceptedAnswer.text }))).toEqual(facts);
    expect(courseFaqJsonLd({ ...page, listed: false }, facts)).toBeNull();
    expect(courseFaqJsonLd({ ...page, status: "DRAFT" }, facts)).toBeNull();
  });
});

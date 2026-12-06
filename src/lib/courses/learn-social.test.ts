import { describe, expect, it } from "vitest";
import {
  buildLearningStrip,
  courseAnswerNotification,
  courseShareText,
  courseShareUrl,
  type LearningCandidate,
  learningStripText,
  parseShareLecture,
  STRIP_AVATARS,
  studyGroupName,
  studyGroupSlug,
} from "./learn-social";

const person = (id: string, institutionId = "other"): LearningCandidate => ({
  id,
  username: `u_${id}`,
  displayName: `User ${id}`,
  avatarUrl: null,
  institutionId,
});

describe("buildLearningStrip", () => {
  it("hides the strip below 2 members", () => {
    expect(buildLearningStrip({ total: 0, candidates: [] })).toBeNull();
    expect(buildLearningStrip({ total: 1, candidates: [person("a")] })).toBeNull();
  });

  it("shows the real count and never the viewer", () => {
    const strip = buildLearningStrip({ total: 3, candidates: [person("me"), person("a"), person("b")], viewerId: "me" });
    expect(strip?.count).toBe(3);
    expect(strip?.people.map((p) => p.username)).toEqual(["u_a", "u_b"]);
  });

  it("puts the viewer's college first and caps the avatars", () => {
    const candidates = [person("a"), person("b"), person("c", "bit"), person("d"), person("e", "bit"), person("f"), person("g")];
    const strip = buildLearningStrip({ total: 40, candidates, viewerId: "me", viewerInstitutionId: "bit" });
    expect(strip?.people).toHaveLength(STRIP_AVATARS);
    expect(strip?.people.slice(0, 2).map((p) => p.username)).toEqual(["u_c", "u_e"]);
    expect(strip?.people[0].sameCollege).toBe(true);
    expect(strip?.people[2].sameCollege).toBe(false);
  });

  it("shows only the count to signed-out visitors", () => {
    const strip = buildLearningStrip({ total: 5, candidates: [person("a"), person("b")], showPeople: false });
    expect(strip).toEqual({ count: 5, people: [] });
  });

  it("writes short copy", () => {
    expect(learningStripText(12)).toBe("12 members were here this week");
  });
});

describe("study group naming", () => {
  it("is deterministic per course", () => {
    expect(studyGroupSlug("cs50x")).toBe("course-group-cs50x");
    expect(studyGroupName("  CS50x   2026 ")).toBe("CS50x 2026 study group");
  });
});

describe("courseAnswerNotification", () => {
  const question = { profileId: "asker", lectureId: "lec1" };

  it("notifies the asker with a link to the lecture", () => {
    expect(courseAnswerNotification({ question, answererId: "helper", courseSlug: "cs50x", answerText: "Use a loop" })).toEqual({
      userId: "asker",
      actorId: "helper",
      type: "COURSE_ANSWER",
      referenceId: "/learn/cs50x/lec1",
      previewText: "Use a loop",
    });
  });

  it("does not notify you about your own answer", () => {
    expect(courseAnswerNotification({ question, answererId: "asker", courseSlug: "cs50x", answerText: "x" })).toBeNull();
  });

  it("links to the course when the question has no lecture", () => {
    const n = courseAnswerNotification({ question: { profileId: "a", lectureId: null }, answererId: "b", courseSlug: "c", answerText: "x" });
    expect(n?.referenceId).toBe("/courses/c");
  });
});

describe("share text", () => {
  it("names the lecture and course", () => {
    expect(courseShareText({ name: "Asha", courseTitle: "CS50x", lectureNumber: 3 })).toBe(
      "Asha finished lecture 3 of CS50x on CampusLoop"
    );
  });

  it("names the whole course when it is done", () => {
    expect(courseShareText({ name: "Asha", courseTitle: "CS50x", lectureNumber: 3, courseComplete: true })).toBe(
      "Asha finished CS50x on CampusLoop"
    );
  });

  it("builds the share link", () => {
    expect(courseShareUrl("https://campusloop.space", "cs50x", { username: "asha", lectureNumber: 3 })).toBe(
      "https://campusloop.space/courses/cs50x?by=asha&l=3"
    );
    expect(courseShareUrl("https://campusloop.space", "cs50x", { username: "asha", courseComplete: true })).toBe(
      "https://campusloop.space/courses/cs50x?by=asha&l=all"
    );
  });

  it("only accepts lecture numbers in range", () => {
    expect(parseShareLecture("3", 10)).toBe(3);
    expect(parseShareLecture("all", 10)).toBe("all");
    expect(parseShareLecture("11", 10)).toBeNull();
    expect(parseShareLecture("0", 10)).toBeNull();
    expect(parseShareLecture("2.5", 10)).toBeNull();
    expect(parseShareLecture(null, 10)).toBeNull();
  });
});

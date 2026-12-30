import { describe, expect, it } from "vitest";
import {
  buildLearningStrip,
  courseAnswerNotification,
  courseShareText,
  courseShareUrl,
  crossedMilestone,
  type LearningCandidate,
  learningStripText,
  milestoneMessage,
  parseShareLecture,
  parseShareMilestone,
  STRIP_AVATARS,
  studyGroupName,
  studyGroupSlug,
  verifiedShareText,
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
    expect(strip).toEqual({ count: 5, people: [], started: 0 });
  });

  it("hides the weekly starts below 3", () => {
    expect(buildLearningStrip({ total: 5, started: 2, candidates: [] })?.started).toBe(0);
    expect(buildLearningStrip({ total: 5, started: 3, candidates: [] })?.started).toBe(3);
  });

  it("writes one short sentence", () => {
    expect(learningStripText({ count: 12, started: 0 })).toBe("12 members were here this week");
    expect(learningStripText({ count: 12, started: 5 })).toBe(
      "12 members were here this week, and 5 of them started the course"
    );
    expect(learningStripText({ count: 5, started: 5 })).toBe("5 students started this course this week");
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

describe("milestones", () => {
  it("fires once, on the lecture that takes the member past the mark", () => {
    const hits = Array.from({ length: 10 }, (_, i) => crossedMilestone(i + 1, 10));
    expect(hits).toEqual([null, null, 25, null, 50, null, null, null, null, null]);
  });

  it("names the higher mark when one lecture passes both", () => {
    expect(crossedMilestone(1, 2)).toBe(50);
    expect(crossedMilestone(1, 0)).toBeNull();
  });

  it("says how far the member is", () => {
    expect(milestoneMessage(50)).toBe("You are halfway through.");
    expect(courseShareText({ name: "Asha", courseTitle: "CS50x", lectureNumber: 5, milestone: 50 })).toBe(
      "Asha is halfway through CS50x on CampusLoop"
    );
    expect(courseShareText({ name: "", courseTitle: "CS50x", milestone: 25 })).toBe(
      "I am a quarter of the way through CS50x on CampusLoop"
    );
  });

  it("puts the milestone in the link next to the lecture", () => {
    const link = (courseComplete: boolean) =>
      courseShareUrl("https://campusloop.space", "cs50x", { username: "asha", lectureNumber: 5, milestone: 50, courseComplete });
    expect(link(false)).toBe("https://campusloop.space/courses/cs50x?by=asha&l=5&m=50");
    expect(link(true)).toBe("https://campusloop.space/courses/cs50x?by=asha&l=all");
  });

  it("only accepts known milestones", () => {
    expect([parseShareMilestone("25"), parseShareMilestone("50")]).toEqual([25, 50]);
    expect([parseShareMilestone("75"), parseShareMilestone("050"), parseShareMilestone(undefined)]).toEqual([null, null, null]);
  });
});

describe("verifiedShareText", () => {
  const text = (over: Partial<Parameters<typeof verifiedShareText>[0]>) =>
    verifiedShareText({
      name: "Asha",
      courseTitle: "CS50x",
      lecturesCount: 10,
      doneCount: 5,
      courseComplete: false,
      lecture: null,
      lectureDone: true,
      milestone: null,
      ...over,
    });

  it("shows a milestone the member has reached", () => {
    expect(text({ lecture: 5, milestone: 50 })).toBe("Asha is halfway through CS50x on CampusLoop");
    expect(text({ milestone: 25 })).toBe("Asha is a quarter of the way through CS50x on CampusLoop");
  });

  it("never shows one they have not reached", () => {
    expect(text({ doneCount: 4, milestone: 50 })).toBeNull();
    expect(text({ doneCount: 4, milestone: 50, lecture: 4 })).toBe("Asha finished lecture 4 of CS50x on CampusLoop");
    expect(text({ doneCount: 0, milestone: 25, lecture: 3, lectureDone: false })).toBeNull();
  });

  it("never names a lecture they have not finished", () => {
    expect(text({ lecture: 9, lectureDone: false })).toBeNull();
  });

  it("keeps old links working", () => {
    expect(text({ doneCount: 1, lecture: 3 })).toBe("Asha finished lecture 3 of CS50x on CampusLoop");
    expect(text({ lecture: "all" })).toBeNull();
    expect(text({ lecture: "all", courseComplete: true })).toBe("Asha finished CS50x on CampusLoop");
  });
});

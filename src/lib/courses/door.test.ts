import { describe, expect, it } from "vitest";
import { courseDoor, guestGate, resumeLecture } from "./door";

const lectures = [
  { id: "a", isPreview: true },
  { id: "b", isPreview: true },
  { id: "c", isPreview: false },
  { id: "d", isPreview: false },
];
const nobody = { enrolled: false, lastLectureId: null, completedIds: [] };

describe("courseDoor", () => {
  it("lets a guest watch the first free lecture, with joining as the second choice", () => {
    const door = courseDoor({ slug: "maths", lectures, viewer: nobody, signedIn: false });
    expect(door.primary).toEqual({ href: "/learn/maths/a", label: "Watch lecture 1" });
    expect(door.joinHref).toBe("/sign-up?returnTo=%2Flearn%2Fmaths%2Fa");
    expect(door.freeLectures).toBe(2);
  });

  it("names the right lecture when the free one is not the first", () => {
    const door = courseDoor({
      slug: "maths",
      lectures: [{ id: "x", isPreview: false }, ...lectures.slice(1)],
      viewer: nobody,
      signedIn: false,
    });
    expect(door.primary).toEqual({ href: "/learn/maths/b", label: "Watch lecture 2" });
  });

  it("sends a guest to sign up, then to lecture 1, when nothing is free", () => {
    const door = courseDoor({ slug: "maths", lectures: lectures.slice(2), viewer: nobody, signedIn: false });
    expect(door.primary).toEqual({ href: "/sign-up?returnTo=%2Flearn%2Fmaths%2Fc", label: "Join for free" });
    expect(door.joinHref).toBeNull();
  });

  it("opens lecture 1 for a member who has not joined", () => {
    const door = courseDoor({ slug: "maths", lectures, viewer: nobody, signedIn: true });
    expect(door.primary).toEqual({ href: "/learn/maths/a", label: "Join for free" });
  });

  it("resumes the lecture a learner left open", () => {
    const door = courseDoor({
      slug: "maths",
      lectures,
      viewer: { enrolled: true, lastLectureId: "c", completedIds: ["a"] },
      signedIn: true,
    });
    expect(door.primary).toEqual({ href: "/learn/maths/c", label: "Continue" });
    expect(door.doneCount).toBe(1);
  });

  it("moves on to the next unwatched lecture when the last one is finished", () => {
    const viewer = { enrolled: true, lastLectureId: "b", completedIds: ["a", "b"] };
    expect(courseDoor({ slug: "maths", lectures, viewer, signedIn: true }).primary.href).toBe("/learn/maths/c");
  });

  it("goes back for a skipped lecture, and stays on the last one when all are done", () => {
    const skipped = { enrolled: true, lastLectureId: "d", completedIds: ["a", "c", "d"] };
    expect(courseDoor({ slug: "maths", lectures, viewer: skipped, signedIn: true }).primary.href).toBe("/learn/maths/b");
    const all = { enrolled: true, lastLectureId: "d", completedIds: ["a", "b", "c", "d"] };
    expect(courseDoor({ slug: "maths", lectures, viewer: all, signedIn: true }).primary.href).toBe("/learn/maths/d");
  });

  it("ignores progress on lectures that were removed from the course", () => {
    const viewer = { enrolled: true, lastLectureId: "gone", completedIds: ["gone", "a"] };
    const door = courseDoor({ slug: "maths", lectures, viewer, signedIn: true });
    expect(door.doneCount).toBe(1);
    expect(door.primary.href).toBe("/learn/maths/b");
  });

  it("does not break on a course without lectures", () => {
    expect(courseDoor({ slug: "maths", lectures: [], viewer: nobody, signedIn: false }).primary.href).toBe("/courses/maths");
  });
});

describe("guestGate", () => {
  it("asks a guest to join when the next lecture is not free", () => {
    expect(guestGate("maths", lectures[2], false)).toBe("/sign-up?returnTo=%2Flearn%2Fmaths%2Fc");
  });
  it("lets free lectures, members and the last lecture through", () => {
    expect(guestGate("maths", lectures[1], false)).toBeNull();
    expect(guestGate("maths", lectures[2], true)).toBeNull();
    expect(guestGate("maths", undefined, false)).toBeNull();
  });
});

describe("resumeLecture", () => {
  it("stays on the opened lecture while it is unfinished", () => {
    expect(resumeLecture(lectures, new Set(["a"]), "b")?.id).toBe("b");
  });

  it("moves on once it is finished, and comes back for a skipped one at the end", () => {
    expect(resumeLecture(lectures, new Set(["a", "b"]), "b")?.id).toBe("c");
    expect(resumeLecture(lectures, new Set(["a", "c", "d"]), "d")?.id).toBe("b");
  });

  it("keeps the last lecture when the whole course is done", () => {
    expect(resumeLecture(lectures, new Set(["a", "b", "c", "d"]), "d")?.id).toBe("d");
  });
});

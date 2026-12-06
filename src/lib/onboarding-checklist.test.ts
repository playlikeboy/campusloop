import { describe, expect, it } from "vitest";
import { type ChecklistFacts, deriveChecklist, parseStoredChecklist } from "./onboarding-checklist";

const now = new Date("2026-12-06T12:00:00Z");
const daysAgo = (d: number) => new Date(now.getTime() - d * 86_400_000);
const none: ChecklistFacts = { lecturesStarted: 0, follows: 0, welcomeComments: 0, posts: 0, pushDevices: 0 };
const all: ChecklistFacts = { lecturesStarted: 1, follows: 3, welcomeComments: 1, posts: 1, pushDevices: 1, invites: 1 };

describe("checklist steps", () => {
  it("derives each step from real data", () => {
    const state = deriveChecklist({
      facts: { ...none, lecturesStarted: 2, follows: 1, pushDevices: 1 },
      stored: {},
      joinedAt: daysAgo(1),
      now,
    });
    expect(Object.fromEntries(state.steps.map((s) => [s.id, s.done]))).toEqual({
      lecture: true,
      follow: false,
      sayHi: false,
      post: false,
      invite: false,
      notifications: true,
    });
    expect(state.doneCount).toBe(2);
    expect(state.steps.find((s) => s.id === "follow")?.progress).toBe("1 of 3");
    expect(state.show).toBe(true);
  });

  it("needs 3 follows", () => {
    expect(deriveChecklist({ facts: { ...none, follows: 2 }, stored: {}, joinedAt: daysAgo(1), now }).steps[1].done).toBe(false);
    expect(deriveChecklist({ facts: { ...none, follows: 3 }, stored: {}, joinedAt: daysAgo(1), now }).steps[1].done).toBe(true);
  });

  it("shows only to members who joined less than 14 days ago", () => {
    expect(deriveChecklist({ facts: none, stored: {}, joinedAt: daysAgo(13), now }).show).toBe(true);
    expect(deriveChecklist({ facts: none, stored: {}, joinedAt: daysAgo(15), now }).show).toBe(false);
    expect(deriveChecklist({ facts: none, stored: {}, joinedAt: null, now }).show).toBe(false);
  });

  it("hides when dismissed or when every step is done", () => {
    expect(deriveChecklist({ facts: none, stored: { dismissed: true }, joinedAt: daysAgo(1), now }).show).toBe(false);
    expect(deriveChecklist({ facts: all, stored: {}, joinedAt: daysAgo(1), now }).show).toBe(false);
  });

  it("awards points once, only to new members", () => {
    expect(deriveChecklist({ facts: all, stored: {}, joinedAt: daysAgo(1), now }).shouldAward).toBe(true);
    expect(
      deriveChecklist({ facts: all, stored: { completedAt: now.toISOString() }, joinedAt: daysAgo(1), now }).shouldAward
    ).toBe(false);
    expect(deriveChecklist({ facts: all, stored: {}, joinedAt: daysAgo(30), now }).shouldAward).toBe(false);
    expect(deriveChecklist({ facts: { ...all, posts: 0 }, stored: {}, joinedAt: daysAgo(1), now }).shouldAward).toBe(false);
  });

  it("ticks Invite your class when the link was sent or a friend joined", () => {
    const step = (facts: ChecklistFacts, stored = {}) =>
      deriveChecklist({ facts, stored, joinedAt: daysAgo(1), now }).steps.find((s) => s.id === "invite")?.done;
    expect(step(none)).toBe(false);
    expect(step(none, { invitedAt: "2026-12-05T10:00:00Z" })).toBe(true);
    expect(step({ ...none, invites: 1 })).toBe(true);
    expect(parseStoredChecklist({ invitedAt: "2026-12-05" }).invitedAt).toBe("2026-12-05");
  });

  it("reads only known stored fields", () => {
    expect(parseStoredChecklist(null)).toEqual({});
    expect(parseStoredChecklist({ dismissed: "yes", completedAt: 5 })).toEqual({ dismissed: false, completedAt: null });
    expect(parseStoredChecklist({ dismissed: true, completedAt: "2026-12-01" })).toEqual({
      dismissed: true,
      completedAt: "2026-12-01",
    });
  });
});

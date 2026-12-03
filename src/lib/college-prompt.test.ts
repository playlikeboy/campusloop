import { describe, expect, it } from "vitest";
import {
  COLLEGE_PROMPT_DISMISS_MS,
  collegeDisplayName,
  isCollegePromptDismissed,
  needsCollegePrompt,
} from "./college-prompt";

describe("needsCollegePrompt", () => {
  it("skips signed-out visitors", () => {
    expect(needsCollegePrompt(null)).toBe(false);
    expect(needsCollegePrompt(undefined)).toBe(false);
  });

  it("asks members with no institution", () => {
    expect(needsCollegePrompt({ institutionId: null })).toBe(true);
    expect(needsCollegePrompt({})).toBe(true);
  });

  it("asks members in the placeholder hub", () => {
    expect(needsCollegePrompt({ institutionId: "hub-uuid", institution: { slug: "viewer-hub" } })).toBe(true);
    expect(needsCollegePrompt({ institutionId: "viewer-hub" })).toBe(true);
  });

  it("leaves members with a real college alone", () => {
    expect(needsCollegePrompt({ institutionId: "inst_1", institution: { slug: "bitmesra" } })).toBe(false);
    expect(needsCollegePrompt({ institutionId: "inst_1", institution: null })).toBe(false);
  });
});

describe("isCollegePromptDismissed", () => {
  const now = 1_800_000_000_000;

  it("is not dismissed without a timestamp", () => {
    expect(isCollegePromptDismissed(null, now)).toBe(false);
    expect(isCollegePromptDismissed(undefined, now)).toBe(false);
    expect(isCollegePromptDismissed("", now)).toBe(false);
    expect(isCollegePromptDismissed("garbage", now)).toBe(false);
  });

  it("stays dismissed inside 14 days", () => {
    expect(isCollegePromptDismissed(now - 1000, now)).toBe(true);
    expect(isCollegePromptDismissed(String(now - COLLEGE_PROMPT_DISMISS_MS + 1), now)).toBe(true);
  });

  it("shows again after 14 days", () => {
    expect(isCollegePromptDismissed(now - COLLEGE_PROMPT_DISMISS_MS, now)).toBe(false);
    expect(isCollegePromptDismissed(now - COLLEGE_PROMPT_DISMISS_MS * 2, now)).toBe(false);
  });

  it("ignores timestamps from the future", () => {
    expect(isCollegePromptDismissed(now + 60_000, now)).toBe(false);
  });
});

describe("collegeDisplayName", () => {
  it("keeps short names whole", () => {
    expect(collegeDisplayName("Birla Institute of Technology, Mesra")).toBe("Birla Institute of Technology, Mesra");
  });

  it("cuts long names at the first comma", () => {
    expect(
      collegeDisplayName("Indian Institute of Technology, Hauz Khas, New Delhi, National Capital Territory")
    ).toBe("Indian Institute of Technology");
  });
});

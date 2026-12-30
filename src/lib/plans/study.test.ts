import { describe, expect, it } from "vitest";
import { activePlan, hasPerk } from "./catalog";
import { aiStudyDailyCap } from "@/server/plans/perks";
import { buildStudyText, isStudyKind, isStudySource, MAX_STUDY_TEXT, studySystemPrompt } from "./study";
import { getProfileTheme, isProfileThemeKey, PROFILE_THEMES } from "./themes";

const future = new Date(Date.now() + 86_400_000);
const past = new Date(Date.now() - 86_400_000);

describe("AI study tools", () => {
  it("validates kind and source", () => {
    expect(isStudyKind("summary")).toBe(true);
    expect(isStudyKind("essay")).toBe(false);
    expect(isStudySource("note")).toBe(true);
    expect(isStudySource("post")).toBe(false);
  });

  it("builds text without markdown link noise and caps it", () => {
    expect(buildStudyText(["A", null, "see [docs](https://x.y) ![img](a.png)"])).toBe("A\n\nsee docs");
    expect(buildStudyText(["x".repeat(5000)])).toHaveLength(MAX_STUDY_TEXT);
  });

  it("prompts ask for the strict JSON reply and no headings", () => {
    for (const kind of ["summary", "quiz"] as const) {
      const p = studySystemPrompt(kind);
      expect(p).toContain('"skip": false');
      expect(p).toContain("no markdown headings");
    }
  });

  it("only Pro gets study runs", () => {
    expect(aiStudyDailyCap({ plan: "PRO", planExpiresAt: future })).toBeGreaterThan(0);
    expect(aiStudyDailyCap({ plan: "PLUS", planExpiresAt: future })).toBe(0);
    expect(aiStudyDailyCap({ plan: "PRO", planExpiresAt: past })).toBe(0);
  });
});

describe("flair, themes, insights and certificate gates", () => {
  it("flair shows only for an active pass", () => {
    expect(activePlan({ plan: "PLUS", planExpiresAt: future })).toBe("PLUS");
    expect(activePlan({ plan: "PLUS", planExpiresAt: past })).toBe("FREE");
    expect(activePlan({ plan: "PRO", planExpiresAt: null })).toBe("FREE");
  });

  it("themes need Plus; insights and certificate downloads need Pro", () => {
    const plus = { plan: "PLUS", planExpiresAt: future };
    const pro = { plan: "PRO", planExpiresAt: future };
    expect(hasPerk(plus, "profile_themes")).toBe(true);
    expect(hasPerk(plus, "profile_insights")).toBe(false);
    expect(hasPerk(pro, "profile_insights")).toBe(true);
    expect(hasPerk(plus, "certificate_download")).toBe(false);
    expect(hasPerk(pro, "certificate_download")).toBe(true);
    expect(hasPerk(pro, "priority_support")).toBe(true);
  });

  it("has six token-only themes", () => {
    expect(PROFILE_THEMES).toHaveLength(6);
    for (const t of PROFILE_THEMES) {
      expect(t.accent).toMatch(/^var\(--[a-z-]+\)$/);
      expect(isProfileThemeKey(t.key)).toBe(true);
    }
    expect(getProfileTheme("nope")).toBeNull();
  });
});

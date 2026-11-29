import { describe, expect, it } from "vitest";
import {
  buildCharacterAvatarUrl,
  CHARACTER_AVATAR_GROUPS,
  defaultCharacterAvatarUrl,
  isCharacterAvatarUrl,
  isPlaceholderAvatarUrl,
  listCharacterAvatars,
} from "./characters";

describe("buildCharacterAvatarUrl", () => {
  it("builds a DiceBear 9.x SVG URL with an encoded seed", () => {
    const url = buildCharacterAvatarUrl("notionists", "Mango & Co");
    expect(url.startsWith("https://api.dicebear.com/9.x/notionists/svg?seed=Mango%20%26%20Co&")).toBe(true);
  });

  it("falls back to a seed when given a blank one, and caps long seeds", () => {
    expect(new URL(buildCharacterAvatarUrl("thumbs", "   ")).searchParams.get("seed")).toBe("student");
    expect(new URL(buildCharacterAvatarUrl("thumbs", "x".repeat(200))).searchParams.get("seed")).toHaveLength(64);
  });
});

describe("listCharacterAvatars", () => {
  it("gives 36 distinct starter avatars across the three groups", () => {
    const all = CHARACTER_AVATAR_GROUPS.flatMap((g) => listCharacterAvatars(g.id));
    expect(all).toHaveLength(36);
    expect(new Set(all.map((a) => a.url)).size).toBe(36);
    expect(new Set(all.map((a) => a.label)).size).toBe(36);
  });

  it("is stable, and Shuffle pages differ from the starter page", () => {
    expect(listCharacterAvatars("people", 0)).toEqual(listCharacterAvatars("people", 0));
    const first = new Set(listCharacterAvatars("abstract", 0).map((a) => a.url));
    const second = listCharacterAvatars("abstract", 1);
    expect(second.some((a) => first.has(a.url))).toBe(false);
    expect(listCharacterAvatars("abstract", 1)).toEqual(second);
  });

  it("only produces URLs the allowlist accepts", () => {
    for (const group of CHARACTER_AVATAR_GROUPS) {
      for (const page of [0, 1, 7]) {
        for (const avatar of listCharacterAvatars(group.id, page)) {
          expect(isCharacterAvatarUrl(avatar.url)).toBe(true);
        }
      }
    }
  });
});

describe("defaultCharacterAvatarUrl", () => {
  it("is deterministic per username and always a starter People avatar", () => {
    const starters = listCharacterAvatars("people").map((a) => a.url);
    expect(defaultCharacterAvatarUrl("aarav_sharma")).toBe(defaultCharacterAvatarUrl(" Aarav_Sharma "));
    expect(starters).toContain(defaultCharacterAvatarUrl("aarav_sharma"));
    expect(starters).toContain(defaultCharacterAvatarUrl(null));
    expect(starters).toContain(defaultCharacterAvatarUrl(""));
  });
});

describe("isCharacterAvatarUrl", () => {
  it.each([
    ["", "empty"],
    ["not a url", "garbage"],
    ["http://api.dicebear.com/9.x/notionists/svg?seed=a", "http"],
    ["https://api.dicebear.com.evil.example/9.x/notionists/svg?seed=a", "look-alike host"],
    ["https://evil.example/9.x/notionists/svg?seed=a", "other host"],
    ["https://user@api.dicebear.com/9.x/notionists/svg?seed=a", "credentials"],
    ["https://api.dicebear.com:8443/9.x/notionists/svg?seed=a", "port"],
    ["https://api.dicebear.com/9.x/adventurer/svg?seed=a", "style not on the list"],
    ["https://api.dicebear.com/7.x/notionists/svg?seed=a", "other API version"],
    ["https://api.dicebear.com/9.x/notionists/png?seed=a", "other format"],
    ["https://api.dicebear.com/9.x/notionists/svg/extra?seed=a", "extra path"],
    ["https://api.dicebear.com/9.x/notionists/svg", "no seed"],
    ["https://api.dicebear.com/9.x/notionists/svg?seed=a&size=4000", "extra parameter"],
    ["https://api.dicebear.com/9.x/notionists/svg?seed=a&backgroundColor=red", "bad backdrop"],
    [`https://api.dicebear.com/9.x/notionists/svg?seed=${"a".repeat(65)}`, "seed too long"],
  ])("rejects %s (%s)", (url) => {
    expect(isCharacterAvatarUrl(url)).toBe(false);
  });

  it("rejects null and undefined", () => {
    expect(isCharacterAvatarUrl(null)).toBe(false);
    expect(isCharacterAvatarUrl(undefined)).toBe(false);
  });

  it("accepts a listed style with or without a backdrop", () => {
    expect(isCharacterAvatarUrl("https://api.dicebear.com/9.x/shapes/svg?seed=Mango")).toBe(true);
    expect(isCharacterAvatarUrl("https://api.dicebear.com/9.x/shapes/svg?seed=Mango&backgroundColor=b6e3f4,c0aede")).toBe(
      true
    );
  });
});

describe("isPlaceholderAvatarUrl", () => {
  it("treats no picture and the old initials tile as placeholders", () => {
    expect(isPlaceholderAvatarUrl("")).toBe(true);
    expect(isPlaceholderAvatarUrl(null)).toBe(true);
    expect(isPlaceholderAvatarUrl("https://api.dicebear.com/7.x/initials/svg?seed=aarav")).toBe(true);
  });

  it("keeps real photos and chosen avatars", () => {
    expect(isPlaceholderAvatarUrl("https://i.ibb.co/abc/me.jpg")).toBe(false);
    expect(isPlaceholderAvatarUrl("https://api.dicebear.com/7.x/adventurer/svg?seed=aarav")).toBe(false);
    expect(isPlaceholderAvatarUrl(defaultCharacterAvatarUrl("aarav"))).toBe(false);
  });
});

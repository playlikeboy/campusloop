import { describe, expect, it } from "vitest";
import {
  internalPath,
  isSafeHref,
  linkLabel,
  parseRichTextBlocks,
  richTextToPlain,
  stripInlineMarkdown,
  splitTrailingPunctuation,
} from "@/lib/rich-text-blocks";

const RELEASE_POST =
  "**What's new on CampusLoop**\n\n- **Winter Lights season** starts 1 Dec: snow and challenges https://campusloop.space/play/season\n- 1,400 free games\n- Avatar picker";

describe("parseRichTextBlocks", () => {
  it("splits a release post into a paragraph and a bullet list", () => {
    expect(parseRichTextBlocks(RELEASE_POST)).toEqual([
      { type: "paragraph", text: "**What's new on CampusLoop**" },
      {
        type: "list",
        ordered: false,
        items: [
          "**Winter Lights season** starts 1 Dec: snow and challenges https://campusloop.space/play/season",
          "1,400 free games",
          "Avatar picker",
        ],
      },
    ]);
  });

  it("keeps single line breaks inside a paragraph", () => {
    expect(parseRichTextBlocks("line one\nline two\n\nnext")).toEqual([
      { type: "paragraph", text: "line one\nline two" },
      { type: "paragraph", text: "next" },
    ]);
  });

  it("reads ordered lists, * bullets and • bullets", () => {
    expect(parseRichTextBlocks("1. a\n2) b")).toEqual([{ type: "list", ordered: true, items: ["a", "b"] }]);
    expect(parseRichTextBlocks("* a\n• b")).toEqual([{ type: "list", ordered: false, items: ["a", "b"] }]);
  });

  it("does not treat bold, hashtags or a lone dash as list or heading", () => {
    expect(parseRichTextBlocks("**bold** start")).toEqual([{ type: "paragraph", text: "**bold** start" }]);
    expect(parseRichTextBlocks("#exams are close")).toEqual([{ type: "paragraph", text: "#exams are close" }]);
    expect(parseRichTextBlocks("-\n-5 degrees")).toEqual([{ type: "paragraph", text: "-\n-5 degrees" }]);
  });

  it("reads headings and ends a list at a plain line", () => {
    expect(parseRichTextBlocks("# Title\n- a\nafter")).toEqual([
      { type: "heading", text: "Title" },
      { type: "list", ordered: false, items: ["a"] },
      { type: "paragraph", text: "after" },
    ]);
  });

  it("joins an indented continuation line into the list item", () => {
    expect(parseRichTextBlocks("- first\n  continues")).toEqual([
      { type: "list", ordered: false, items: ["first continues"] },
    ]);
  });

  it("returns no blocks for empty text", () => {
    expect(parseRichTextBlocks("\n \n")).toEqual([]);
  });
});

describe("internalPath", () => {
  it("maps same-site URLs and relative paths to a path", () => {
    expect(internalPath("https://campusloop.space/play/season")).toBe("/play/season");
    expect(internalPath("https://www.campusloop.space/games?x=1#top")).toBe("/games?x=1#top");
    expect(internalPath("https://campusloop.space")).toBe("/");
    expect(internalPath("/events")).toBe("/events");
  });

  it("rejects other hosts, protocol-relative and script URLs", () => {
    expect(internalPath("https://evil.com/play")).toBeNull();
    expect(internalPath("https://campusloop.space.evil.com/")).toBeNull();
    expect(internalPath("//evil.com/x")).toBeNull();
    expect(internalPath("/\\evil.com")).toBeNull();
    expect(internalPath("javascript:alert(1)")).toBeNull();
  });
});

describe("isSafeHref", () => {
  it("allows http(s) and relative paths only", () => {
    expect(isSafeHref("https://example.com/a")).toBe(true);
    expect(isSafeHref("/post/1")).toBe(true);
    expect(isSafeHref("javascript:alert(1)")).toBe(false);
    expect(isSafeHref("data:text/html,hi")).toBe(false);
    expect(isSafeHref("//evil.com")).toBe(false);
  });
});

describe("linkLabel", () => {
  it("shows the path for same-site links", () => {
    expect(linkLabel("https://campusloop.space/play/season")).toBe("/play/season");
    expect(linkLabel("https://campusloop.space/")).toBe("campusloop.space");
  });

  it("drops protocol and www for other links and cuts long ones", () => {
    expect(linkLabel("https://www.example.com/docs/")).toBe("example.com/docs");
    const long = linkLabel(`https://example.com/${"a".repeat(80)}`);
    expect(long).toHaveLength(40);
    expect(long.endsWith("…")).toBe(true);
  });
});

describe("splitTrailingPunctuation", () => {
  it("keeps sentence punctuation out of the URL", () => {
    expect(splitTrailingPunctuation("https://a.com/x.")).toEqual({ url: "https://a.com/x", trailing: "." });
    expect(splitTrailingPunctuation("https://a.com/x),")).toEqual({ url: "https://a.com/x", trailing: ")," });
  });

  it("keeps a balanced closing paren", () => {
    expect(splitTrailingPunctuation("https://en.wikipedia.org/wiki/A_(b)")).toEqual({
      url: "https://en.wikipedia.org/wiki/A_(b)",
      trailing: "",
    });
  });
});

describe("richTextToPlain", () => {
  it("drops markdown syntax but keeps structure", () => {
    expect(richTextToPlain(RELEASE_POST)).toBe(
      "What's new on CampusLoop\n• Winter Lights season starts 1 Dec: snow and challenges https://campusloop.space/play/season\n• 1,400 free games\n• Avatar picker"
    );
  });

  it("keeps link targets next to their label", () => {
    expect(richTextToPlain("see [the games](/games)")).toBe("see the games (/games)");
  });

  it("handles empty input", () => {
    expect(richTextToPlain(null)).toBe("");
  });
});

describe("stripInlineMarkdown", () => {
  it("removes bold markers from a headline", () => {
    expect(stripInlineMarkdown("**What's new on CampusLoop**")).toBe("What's new on CampusLoop");
    expect(stripInlineMarkdown("2 * 3 = 6")).toBe("2 * 3 = 6");
  });
});

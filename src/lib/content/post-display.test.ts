import { describe, expect, it } from "vitest";
import {
  botName,
  getBroadcast,
  getDisplayContent,
  getHashtags,
  getPostCta,
  getPostScale,
  hasPostVideo,
  isBotPseudonym,
} from "./post-display";

describe("bot pseudonyms", () => {
  it("tells a bot from an anonymous student", () => {
    expect(isBotPseudonym("\u{1F916} Exam Helper")).toBe(true);
    expect(isBotPseudonym("CampusBot")).toBe(true);
    expect(isBotPseudonym("quiet_owl")).toBe(false);
    expect(isBotPseudonym(null)).toBe(false);
  });

  it("strips the robot from the name", () => {
    expect(botName("\u{1F916} Exam Helper")).toBe("Exam Helper");
    expect(botName("\u{1F916}")).toBe("Bot");
  });
});

describe("getBroadcast", () => {
  const staff = { role: "ADMIN", username: "someone" };

  it("returns null for a normal post", () => {
    expect(getBroadcast("Need a flatmate", staff)).toBeNull();
    expect(getBroadcast(null, staff)).toBeNull();
  });

  it("does not believe a member who types the marker", () => {
    expect(getBroadcast("[URGENT NOTICE] Pay here", { role: "STUDENT", username: "someone" })).toBeNull();
    expect(getBroadcast("[URGENT NOTICE] Pay here", null)).toBeNull();
    expect(getBroadcast("[INFO] Hello", { role: "STUDENT", username: "campusloop" })).not.toBeNull();
  });

  it("reads the priority from the marker and strips it from the title", () => {
    expect(getBroadcast("[URGENT NOTICE] Gate 2 is shut", staff)).toEqual({ priority: "URGENT", title: "Gate 2 is shut" });
    expect(getBroadcast("[CAMPUS ALERT] Water cut", staff)).toEqual({ priority: "WARNING", title: "Water cut" });
    expect(getBroadcast("[INFO] Library hours", staff)).toEqual({ priority: "INFO", title: "Library hours" });
    expect(getBroadcast("[OFFICIAL ANNOUNCEMENT] Fest dates", staff)).toEqual({
      priority: "ANNOUNCEMENT",
      title: "Fest dates",
    });
  });
});

describe("getHashtags", () => {
  it("lists each tag once, in order", () => {
    expect(getHashtags("go #fest now #hostel-7 #fest")).toEqual(["fest", "hostel-7"]);
    expect(getHashtags(undefined)).toEqual([]);
  });
});

describe("getPostCta", () => {
  it("finds the action link of a notice", () => {
    expect(getPostCta("Read this\n👉 [Open form](https://example.com/f)")).toEqual({
      label: "Open form",
      url: "https://example.com/f",
    });
    expect(getPostCta("👉 [Events](/events)")).toEqual({ label: "Events", url: "/events" });
  });

  it("returns null without one", () => {
    expect(getPostCta("👉 see below")).toBeNull();
    expect(getPostCta(null)).toBeNull();
  });
});

describe("getDisplayContent", () => {
  it("drops the trailing hashtag block but keeps tags inside a sentence", () => {
    expect(getDisplayContent({ body: "The #fest was loud\n\n#campus #music" })).toBe("The #fest was loud");
  });

  it("shows a repeated image once", () => {
    const image = "![a](https://cdn.example.com/a.png)";
    expect(getDisplayContent({ body: `${image}\n${image}` })).toBe(image);
  });

  it("removes media the card renders by itself", () => {
    const body = "Look ![v](https://cdn.example.com/v.png) https://v.redd.it/abc123";
    expect(getDisplayContent({ body, externalPost: { contentType: "VIDEO", media: [] } })).toBe("Look");
    expect(
      getDisplayContent({ body: "Two ![v](https://cdn.example.com/v.png)", externalPost: { contentType: "GALLERY" } })
    ).toBe("Two");
  });

  it("removes the action link only from official notices", () => {
    const body = "Fill it in\n👉 [Form](https://example.com/f)";
    expect(getDisplayContent({ title: "[INFO] Form", body, isNotice: true })).toBe("Fill it in");
    expect(getDisplayContent({ title: "[INFO] Form", body })).toContain("[Form]");
  });

  it("handles an empty body", () => {
    expect(getDisplayContent({ body: null })).toBe("");
  });
});

describe("hasPostVideo", () => {
  it("is true when the imported post carries a video", () => {
    expect(hasPostVideo({ externalPost: { contentType: "VIDEO" } })).toBe(true);
    expect(hasPostVideo({ externalPost: { contentType: "GALLERY", media: [{ mediaType: "VIDEO" }] } })).toBe(true);
    expect(hasPostVideo({ body: "just text" })).toBe(false);
  });
});

describe("getPostScale", () => {
  it("sets a short plain post larger", () => {
    expect(getPostScale("who else is still awake")).toBe("loud");
  });

  it("keeps reading size for titles, long text, links, images and lists", () => {
    expect(getPostScale("short", "A title")).toBe("reading");
    expect(getPostScale("a".repeat(91))).toBe("reading");
    expect(getPostScale("see https://example.com")).toBe("reading");
    expect(getPostScale("![a](https://cdn.example.com/a.png)")).toBe("reading");
    expect(getPostScale("- one\n- two")).toBe("reading");
    expect(getPostScale("1\n2\n3\n4")).toBe("reading");
    expect(getPostScale("")).toBe("reading");
  });
});

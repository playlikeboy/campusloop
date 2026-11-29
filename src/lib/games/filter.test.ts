import { describe, expect, it } from "vitest";
import {
  blockReason,
  clampSentence,
  cleanFeedText,
  cleanTags,
  embedKey,
  gameEmbedUrl,
  gameSlug,
  gameThumbUrl,
  isCleanTitle,
  mapCategory,
  tidyTitle,
  titleKey,
} from "./filter";

const KEY = "ycjav2wwbxdd1zu7oo6x73tmlrzgyt3q";

describe("cleanFeedText", () => {
  it("decodes real entities and the ones that lost their & and ;", () => {
    expect(cleanFeedText("It&rsquo;s fun &amp; fast")).toBe("It's fun & fast");
    expect(cleanFeedText("WASD mdash Move Space mdash Jump")).toBe("WASD - Move Space - Jump");
    expect(cleanFeedText("Cats amp dogs")).toBe("Cats & dogs");
  });

  it("removes links, tags and emoji", () => {
    expect(cleanFeedText("Play <b>now</b> at <a href='https://x.example/'>this site</a> https://x.example/a 🎮")).toBe(
      "Play now at"
    );
  });

  it("collapses white space and handles empty input", () => {
    expect(cleanFeedText("  a \n\t b  ")).toBe("a b");
    expect(cleanFeedText(null)).toBe("");
  });
});

describe("clampSentence", () => {
  it("leaves short text alone and prefers a sentence end", () => {
    expect(clampSentence("Short.", 20)).toBe("Short.");
    const text = "First sentence is here. Second sentence is much longer than the room we have.";
    expect(clampSentence(text, 30)).toBe("First sentence is here.");
    expect(clampSentence("word ".repeat(30).trim(), 31).length).toBeLessThanOrEqual(31);
  });
});

describe("gameSlug and titleKey", () => {
  it("builds URL-safe slugs", () => {
    expect(gameSlug("Slime Jump: Crown Quest")).toBe("slime-jump-crown-quest");
    expect(gameSlug("Cats & Dogs 3D!")).toBe("cats-and-dogs-3d");
    expect(gameSlug("Don't Fall")).toBe("dont-fall");
  });

  it("treats punctuation and case variants as the same title", () => {
    expect(titleKey("Car Parking 3D!")).toBe(titleKey("car parking 3d"));
  });
});

describe("blockReason", () => {
  it("drops adult, gambling and gory entries", () => {
    expect(blockReason("Sexy Dress Up", "", "")).toBe("adult");
    expect(blockReason("Lucky Slots", "", "")).toBe("gambling");
    expect(blockReason("Fun Cards", "Casino, Cards", "")).toBe("gambling");
    expect(blockReason("Arena", "", "A bloody fight to the end")).toBe("violence");
  });

  it("drops knock-offs that use a famous name in the title, tags or description", () => {
    expect(blockReason("Super Mario Run 3", "", "")).toBe("trademark");
    expect(blockReason("Block World", "minecraft, craft", "")).toBe("trademark");
    expect(blockReason("Pumpkin Farm", "", "An obby adventure like Roblox")).toBe("trademark");
    expect(blockReason("Subway Surfer City", "", "")).toBe("trademark");
  });

  it("keeps ordinary games, including words that only contain a blocked word", () => {
    expect(blockReason("Mini Soccer 3D", "Football, Sports", "Score goals against the computer.")).toBeNull();
    expect(blockReason("Alphabet Soup", "Word", "Better words score more.")).toBeNull();
    expect(blockReason("Skill Shot", "Basketball", "Kills time? No, it builds skills.")).toBe("violence");
    expect(blockReason("Skillful Shot", "Basketball", "Build your skills.")).toBeNull();
  });
});

describe("isCleanTitle and tidyTitle", () => {
  it("rejects keyword lists and odd characters", () => {
    expect(isCleanTitle("Pyramid Builders")).toBe(true);
    expect(isCleanTitle("City Bus Simulator Driving Games")).toBe(false);
    expect(isCleanTitle("Extreme Impossible Tracks Stunt Car Racing 3D")).toBe(false);
    expect(isCleanTitle("猫 Game")).toBe(false);
    expect(isCleanTitle("3D")).toBe(false);
  });

  it("fixes shouting titles only", () => {
    expect(tidyTitle("RALLY ART")).toBe("Rally Art");
    expect(tidyTitle("DRAW RIDER 3D")).toBe("Draw Rider 3D");
    expect(tidyTitle("TideRoll: Block Puzzle")).toBe("TideRoll: Block Puzzle");
  });
});

describe("cleanTags", () => {
  it("keeps real tags, drops feed noise, and stops at five", () => {
    expect(cleanTags("3D, Action, Halloween, roblox, run, 2026 games, Best Games, 1 Player")).toEqual([
      "action",
      "halloween",
      "run",
    ]);
    expect(cleanTags("a1, b22, c33, d44, e55, f66, g77")).toHaveLength(5);
    expect(cleanTags("Puzzle, puzzle")).toEqual(["puzzle"]);
  });
});

describe("mapCategory", () => {
  it("maps feed categories and falls back to tags", () => {
    expect(mapCategory("Hypercasual", [])).toBe("casual");
    expect(mapCategory("Girls", [])).toBe("dress-up");
    expect(mapCategory(".IO", [])).toBe("multiplayer");
    expect(mapCategory("3D", ["car", "driving"])).toBe("racing");
    expect(mapCategory("", [])).toBe("arcade");
  });
});

describe("embedKey", () => {
  const url = `https://html5.gamemonetize.co/${KEY}/`;
  const thumb = `https://img.gamemonetize.com/${KEY}/512x384.jpg`;

  it("accepts only https URLs on the feed's own hosts with one shared key", () => {
    expect(embedKey(url, thumb)).toBe(KEY);
    expect(embedKey(url.replace("https", "http"), thumb)).toBeNull();
    expect(embedKey("https://evil.example/game/", thumb)).toBeNull();
    expect(embedKey(url, "")).toBeNull();
    expect(embedKey(url, thumb.replace(KEY, "aaaaaaaaaaaaaaaaaaaaaaaa"))).toBeNull();
  });

  it("round-trips through the URL builders", () => {
    expect(gameEmbedUrl(KEY)).toBe(url);
    expect(gameThumbUrl(KEY)).toBe(thumb);
  });
});

import { describe, expect, it } from "vitest";
import {
  decideFirstReplyReward,
  FIRST_REPLY_REWARDS_PER_DAY,
  type HelperCandidate,
  isNewcomerHelpEnabled,
  isWelcomePost,
  type NewcomerPost,
  PINGS_PER_RUN,
  planNewcomerPings,
} from "./rules";

const now = new Date("2026-12-06T12:00:00Z");
const ago = (hours: number) => new Date(now.getTime() - hours * 3_600_000);
const helper = (id: string, hoursAgo = 1, interests: string[] = []): HelperCandidate => ({
  id,
  lastSeenAt: ago(hoursAgo),
  interests,
});
const campusPost = (postId: string, authorId: string, candidates: HelperCandidate[]): NewcomerPost => ({
  postId,
  authorId,
  match: "campus",
  candidates,
});

describe("helper selection", () => {
  it("picks at most 5 helpers per post, most recently active first", () => {
    const candidates = Array.from({ length: 8 }, (_, i) => helper(`h${i}`, i + 1));
    const [plan] = planNewcomerPings([campusPost("p1", "a1", candidates)], { now });
    expect(plan.helperIds).toEqual(["h0", "h1", "h2", "h3", "h4"]);
  });

  it("skips the author, blocked pairs, recent pings and members inactive for 7+ days", () => {
    const candidates = [helper("a1"), helper("blocked"), helper("pinged"), helper("stale", 8 * 24), helper("ok")];
    const [plan] = planNewcomerPings([campusPost("p1", "a1", candidates)], {
      now,
      recentlyPinged: new Set(["pinged"]),
      blockedPairs: new Set(["a1:blocked"]),
    });
    expect(plan.helperIds).toEqual(["ok"]);
  });

  it("matches by shared interests for members on the placeholder college", () => {
    const post: NewcomerPost = {
      postId: "p1",
      authorId: "a1",
      match: "interests",
      authorInterests: ["Coding", "Music"],
      candidates: [helper("none", 1, ["Cricket"]), helper("one", 1, ["music"]), helper("two", 2, ["coding", "music"])],
    };
    const [plan] = planNewcomerPings([post], { now });
    expect(plan.helperIds).toEqual(["two", "one"]);
  });

  it("leaves out posts with no helper, so a later run can retry them", () => {
    expect(planNewcomerPings([campusPost("p1", "a1", [])], { now })).toEqual([]);
  });
});

describe("rate limits", () => {
  it("sends at most 15 pings per run across posts", () => {
    const posts = Array.from({ length: 5 }, (_, p) =>
      campusPost(`p${p}`, `a${p}`, Array.from({ length: 6 }, (_, i) => helper(`p${p}h${i}`)))
    );
    const plans = planNewcomerPings(posts, { now });
    const total = plans.reduce((n, plan) => n + plan.helperIds.length, 0);
    expect(total).toBe(PINGS_PER_RUN);
    expect(plans.map((plan) => plan.helperIds.length)).toEqual([5, 5, 5]);
  });

  it("never pings one helper twice in a run", () => {
    const shared = [helper("x"), helper("y")];
    const plans = planNewcomerPings([campusPost("p1", "a1", shared), campusPost("p2", "a2", shared)], { now });
    expect(plans).toEqual([{ postId: "p1", authorId: "a1", helperIds: ["x", "y"] }]);
  });

  it("is switched off by NEWCOMER_HELP_ENABLED=false", () => {
    expect(isNewcomerHelpEnabled({})).toBe(true);
    expect(isNewcomerHelpEnabled({ NEWCOMER_HELP_ENABLED: "false" })).toBe(false);
  });
});

describe("first reply reward", () => {
  const base = {
    commenter: { id: "c1", isAi: false, isSeeded: false },
    post: { authorId: "a1", isAnonymous: false, type: "NORMAL", status: "PUBLISHED" },
    postAuthor: { isAi: false, isSeeded: false },
    commentIsAnonymous: false,
    commentStatus: "PUBLISHED",
    authorPriorPosts: 0,
    otherHumanComments: 0,
    rewardsToday: 0,
  };

  it("rewards the first human reply on a first post", () => {
    expect(decideFirstReplyReward(base)).toEqual({ reward: true });
  });

  it("caps rewards at 3 a day", () => {
    expect(decideFirstReplyReward({ ...base, rewardsToday: FIRST_REPLY_REWARDS_PER_DAY - 1 }).reward).toBe(true);
    expect(decideFirstReplyReward({ ...base, rewardsToday: FIRST_REPLY_REWARDS_PER_DAY }).reward).toBe(false);
  });

  it("skips later replies, later posts, own posts, AI and anonymous", () => {
    expect(decideFirstReplyReward({ ...base, otherHumanComments: 1 }).reward).toBe(false);
    expect(decideFirstReplyReward({ ...base, authorPriorPosts: 1 }).reward).toBe(false);
    expect(decideFirstReplyReward({ ...base, commenter: { id: "a1" } }).reward).toBe(false);
    expect(decideFirstReplyReward({ ...base, commenter: { id: "c1", isAi: true } }).reward).toBe(false);
    expect(decideFirstReplyReward({ ...base, commentIsAnonymous: true }).reward).toBe(false);
    expect(decideFirstReplyReward({ ...base, post: { ...base.post, isAnonymous: true } }).reward).toBe(false);
    expect(decideFirstReplyReward({ ...base, postAuthor: { isSeeded: true } }).reward).toBe(false);
  });
});

describe("welcome posts", () => {
  it("are @campusloop posts tagged #NewOnCampusLoop", () => {
    const author = { username: "campusloop" };
    expect(isWelcomePost({ author, body: "Say hi to @asha!\n#NewOnCampusLoop" })).toBe(true);
    expect(isWelcomePost({ author, body: "Exams soon" })).toBe(false);
    expect(isWelcomePost({ author: { username: "asha" }, body: "#NewOnCampusLoop" })).toBe(false);
  });
});

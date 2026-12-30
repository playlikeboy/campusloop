import { describe, expect, it } from "vitest";
import { detectReplyKind, suggestReplies } from "./reply-suggestions";

describe("reply suggestions", () => {
  it("welcome posts from @campusloop tag the newcomer", () => {
    const s = suggestReplies({ author: { username: "campusloop" }, body: "Say hi to Riya (@riya_s) 👋\n\n#NewOnCampusLoop" });
    expect(s?.kind).toBe("welcome");
    expect(s?.replies[0]).toBe("Welcome @riya_s! 👋");
  });
  it("only @campusloop posts count as welcome posts", () => {
    expect(detectReplyKind({ author: { username: "someone" }, body: "#NewOnCampusLoop hi" })).toBeNull();
  });
  it("spots wins, birthdays and questions", () => {
    expect(detectReplyKind({ body: "Got placed at Google!!" })).toBe("celebrate");
    expect(detectReplyKind({ body: "It's my birthday today" })).toBe("birthday");
    expect(detectReplyKind({ body: "Can someone suggest a good DSA course?" })).toBe("help");
    expect(detectReplyKind({ body: "Which mess is better?" })).toBe("question");
  });
  it("applause posts from @campusloop get connector chips", () => {
    const s = suggestReplies({
      author: { username: "campusloop" },
      body: "👏 @riya brought @aman to CampusLoop. That's 3 friends so far!\n\n#CampusLoopConnector",
    });
    expect(s).toEqual({ kind: "applause", replies: ["Legend 👏", "Thanks for bringing them 🙌", "Welcome to both of you 💜"] });
    expect(detectReplyKind({ author: { username: "riya" }, body: "#CampusLoopConnector" })).toBeNull();
  });
  it("stays quiet on ordinary posts and confessions", () => {
    expect(suggestReplies({ body: "Long day at the lab today." })).toBeNull();
    expect(suggestReplies({ type: "CONFESSION", body: "I got placed but feel empty?" })).toBeNull();
  });
});

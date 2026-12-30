import { describe, expect, it } from "vitest";
import { runSafetyCheck } from "@/server/moderation/rules";
import {
  ASK_BODY_MAX,
  ASK_PROMPTS,
  ASK_RECIPIENT_DAILY_LIMIT,
  ASK_SENDER_HOURLY_LIMIT,
  askAnswerPostBody,
  askDisplayUrl,
  askJoinUrl,
  askPrompt,
  askShareUrl,
  decideAskRateLimit,
  isAskPromptId,
  moderateAskMessage,
  validateAskBody,
} from "./rules";

const moderate = (body: string) => moderateAskMessage(runSafetyCheck({ body }), body);

describe("ask prompts", () => {
  it("has the four owner choices with unique ids", () => {
    expect(ASK_PROMPTS.map((p) => p.text)).toEqual([
      "Send me anonymous messages",
      "Ask me anything",
      "Confess something to me",
      "Rate my vibe 1-10",
    ]);
    expect(new Set(ASK_PROMPTS.map((p) => p.id)).size).toBe(ASK_PROMPTS.length);
  });

  it("falls back to the default prompt for unknown ids", () => {
    expect(askPrompt("rate").text).toBe("Rate my vibe 1-10");
    expect(askPrompt("nope").id).toBe("anon");
    expect(askPrompt(null).id).toBe("anon");
    expect(isAskPromptId("ama")).toBe(true);
    expect(isAskPromptId("AMA")).toBe(false);
    expect(isAskPromptId(3)).toBe(false);
  });
});

describe("validateAskBody", () => {
  it("rejects empty and non-string input", () => {
    expect(validateAskBody("   ").ok).toBe(false);
    expect(validateAskBody(undefined).ok).toBe(false);
    expect(validateAskBody("​​").ok).toBe(false);
  });

  it("trims and collapses blank lines", () => {
    expect(validateAskBody("  hi\r\n\r\n\r\n\r\nthere  ")).toEqual({ ok: true, body: "hi\n\nthere" });
  });

  it("enforces the 300 character limit", () => {
    expect(validateAskBody("a".repeat(ASK_BODY_MAX)).ok).toBe(true);
    const tooLong = validateAskBody("a".repeat(ASK_BODY_MAX + 1));
    expect(tooLong.ok).toBe(false);
  });
});

describe("decideAskRateLimit", () => {
  it("allows under both limits", () => {
    expect(decideAskRateLimit({ senderLastHour: 0, recipientLastDay: 0 })).toEqual({ ok: true });
    expect(
      decideAskRateLimit({ senderLastHour: ASK_SENDER_HOURLY_LIMIT - 1, recipientLastDay: ASK_RECIPIENT_DAILY_LIMIT - 1 })
    ).toEqual({ ok: true });
  });

  it("blocks the 11th message from one sender in an hour", () => {
    expect(decideAskRateLimit({ senderLastHour: 10, recipientLastDay: 0 })).toEqual({ ok: false, reason: "sender" });
  });

  it("blocks once a recipient has 200 messages today", () => {
    expect(decideAskRateLimit({ senderLastHour: 0, recipientLastDay: 200 })).toEqual({ ok: false, reason: "recipient" });
  });
});

describe("moderateAskMessage", () => {
  it("delivers ordinary questions", () => {
    expect(moderate("what's your favourite canteen item?").action).toBe("deliver");
    expect(moderate("honestly your vibe is 9/10").action).toBe("deliver");
    expect(moderate("bc the exam was hard, how did you study?").action).toBe("deliver");
  });

  it("rejects threats", () => {
    expect(moderate("i will kill you after class").action).toBe("reject");
    expect(moderate("kys").action).toBe("reject");
  });

  it("hides bullying and slurs instead of delivering them", () => {
    expect(moderate("nobody likes you").action).toBe("hide");
    expect(moderate("you are so ugly").action).toBe("hide");
    expect(moderate("chutiya").action).toBe("hide");
    expect(moderate("send nudes").action).toBe("hide");
  });

  it("hides messages that leak a phone number with doxxing words", () => {
    expect(moderate("her number is 9876543210").action).toBe("hide");
  });
});

describe("ask URLs", () => {
  it("builds the public share link", () => {
    expect(askShareUrl("Riya_22")).toBe("https://campusloop.space/ask/riya_22");
    expect(askShareUrl("riya", "http://localhost:3615/")).toBe("http://localhost:3615/ask/riya");
    expect(askDisplayUrl("riya")).toBe("campusloop.space/ask/riya");
  });

  it("sends new visitors to /join with the sharer as inviter", () => {
    expect(askJoinUrl("Riya")).toBe("/join?invite=riya&returnTo=%2Fask%2Fsetup");
  });

  it("formats the feed post for a shared answer", () => {
    expect(askAnswerPostBody(" fav song? ", " Kesariya ")).toBe('Anonymous question: "fav song?"\n\nKesariya');
  });
});

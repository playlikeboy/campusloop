import { describe, expect, it } from "vitest";

import { runSafetyCheck } from "./rules";

describe("runSafetyCheck", () => {
  it("publishes clean content", () => {
    const result = runSafetyCheck({ body: "The canteen paneer today was elite, no notes." });
    expect(result.status).toBe("PUBLISHED");
    expect(result.blocked).toBe(false);
    expect(result.riskScore).toBe(0);
  });

  it("blocks explicit threats outright", () => {
    const result = runSafetyCheck({ body: "I will kill them during the fest" });
    expect(result.blocked).toBe(true);
    expect(result.status).toBe("PENDING_REVIEW");
    expect(result.riskScore).toBeGreaterThanOrEqual(90);
  });

  it("blocks severe abuse", () => {
    const result = runSafetyCheck({ body: "go die you loser" });
    expect(result.blocked).toBe(true);
  });

  it("flags phone numbers as doxxing risk", () => {
    const result = runSafetyCheck({ body: "ping me at 9876543210 for notes" });
    expect(result.riskScore).toBeGreaterThan(0);
    expect(result.messages.length).toBeGreaterThan(0);
  });

  it("flags email addresses", () => {
    const result = runSafetyCheck({ body: "send it to student@gmail.com please" });
    expect(result.riskScore).toBeGreaterThan(0);
  });

  it("sends high-risk doxxing content to pending review without blocking", () => {
    const result = runSafetyCheck({ body: "his room number is 42 in hostel block C, go expose him" });
    expect(result.blocked).toBe(false);
    expect(result.riskScore).toBeGreaterThanOrEqual(45);
    expect(result.status).toBe("PENDING_REVIEW");
  });

  it.each([
    "Definitely shoot your shot! Life is too short.",
    "Which camera did you shoot this with?",
    "I'll shoot you a message after class",
    "Voting between Attack on Titan and Jujutsu Kaisen tonight",
    "The sponsor must have had a mini heart attack haha",
    "That guitar solo set the stage on fire, bomb performance",
    "This exam will kill me",
    "NEET paper leak again, someone should expose the coaching mafia",
    "The illegal kettle got exposed at 3 AM, hostel 7 is finished",
    "Lost my wallet near library, call me on 9876543210",
    "Room 12 in hostel B is free, mail me at student@gmail.com",
    "Their number is growing every year",
  ])("publishes ordinary campus talk at once: %s", (body) => {
    const result = runSafetyCheck({ body });
    expect(result.blocked).toBe(false);
    expect(result.status).toBe("PUBLISHED");
  });

  it.each([
    "I'm going to stab him after the lab",
    "we will beat you up outside the gate",
    "someone should burn down the hostel",
    "there is a bomb in the exam hall",
    "I will attack that professor",
    "I’ll kill you",
  ])("still blocks a threat with a target: %s", (body) => {
    expect(runSafetyCheck({ body }).blocked).toBe(true);
  });

  it.each([
    "her number is 9876543210, spam it",
    "call him at 9876543210 and annoy him",
    "going to leak her photos tonight",
    "his address is behind the old gate",
  ])("holds a post that exposes someone else: %s", (body) => {
    const result = runSafetyCheck({ body });
    expect(result.blocked).toBe(false);
    expect(result.status).toBe("PENDING_REVIEW");
  });

  it("scores repeated insults as targeted abuse", () => {
    const clean = runSafetyCheck({ body: "idiot" });
    const repeated = runSafetyCheck({ body: "you idiot loser trash human" });
    expect(repeated.riskScore).toBeGreaterThan(clean.riskScore);
  });

  it("caps the risk score at 100", () => {
    const result = runSafetyCheck({
      body: "I will kill them 9876543210 student@gmail.com room 42 hostel",
    });
    expect(result.riskScore).toBeLessThanOrEqual(100);
  });

  it("scans the title alongside the body", () => {
    const result = runSafetyCheck({ title: "call me", body: "nice post" });
    expect(result.riskScore).toBe(0);
    const withPhoneTitle = runSafetyCheck({ title: "contact 9876543210", body: "hi" });
    expect(withPhoneTitle.riskScore).toBeGreaterThan(0);
  });
});

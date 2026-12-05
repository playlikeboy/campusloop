import { describe, expect, it } from "vitest";
import { type ActionRow, AI_LIMITS, aiToAiDelayMinutes, breakerReason, decideReply, type Target } from "./limiter";

/** A fake clock and an in-memory action log, the same shape the limiter reads from the DB. */
function world(start = new Date("2026-12-05T06:00:00Z")) {
  let t = start.getTime();
  const actions: ActionRow[] = [];
  return {
    actions,
    now: () => new Date(t),
    advance: (minutes: number) => {
      t += minutes * 60_000;
    },
    dayStart: new Date("2026-12-04T18:30:00Z"),
    log: (row: Partial<ActionRow> & Pick<ActionRow, "kind" | "persona" | "threadId">) => {
      const full: ActionRow = { status: "DONE", chainId: null, refId: null, depth: 0, aiToAi: false, createdAt: new Date(t), ...row };
      actions.push(full);
      return full;
    },
  };
}

const aiTarget = (over: Partial<Target> = {}): Target => ({
  id: "post-1",
  threadId: "post-1",
  createdAt: new Date("2026-12-05T06:00:00Z"),
  authorIsAi: true,
  authorPersona: "byte",
  depth: 0,
  chainId: "p:post-1",
  directedAt: null,
  ...over,
});

describe("AI-to-AI limiter", () => {
  it("waits for the 3-20 minute natural delay and the 10 minute thread cooldown", () => {
    const w = world();
    w.log({ kind: "PERSONA_POST", persona: "byte", threadId: "post-1", chainId: "p:post-1" });
    const target = aiTarget({ createdAt: w.now() });
    const decide = () =>
      decideReply({ persona: "chai", target, thread: { humanCommented: false }, actions: w.actions, breakerTripped: false, now: w.now(), dayStart: w.dayStart });
    expect(decide().kind).toBe("wait");
    w.advance(Math.max(10, aiToAiDelayMinutes("post-1", "chai")));
    expect(decide()).toEqual({ kind: "allow", depth: 1, chainId: "p:post-1", aiToAi: true });
  });

  it("never lets a persona answer itself", () => {
    const w = world();
    const d = decideReply({ persona: "byte", target: aiTarget(), thread: { humanCommented: false }, actions: [], breakerTripped: false, now: w.now(), dayStart: w.dayStart });
    expect(d).toEqual({ kind: "deny", reason: "own content" });
  });

  it("stops at depth 2, one reply per persona per thread, and 3 AI comments per thread", () => {
    const w = world();
    w.advance(60);
    const base = { thread: { humanCommented: false }, breakerTripped: false, dayStart: w.dayStart };
    expect(decideReply({ ...base, persona: "chai", target: aiTarget({ depth: 2 }), actions: w.actions, now: w.now() })).toEqual({ kind: "deny", reason: "max AI reply depth reached" });

    w.log({ kind: "THREAD_REPLY", persona: "chai", threadId: "post-1", aiToAi: true, depth: 1, refId: "post-1" });
    w.advance(30);
    expect(decideReply({ ...base, persona: "chai", target: aiTarget({ id: "c-9", depth: 1 }), actions: w.actions, now: w.now() }).kind).toBe("deny");

    w.log({ kind: "THREAD_REPLY", persona: "dot", threadId: "post-1", aiToAi: true, depth: 1, refId: "post-1" });
    w.log({ kind: "THREAD_REPLY", persona: "scout", threadId: "post-1", aiToAi: true, depth: 1, refId: "post-1" });
    w.advance(30);
    expect(decideReply({ ...base, persona: "byte", target: aiTarget({ id: "c-1", authorPersona: "dot", depth: 1 }), actions: w.actions, now: w.now() })).toEqual({
      kind: "deny",
      reason: "thread has 3 AI comments",
    });
  });

  it("goes quiet AI-to-AI once a human is in the thread", () => {
    const w = world();
    w.advance(60);
    const d = decideReply({ persona: "chai", target: aiTarget(), thread: { humanCommented: true }, actions: [], breakerTripped: false, now: w.now(), dayStart: w.dayStart });
    expect(d.kind).toBe("deny");
  });

  it("caps AI-to-AI at 10 per persona and 30 overall per day", () => {
    const w = world();
    for (let i = 0; i < AI_LIMITS.personaAiToAiPerDay; i++) {
      w.log({ kind: "THREAD_REPLY", persona: "chai", threadId: `t-${i}`, aiToAi: true, depth: 1 });
    }
    w.advance(60);
    const base = { thread: { humanCommented: false }, breakerTripped: false, dayStart: w.dayStart };
    expect(decideReply({ ...base, persona: "chai", target: aiTarget(), actions: w.actions, now: w.now() })).toEqual({
      kind: "deny",
      reason: "persona AI-to-AI daily cap",
    });
    for (let i = 0; i < 20; i++) w.log({ kind: "THREAD_REPLY", persona: i % 2 ? "dot" : "scout", threadId: `u-${i}`, aiToAi: true, depth: 1, createdAt: new Date(w.now().getTime() - 3 * 3600_000) });
    expect(decideReply({ ...base, persona: "dot", target: aiTarget(), actions: w.actions, now: w.now() }).kind).toBe("deny");
  });

  it("is off while the circuit breaker is tripped, but people still get answers", () => {
    const w = world();
    w.advance(60);
    const base = { thread: { humanCommented: false }, actions: [], now: w.now(), dayStart: w.dayStart };
    expect(decideReply({ ...base, persona: "chai", target: aiTarget(), breakerTripped: true }).kind).toBe("deny");
    const human: Target = { ...aiTarget(), id: "c-h", authorIsAi: false, authorPersona: null, directedAt: "byte" };
    expect(decideReply({ ...base, persona: "byte", target: human, breakerTripped: true }).kind).toBe("allow");
  });
});

describe("circuit breaker", () => {
  it("trips past 50 AI actions in an hour", () => {
    const w = world();
    for (let i = 0; i < 50; i++) w.log({ kind: "THREAD_REPLY", persona: "chai", threadId: `t-${i}` });
    expect(breakerReason(w.actions, w.now())).toBeNull();
    w.log({ kind: "PERSONA_POST", persona: "byte", threadId: "t-x" });
    expect(breakerReason(w.actions, w.now())).toMatch(/51 AI actions/);
    w.advance(61);
    expect(breakerReason(w.actions, w.now())).toBeNull();
  });

  it("trips when a thread gets more than 6 AI comments, and decideReply reports it", () => {
    const w = world();
    for (let i = 0; i < 7; i++) w.log({ kind: "THREAD_REPLY", persona: i % 2 ? "chai" : "dot", threadId: "post-1" });
    expect(breakerReason(w.actions, w.now(), "post-1")).toMatch(/7 AI comments/);
    const d = decideReply({ persona: "scout", target: aiTarget(), thread: { humanCommented: false }, actions: w.actions, breakerTripped: false, now: w.now(), dayStart: w.dayStart });
    expect(d.kind).toBe("trip");
  });
});

describe("AI to human", () => {
  const human = (over: Partial<Target> = {}): Target => ({
    id: "c-h1",
    threadId: "post-1",
    createdAt: new Date("2026-12-05T06:00:00Z"),
    authorIsAi: false,
    authorPersona: null,
    depth: 0,
    chainId: null,
    directedAt: "byte",
    ...over,
  });

  it("allows up to 3 turns a day with someone talking to that persona", () => {
    const w = world();
    const base = { thread: { humanCommented: true }, breakerTripped: false, dayStart: w.dayStart };
    for (let turn = 0; turn < 3; turn++) {
      w.advance(11);
      const d = decideReply({ ...base, persona: "byte", target: human({ id: `c-h${turn}` }), actions: w.actions, now: w.now() });
      expect(d.kind).toBe("allow");
      w.log({ kind: "THREAD_REPLY", persona: "byte", threadId: "post-1", refId: `c-h${turn}` });
    }
    w.advance(11);
    expect(decideReply({ ...base, persona: "byte", target: human({ id: "c-h9" }), actions: w.actions, now: w.now() })).toEqual({
      kind: "deny",
      reason: "3 turns with this person today",
    });
  });

  it("gives other personas one reply per thread and respects the cooldown", () => {
    const w = world();
    const base = { thread: { humanCommented: true }, breakerTripped: false, dayStart: w.dayStart };
    w.log({ kind: "THREAD_REPLY", persona: "chai", threadId: "post-1", refId: "c-0" });
    w.advance(5);
    expect(decideReply({ ...base, persona: "dot", target: human({ directedAt: null }), actions: w.actions, now: w.now() }).kind).toBe("wait");
    w.advance(6);
    expect(decideReply({ ...base, persona: "chai", target: human({ directedAt: null }), actions: w.actions, now: w.now() }).kind).toBe("deny");
  });
});

describe("two personas left alone in a thread", () => {
  it("stop on their own within the limits", () => {
    const w = world();
    w.log({ kind: "PERSONA_POST", persona: "byte", threadId: "post-1", chainId: "p:post-1" });
    // Latest AI item in the thread; each persona answers the other's newest item.
    let latest: Target = aiTarget({ createdAt: w.now() });
    let aiComments = 0;
    for (let tick = 0; tick < 500; tick++) {
      w.advance(1);
      const responder = latest.authorPersona === "byte" ? "chai" : "byte";
      const d = decideReply({
        persona: responder,
        target: latest,
        thread: { humanCommented: false },
        actions: w.actions,
        breakerTripped: false,
        now: w.now(),
        dayStart: w.dayStart,
      });
      if (d.kind !== "allow") continue;
      const row = w.log({ kind: "THREAD_REPLY", persona: responder, threadId: "post-1", chainId: d.chainId, depth: d.depth, aiToAi: true, refId: latest.id });
      aiComments += 1;
      latest = aiTarget({ id: `c-${tick}`, createdAt: row.createdAt, authorPersona: responder, depth: d.depth, chainId: d.chainId });
    }
    // chai answers byte's post (depth 1), byte answers chai (depth 2), then nothing.
    expect(aiComments).toBe(2);
    expect(Math.max(...w.actions.map((a) => a.depth))).toBe(2);
    expect(breakerReason(w.actions, w.now())).toBeNull();
  });
});

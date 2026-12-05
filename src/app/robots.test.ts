import { describe, expect, it } from "vitest";
import robots from "./robots";

describe("robots.txt", () => {
  const out = robots();
  const rules = Array.isArray(out.rules) ? out.rules : [out.rules];
  const agents = (r: (typeof rules)[number]) => (Array.isArray(r.userAgent) ? r.userAgent : [r.userAgent]);

  it("has exactly one User-agent: * group and no Host line", () => {
    expect(rules.filter((r) => agents(r).includes("*"))).toHaveLength(1);
    expect(out.host).toBeUndefined();
  });
  it("blocks AI training crawlers everywhere", () => {
    const training = rules.find((r) => agents(r).includes("GPTBot"));
    expect(training?.disallow).toBe("/");
    expect(agents(training!)).toEqual(expect.arrayContaining(["ClaudeBot", "CCBot", "Google-Extended"]));
  });
  it("gives AI search and user agents no group of their own, so they follow the * rules", () => {
    for (const ua of ["ChatGPT-User", "Claude-User", "OAI-SearchBot", "PerplexityBot", "Perplexity-User"]) {
      expect(rules.some((r) => agents(r).includes(ua))).toBe(false);
    }
  });
});

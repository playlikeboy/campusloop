import { expect, test } from "vitest";
import { socialLinksProblem } from "./social-links-problem";

const custom = (label: string, url: string) => ({ platforms: {}, custom: [{ label, url }] });

test("accepts links the server keeps, and empty rows", () => {
  expect(socialLinksProblem({ platforms: { instagram: "@aarav" }, custom: [] })).toBeNull();
  expect(socialLinksProblem(custom("Blog", "https://example.com"))).toBeNull();
  expect(socialLinksProblem(custom("", ""))).toBeNull();
});

test("names the link the server would drop", () => {
  expect(socialLinksProblem(custom("", "https://example.com"))).toContain("Link 1");
  expect(socialLinksProblem(custom("Blog", "not a link"))).toContain("Link 1");
  expect(socialLinksProblem({ platforms: { instagram: "two words" }, custom: [] })).toContain("Instagram");
});

import { describe, expect, it } from "vitest";
import { escapeHtml, webAddress } from "./html";

describe("escapeHtml", () => {
  it("turns markup into text", () => {
    expect(escapeHtml(`<img src=x onerror="alert('1')"> & more`)).toBe(
      "&lt;img src=x onerror=&quot;alert(&#39;1&#39;)&quot;&gt; &amp; more"
    );
  });
  it("takes numbers and nothing", () => {
    expect([escapeHtml(5), escapeHtml(null), escapeHtml(undefined)]).toEqual(["5", "", ""]);
  });
});

describe("webAddress", () => {
  it("keeps web addresses", () => {
    expect(webAddress("https://unstop.com/a?b=1")).toBe("https://unstop.com/a?b=1");
  });
  it("refuses everything that could run or is no address", () => {
    for (const value of [
      "javascript:alert(1)",
      "data:text/html,x",
      " JavaScript:alert(1)",
      "/events",
      "",
      null,
      3,
    ])
      expect(webAddress(value)).toBeNull();
  });
  it("leaves no quote that could end an attribute", () => {
    expect(webAddress(`https://a.example/"><script>`)).not.toMatch(/["<>]/);
  });
});

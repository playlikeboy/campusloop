import { describe, expect, it } from "vitest";
import { wrapText } from "./story-canvas";

/** Every character is 10 wide. */
const ctx = { measureText: (text: string) => ({ width: Array.from(text).length * 10 }) as TextMetrics };

describe("wrapText", () => {
  it("breaks between words", () => {
    expect(wrapText(ctx, "who has the best fest", 100)).toEqual(["who has", "the best", "fest"]);
  });

  it("breaks a long run without spaces, as in Japanese", () => {
    expect(wrapText(ctx, "あいうえおかきくけこさ", 50)).toEqual(["あいうえお", "かきくけこ", "さ"]);
    expect(wrapText(ctx, "go abcdefghij ok", 50)).toEqual(["go", "abcde", "fghij", "ok"]);
  });

  it("ends in an ellipsis that still fits when there are too many lines", () => {
    const lines = wrapText(ctx, "one two three four", 90, 1);
    expect(lines).toEqual(["one two…"]);
    expect(ctx.measureText(lines[0]).width).toBeLessThanOrEqual(90);
  });

  it("keeps line breaks and ignores empty lines", () => {
    expect(wrapText(ctx, "one\n\ntwo", 100)).toEqual(["one", "two"]);
    expect(wrapText(ctx, "", 100)).toEqual([]);
  });
});

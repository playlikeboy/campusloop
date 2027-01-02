import { describe, expect, it } from "vitest";
import { reviewShortcut } from "./review-shortcuts";

const press = (key: string, extra = {}) => ({ key, ctrlKey: false, metaKey: false, altKey: false, repeat: false, ...extra });

describe("reviewShortcut", () => {
  it("maps the documented keys", () => {
    expect(reviewShortcut(press("a"))).toBe("publish");
    expect(reviewShortcut(press("R"))).toBe("hide");
    expect(reviewShortcut(press("j"))).toBe("next");
    expect(reviewShortcut(press("ArrowUp"))).toBe("previous");
    expect(reviewShortcut(press("x"))).toBeNull();
  });

  it("leaves browser shortcuts alone: Ctrl+R reloads, it does not hide the post", () => {
    expect(reviewShortcut(press("r", { ctrlKey: true }))).toBeNull();
    expect(reviewShortcut(press("r", { metaKey: true }))).toBeNull();
    expect(reviewShortcut(press("a", { ctrlKey: true }))).toBeNull();
  });

  it("does not decide on one post after another while a key is held down", () => {
    expect(reviewShortcut(press("a", { repeat: true }))).toBeNull();
    expect(reviewShortcut(press("j", { repeat: true }))).toBe("next");
  });
});

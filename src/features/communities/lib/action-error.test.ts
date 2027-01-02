import { describe, expect, it } from "vitest";
import { actionErrorText } from "./action-error";

describe("the text shown when a community action fails", () => {
  it("shows the plain fallback when the production build hid the real message", () => {
    const masked = Object.assign(new Error("An error occurred in the Server Components render."), {
      digest: "1234",
    });
    expect(actionErrorText(masked, "Couldn't save. Try again.")).toBe("Couldn't save. Try again.");
  });

  it("shows the message when it is the real one", () => {
    expect(actionErrorText(new Error("Community not found"), "Try again.")).toBe("Community not found");
  });

  it("falls back when something other than an error was thrown", () => {
    expect(actionErrorText("boom", "Try again.")).toBe("Try again.");
  });
});

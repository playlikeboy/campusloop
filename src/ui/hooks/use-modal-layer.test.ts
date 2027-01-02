import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { lockBodyScroll } from "./use-modal-layer";

beforeEach(() => vi.stubGlobal("document", { body: { style: { overflow: "" } } }));
afterEach(() => vi.unstubAllGlobals());

it("lets the page scroll again when the outer overlay closes before the inner one", () => {
  const closeViewer = lockBodyScroll();
  const closeDialog = lockBodyScroll();
  closeViewer();
  expect(document.body.style.overflow).toBe("hidden");
  closeDialog();
  expect(document.body.style.overflow).toBe("");
});

it("counts a release only once", () => {
  const first = lockBodyScroll();
  const second = lockBodyScroll();
  first();
  first();
  expect(document.body.style.overflow).toBe("hidden");
  second();
  expect(document.body.style.overflow).toBe("");
});

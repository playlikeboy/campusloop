import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { OverlayPortal } from "./overlay-portal";

const serverHtml = (fallback?: React.ReactNode) =>
  renderToStaticMarkup(createElement(OverlayPortal, { fallback, children: "dialog" }));

describe("OverlayPortal", () => {
  it("leaves the layer out of the server HTML", () => {
    expect(serverHtml()).toBe("");
  });

  it("shows the fallback until the browser takes over", () => {
    expect(serverHtml(createElement("i"))).toBe("<i></i>");
  });
});

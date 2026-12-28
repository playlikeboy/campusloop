import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ParentPostContextCard } from "./parent-post-context-card";

const post = {
  id: "p1",
  body: "What tradition does your college have?",
  type: "QUESTION",
  isAnonymous: false,
  createdAt: "2026-12-28T00:00:00.000Z",
};

const render = (isSeeded: boolean) => renderToStaticMarkup(createElement(ParentPostContextCard, { post: { ...post, isSeeded } }));

describe("ParentPostContextCard", () => {
  it("labels a starter post", () => {
    expect(render(true)).toContain("Starter post");
  });

  it("does not label a member's post", () => {
    expect(render(false)).not.toContain("Starter post");
  });
});

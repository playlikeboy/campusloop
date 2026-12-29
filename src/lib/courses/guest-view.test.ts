import { describe, expect, it } from "vitest";
import { guestView } from "./guest-view";

const lecture = (id: string, isPreview: boolean) => ({
  id,
  title: `Lecture ${id}`,
  isPreview,
  videoRef: `video-${id}`,
  body: `text ${id}`,
  attachments: [{ label: "Slides", url: `https://example.com/${id}.pdf` }],
});

describe("guestView", () => {
  const free = lecture("a", true);
  const locked = lecture("b", false);
  const detail = { slug: "dbms", lectures: [free, locked], sections: [{ id: "s", lectures: [free, locked] }] };

  it("keeps free lectures whole", () => {
    expect(guestView(detail).lectures[0]).toEqual(free);
  });

  it("removes video, text and files from the others, in both lists", () => {
    const view = guestView(detail);
    const hidden = { ...locked, videoRef: null, body: null, attachments: [] };
    expect(view.lectures[1]).toEqual(hidden);
    expect(view.sections[0].lectures[1]).toEqual(hidden);
    expect(JSON.stringify(view)).not.toContain("video-b");
  });

  it("does not change the cached course", () => {
    guestView(detail);
    expect(detail.lectures[1].videoRef).toBe("video-b");
  });
});

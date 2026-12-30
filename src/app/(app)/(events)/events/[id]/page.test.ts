import { beforeEach, describe, expect, it, vi } from "vitest";
import { createFakeDb, type FakeDb } from "@/test/fake-db";

let db: FakeDb;
vi.mock("@/server/db", () => ({ getDb: () => db }));
vi.mock("@/features/events/components/event-detail-client", () => ({ EventDetailClient: () => null }));

const { generateMetadata } = await import("./page");

const metadata = async (overrides: Record<string, unknown>) => {
  db.rows.events = [
    {
      id: "ev1",
      slug: "secret-meetup",
      title: "Secret Meetup",
      tagline: null,
      description: "Meet at the back gate",
      clubName: "Night Club",
      venue: "Back gate",
      mode: "OFFLINE",
      bannerUrl: null,
      organizerProfileId: "organizer",
      institutionId: "inst-1",
      institution: null,
      status: "PUBLISHED",
      visibility: "PUBLIC",
      startDate: new Date("2027-01-10T10:00:00Z"),
      ...overrides,
    },
  ];
  return generateMetadata({ params: Promise.resolve({ id: "ev1" }) });
};

beforeEach(() => {
  db = createFakeDb();
});

/** The head of the page is sent to everyone, also to a person the event is closed to. */
describe("title and description of the event page", () => {
  it.each([
    ["a draft", { status: "DRAFT" }],
    ["a private event", { visibility: "PRIVATE" }],
  ])("says nothing about %s", async (_case, overrides) => {
    expect(await metadata(overrides)).toEqual({ title: "Event", robots: { index: false, follow: false } });
  });

  it.each(["PUBLIC", "UNLISTED"])("describes a published %s event", async (visibility) => {
    expect(JSON.stringify(await metadata({ visibility }))).toContain("Secret Meetup");
  });
});

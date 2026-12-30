import { describe, expect, it } from "vitest";
import {
  anonymousNotificationType,
  baseNotificationType,
  hidesNotificationActor,
  maskNotificationActor,
} from "./notification-anonymity";
import { ACTOR_HIDDEN_TYPES } from "@/server/notifications/notification-tabs";

describe("anonymous repost notifications", () => {
  it("stores a confession repost as ANON_REPOST and shows it as REPOST", () => {
    expect(anonymousNotificationType("REPOST")).toBe("ANON_REPOST");
    expect(baseNotificationType("ANON_REPOST")).toBe("REPOST");
  });

  it("hides the reposter everywhere a notification is shown", () => {
    expect(hidesNotificationActor("ANON_REPOST")).toBe(true);
    expect(ACTOR_HIDDEN_TYPES).toContain("ANON_REPOST");
    const masked = maskNotificationActor({ type: "ANON_REPOST", actorId: "prof_real", actor: { displayName: "Real" } });
    expect(masked.actorId).toBeNull();
    expect(JSON.stringify(masked)).not.toContain("Real");
  });

  it("leaves likes named: a like is never anonymous", () => {
    expect(anonymousNotificationType("LIKE")).toBe("LIKE");
    expect(hidesNotificationActor("LIKE")).toBe(false);
  });
});

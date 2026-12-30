"use client";

import { EventsClient } from "@/app/(app)/(events)/events/events-client";

export function ClosedEventsClient() {
  return <EventsClient initialStatus="CLOSED" title="Past events" />;
}

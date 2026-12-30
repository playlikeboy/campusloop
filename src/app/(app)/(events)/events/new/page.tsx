import { privateMetadata } from "@/lib/seo";
import { NewEventClient } from "@/features/events/components/form/new-event-client";

export const metadata = privateMetadata("Host an event");

export default function NewEventPage() {
  return <NewEventClient />;
}

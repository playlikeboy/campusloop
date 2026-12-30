import type { Metadata } from "next";
import { FirstVisitNotificationPrompt } from "@/features/notifications/components/first-visit-notification-prompt";

// The player repeats the public /courses/[slug] page, so it stays out of search.
export const metadata: Metadata = {
  robots: { index: false, follow: true },
};

/**
 * Focus mode for watching lectures: no app navigation, feed widgets or chat.
 * The only prompt is the streak reminder ask, and only right after a lecture
 * is finished (the player fires markMeaningfulAction; pacing rules in
 * src/lib/browser/notification-prompt.ts).
 */
export default function LearnLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-dvh bg-bg text-fg">
      {children}
      <FirstVisitNotificationPrompt
        afterActionOnly
        title="Want a reminder to keep your streak going?"
        description="Get a ping before your streak runs out."
      />
    </div>
  );
}

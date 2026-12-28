import type { Metadata } from "next";
import { StatusScreen } from "@/components/shells/status-screen";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export const metadata: Metadata = {
  title: "You're offline",
  robots: { index: false, follow: false },
};

// Prerendered once at build: the service worker precaches this page and shows
// it when a navigation fails offline. It holds nothing from any session.
export const dynamic = "force-static";

export default function OfflinePage() {
  return (
    <main className="flex min-h-dvh flex-col">
      <StatusScreen
        sticker="Offline"
        title="You're offline"
        description="CampusLoop needs a connection for this page. Check your internet, then try again."
        action={
          // A plain link reloads the page the student was trying to open.
          // eslint-disable-next-line @next/next/no-html-link-for-pages
          <a href="/feeds" className={cn(buttonVariants({ size: "lg" }), "w-full sm:w-auto")}>
            Try again
          </a>
        }
      />
    </main>
  );
}

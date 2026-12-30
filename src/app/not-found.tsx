import Link from "next/link";
import { MarketingShell } from "@/features/shell/components/marketing-shell";
import { StatusScreen } from "@/features/shell/components/status-screen";
import { buttonVariants } from "@/ui/button";
import { cn } from "@/lib/utils";

/**
 * Next renders this page into the payload of every route, so it must stay static.
 * Reading the session here made the whole site render per request.
 */
export default function NotFound() {
  return (
    <MarketingShell className="[&_main]:flex [&_main]:flex-col">
      <StatusScreen
        sticker="404"
        title="This page ghosted you"
        description="The link is old or has a typo. It happens."
        action={
          <Link href="/feeds" className={cn(buttonVariants({ size: "lg" }), "w-full sm:w-auto")}>
            Go to the feed
          </Link>
        }
        secondary={
          <Link href="/explore" className="font-medium text-brand-text underline-offset-4 hover:underline">
            Search CampusLoop instead
          </Link>
        }
      />
    </MarketingShell>
  );
}

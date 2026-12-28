import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import type * as React from "react";
import { Button } from "@/components/ui/button";

/** Header for the host's event tools: back to the event hub, page name, event name. */
export function ManageHeader({
  slug,
  title,
  eventTitle,
  action,
}: {
  slug: string;
  title: string;
  eventTitle?: string;
  action?: React.ReactNode;
}) {
  return (
    <header className="flex flex-wrap items-start gap-x-1 gap-y-2 py-3 pr-4 pl-1.5 sm:px-0">
      <Button asChild variant="ghost" size="icon" aria-label="Back to event">
        <Link href={`/events/manage/${slug}`}>
          <ArrowLeft aria-hidden="true" />
        </Link>
      </Button>
      <div className="min-w-0 grow basis-40 pt-1.5">
        <h1 className="text-3xl break-words text-fg">{title}</h1>
        {eventTitle && <p className="truncate text-sm text-fg-muted">{eventTitle}</p>}
      </div>
      {action && <div className="ml-auto flex shrink-0 items-center gap-2">{action}</div>}
    </header>
  );
}

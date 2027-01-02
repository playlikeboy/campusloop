import { MessageCircle } from "lucide-react";
import { Button } from "@/ui/button";
import { EmptyState } from "@/ui/empty-state";
import { Skeleton } from "@/ui/skeleton";
import { cn } from "@/lib/utils";

/** The inbox and the thread fill the screen on phones and sit on the board as two sheets above that. */
export const CHAT_SHEET = "board-sheet [--sheet-radius:0px] md:[--sheet-radius:var(--radius-lg)]";

/** Inbox rows while conversations load. */
export function InboxRowsSkeleton({ rows = 7 }: { rows?: number }) {
  return (
    <div className="space-y-1 p-2" role="status" aria-label="Loading chats">
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="flex items-center gap-3 rounded-lg px-3 py-2.5">
          <Skeleton className="size-12 shrink-0 rounded-full" />
          <div className="min-w-0 flex-1 space-y-2">
            <div className="flex items-center justify-between gap-3">
              <Skeleton className="h-3.5 w-28 rounded-full" />
              <Skeleton className="h-3 w-8 rounded-full" />
            </div>
            <Skeleton className={cn("h-3 rounded-full", i % 2 ? "w-1/2" : "w-3/4")} />
          </div>
        </div>
      ))}
    </div>
  );
}

const BUBBLES: { mine: boolean; className: string }[] = [
  { mine: false, className: "h-11 w-52" },
  { mine: true, className: "h-9 w-40" },
  { mine: false, className: "h-28 w-56" },
  { mine: true, className: "h-14 w-60" },
  { mine: false, className: "h-9 w-32" },
];

/** Message bubbles while a thread loads. */
export function ThreadBubblesSkeleton() {
  return (
    <div className="space-y-3 py-2" role="status" aria-label="Loading messages">
      {BUBBLES.map((b, i) => (
        <div key={i} className={cn("flex", b.mine ? "justify-end" : "justify-start")}>
          <Skeleton
            className={cn(
              "max-w-[75%] rounded-lg",
              b.mine ? "rounded-br-sm bg-brand-subtle" : "rounded-bl-sm",
              b.className
            )}
          />
        </div>
      ))}
    </div>
  );
}

/** Thread header + bubbles + composer, used before the participant is known. */
export function ThreadSkeleton() {
  return (
    <div className="flex h-full w-full flex-col bg-bg">
      <div className="flex h-16 shrink-0 items-center gap-3 border-b border-border bg-surface px-3 pt-[env(safe-area-inset-top)]">
        <Skeleton className="size-10 rounded-full" />
        <div className="space-y-1.5">
          <Skeleton className="h-4 w-32 rounded-full" />
          <Skeleton className="h-3 w-20 rounded-full" />
        </div>
      </div>
      <div className="min-h-0 flex-1 overflow-hidden px-3 py-4 sm:px-6">
        <ThreadBubblesSkeleton />
      </div>
      <div className="shrink-0 border-t border-border bg-surface px-3 py-2 pb-[max(0.5rem,env(safe-area-inset-bottom))]">
        <Skeleton className="h-11 w-full rounded-full" />
      </div>
    </div>
  );
}

/** Shown when the chat itself can't be opened: a dead link, a left group, or a failed load. */
export function ThreadUnavailable({
  missing,
  onBack,
  onRetry,
}: {
  missing: boolean;
  onBack?: () => void;
  onRetry: () => void;
}) {
  return (
    <EmptyState
      className="h-full"
      icon={MessageCircle}
      title={missing ? "This chat isn't available" : "This chat didn't load"}
      description={missing ? "It may have been deleted, or you left it." : "Check your connection, then try again."}
      action={
        <div className="flex flex-wrap justify-center gap-2">
          {!missing && <Button onClick={onRetry}>Try again</Button>}
          {onBack && (
            <Button variant="secondary" onClick={onBack}>
              Back to chats
            </Button>
          )}
        </div>
      }
    />
  );
}

/** Inbox column with header, search and rows. */
export function InboxSkeleton() {
  return (
    <div className="flex h-full w-full flex-col bg-surface">
      <div className="space-y-3 border-b border-border p-3 pt-[max(0.75rem,env(safe-area-inset-top))] sm:px-4">
        <div className="flex items-center gap-2">
          <Skeleton className="size-11 rounded-full lg:hidden" />
          <Skeleton className="h-8 w-28 rounded-sm" />
        </div>
        <Skeleton className="h-11 w-full rounded-full" />
        <div className="flex gap-5">
          <Skeleton className="h-6 w-8 rounded-sm" />
          <Skeleton className="h-6 w-16 rounded-sm" />
          <Skeleton className="h-6 w-16 rounded-sm" />
        </div>
      </div>
      <InboxRowsSkeleton rows={8} />
    </div>
  );
}

/** Route-level skeleton for /chat: inbox on phones, inbox + thread on desktop. */
export function ChatPageSkeleton({ thread = false }: { thread?: boolean }) {
  return (
    <div className="flex h-full w-full overflow-hidden md:gap-3 md:p-3">
      <div
        className={cn(
          "h-full w-full shrink-0 overflow-hidden md:w-80 lg:w-96",
          CHAT_SHEET,
          thread ? "hidden md:block" : "block"
        )}
      >
        <InboxSkeleton />
      </div>
      <div className={cn("h-full flex-1 overflow-hidden", CHAT_SHEET, thread ? "flex" : "hidden md:flex")}>
        <ThreadSkeleton />
      </div>
    </div>
  );
}

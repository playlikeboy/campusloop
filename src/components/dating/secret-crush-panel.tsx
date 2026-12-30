"use client";

import { Heart, HeartCrack, Plus } from "lucide-react";
import { useMemo, useState } from "react";
import Link from "next/link";
import { BOARD_INSET } from "@/components/shells/board-page";
import { Button, buttonVariants } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { Skeleton } from "@/components/ui/skeleton";
import { Sticker } from "@/components/ui/stickers";
import { cn } from "@/lib/utils";
import { CrushSearchDialog } from "./crush-search-dialog";
import { CrushSlotRow, EmptyCrushSlot } from "./crush-slot-row";
import { useSecretCrush } from "./use-secret-crush";

/**
 * Secret Crush: pick up to 5 students. Nobody is told unless the feeling is mutual.
 * Used on /crush and on the Campus Match "Crush" tab.
 */
export function SecretCrushPanel({ onNavigate }: { onNavigate?: () => void }) {
  const crush = useSecretCrush();
  const [searchOpen, setSearchOpen] = useState(false);
  const excludeIds = useMemo(() => new Set(crush.crushes.map((c) => c.targetId)), [crush.crushes]);

  if (crush.isLoading && !crush.data) return <SecretCrushSkeleton />;

  if (crush.error && !crush.data && (crush.error as { status?: number }).status === 401) {
    const returnTo = typeof window !== "undefined" ? encodeURIComponent(window.location.pathname) : "";
    return (
      <EmptyState
        bordered
        icon={Heart}
        title="Sign in to use Secret Crush"
        description="Add up to 5 people you like. Nobody is told unless they add you too."
        action={
          <Link href={`/sign-in?returnTo=${returnTo}`} className={buttonVariants()}>
            Sign in
          </Link>
        }
      />
    );
  }

  if (crush.refusal) {
    return <EmptyState bordered icon={Heart} title="Secret Crush isn't open to you" description={crush.refusal} />;
  }

  if (crush.error && !crush.data) {
    return (
      <EmptyState
        bordered
        icon={HeartCrack}
        title="Couldn't load your crushes"
        description="Check your connection and try again."
        action={<Button onClick={crush.reload}>Try again</Button>}
      />
    );
  }

  const emptySlots = Math.max(0, crush.maxSlots - crush.crushes.length);

  return (
    <div className="board-stack">
      {crush.receivedCount > 0 && (
        <Sticker tone="crush" pop className="flex items-center gap-3 px-4 py-3 max-sm:mx-4">
          <span className="sticker-caption flex shrink-0 items-center gap-1.5 text-4xl tabular-nums">
            <Heart className="size-6 fill-current" aria-hidden="true" />
            {crush.receivedCount}
          </span>
          <p className="min-w-0 text-sm font-medium">
            {crush.receivedCount === 1 ? "student has a crush on you." : "students have a crush on you."}{" "}
            Add yours to see if it's them.
          </p>
        </Sticker>
      )}

      <section aria-labelledby="crush-list-title" className="board-sheet">
        <div className="flex items-center justify-between gap-3 border-b border-border px-4 py-3">
          <h2 id="crush-list-title" className="min-w-0 text-lg text-fg">
            Your crushes{" "}
            <span className="font-body text-sm font-normal text-fg-muted tabular-nums">
              {crush.usedSlots}/{crush.maxSlots}
            </span>
          </h2>
          <Button size="sm" onClick={() => setSearchOpen(true)} disabled={!crush.canAdd}>
            <Plus />
            Add crush
          </Button>
        </div>
        <ul className="divide-y divide-border">
          {crush.crushes.map((c) => (
            <CrushSlotRow
              key={c.id}
              crush={c}
              removing={crush.removingId === c.id}
              onRemove={() => void crush.remove(c.id)}
              onNavigate={onNavigate}
            />
          ))}
          {Array.from({ length: emptySlots }, (_, i) => (
            <EmptyCrushSlot key={`empty-${i}`} onAdd={() => setSearchOpen(true)} disabled={!crush.canAdd} />
          ))}
        </ul>
      </section>

      <p className={cn("text-sm text-fg-muted", BOARD_INSET)}>
        {crush.attemptsLeft > 0
          ? `You can add ${crush.attemptsLeft} more ${crush.attemptsLeft === 1 ? "person" : "people"} this week. Removing someone doesn't give the add back.`
          : "You've used all your adds for this week. Check back in a few days."}
      </p>

      <CrushSearchDialog
        open={searchOpen}
        onOpenChange={setSearchOpen}
        excludeIds={excludeIds}
        submitting={crush.submitting}
        onPick={(u) => crush.add(u.id, u.displayName)}
      />
    </div>
  );
}

export function SecretCrushSkeleton() {
  return (
    <div className="board-stack" aria-busy="true" aria-label="Loading your crushes">
      <div className="board-sheet">
        <div className="flex items-center justify-between border-b border-border px-4 py-3">
          <Skeleton className="h-5 w-32" />
          <Skeleton className="h-9 w-28 rounded-full" />
        </div>
        {[0, 1, 2, 3, 4].map((i) => (
          <div key={i} className="flex items-center gap-3 border-b border-border px-4 py-3 last:border-b-0">
            <Skeleton className="size-11 rounded-full" />
            <div className="flex-1 space-y-2">
              <Skeleton className="h-4 w-36" />
              <Skeleton className="h-3 w-24" />
            </div>
          </div>
        ))}
      </div>
      <Skeleton className="mx-4 h-4 w-3/4 sm:mx-1" />
    </div>
  );
}

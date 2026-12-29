"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";

interface Props {
  title: string;
  position: number;
  total: number;
  hasPrev: boolean;
  hasNext: boolean;
  done: boolean;
  /** Replaces "Next" when the next lecture needs an account. */
  nextLabel?: string;
  onPrev: () => void;
  onNext: () => void;
  onDone: (done: boolean) => void;
}

/**
 * Row under the video. Phones get the lecture title and done here, and
 * previous/next live in the thumb bar at the bottom (LectureNavBar).
 * Desktop keeps previous, done and next on one row. Speed lives in the player.
 */
export function LectureToolbar({
  title,
  position,
  total,
  hasPrev,
  hasNext,
  done,
  nextLabel,
  onPrev,
  onNext,
  onDone,
}: Props) {
  const doneToggle = (
    <label className="inline-flex h-11 shrink-0 cursor-pointer items-center gap-2 rounded-full px-3 text-sm font-medium text-fg transition-ui hover:bg-surface-muted">
      <Checkbox checked={done} onCheckedChange={(v) => onDone(Boolean(v))} />
      {done ? "Done" : "Mark as done"}
    </label>
  );
  return (
    <div className="border-b border-border bg-surface">
      {/* Phones: title and done share one row so the tabs start higher. */}
      <div className="flex items-center gap-2 py-1.5 pl-4 pr-1 lg:hidden">
        <div className="min-w-0 flex-1">
          <p className="text-xs font-semibold tabular-nums text-fg-muted">
            Lecture {position} of {total}
          </p>
          <h2 className="line-clamp-2 font-sans text-sm font-semibold leading-snug text-fg">{title}</h2>
        </div>
        {doneToggle}
      </div>
      <div className="flex items-center gap-1 px-4 py-1.5 max-lg:hidden">
        <Button variant="ghost" size="sm" className="h-11" onClick={onPrev} disabled={!hasPrev}>
          <ChevronLeft aria-hidden /> Previous
        </Button>
        {doneToggle}
        <Button variant="secondary" size="sm" className="ml-auto h-11 px-4" onClick={onNext} disabled={!hasNext}>
          {nextLabel ?? "Next"} <ChevronRight aria-hidden />
        </Button>
      </div>
    </div>
  );
}

/** Phone-only bottom bar: previous and next where the thumb already is. */
export function LectureNavBar({
  hasPrev,
  hasNext,
  nextLabel,
  onPrev,
  onNext,
}: Pick<Props, "hasPrev" | "hasNext" | "nextLabel" | "onPrev" | "onNext">) {
  return (
    <nav
      aria-label="Lecture navigation"
      className="flex shrink-0 gap-2 border-t border-border bg-surface px-4 pt-2 pb-[calc(0.5rem+env(safe-area-inset-bottom))] lg:hidden"
    >
      <Button variant="outline" className="h-11 flex-1" onClick={onPrev} disabled={!hasPrev}>
        <ChevronLeft aria-hidden /> Previous
      </Button>
      <Button className="h-11 flex-1" onClick={onNext} disabled={!hasNext}>
        {nextLabel ?? "Next lecture"} <ChevronRight aria-hidden />
      </Button>
    </nav>
  );
}

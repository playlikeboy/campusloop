"use client";

import Link from "next/link";
import { useClock } from "@/features/originals/hooks/use-clock";
import { mainStep } from "@/features/originals/lib/main-step";
import type { ShowView } from "@/lib/originals/view";
import { cn } from "@/lib/utils";
import { buttonVariants } from "@/ui/button";
import { NextEpisodeCard } from "./next-episode-card";

/** The top of a show: start at the first episode, then the one that comes next. */
export function ShowStart({ show, renderedAt }: { show: ShowView; renderedAt: number }) {
  const { watch, latest } = mainStep(show, useClock(renderedAt));
  return (
    <div className="flex flex-col gap-5">
      {watch && (
        <Link href={watch.href} className={cn(buttonVariants({ size: "lg" }), "w-full sm:w-fit")}>
          {watch.label}
        </Link>
      )}
      <NextEpisodeCard show={show} after={latest} renderedAt={renderedAt} placement="show_page" countdown />
    </div>
  );
}

"use client";

import Link from "next/link";
import { useClock } from "@/features/originals/hooks/use-clock";
import { mainStep } from "@/features/originals/lib/main-step";
import { rhythmLabel } from "@/lib/originals/schedule";
import { showPath, type ShowView } from "@/lib/originals/view";
import { cn } from "@/lib/utils";
import { buttonVariants } from "@/ui/button";
import { PosterArt } from "./poster-art";

export interface ShowPanelProps {
  show: ShowView;
  renderedAt: number;
  eager: boolean;
}

/** One show on the Originals page. On a phone the button comes right after the poster, so it needs no scrolling. */
export function ShowPanel({ show, renderedAt, eager }: ShowPanelProps) {
  const step = mainStep(show, useClock(renderedAt));
  const page = showPath(show.slug);
  const facts = [show.genre, `${show.total} episodes`, rhythmLabel(show.episodes)?.toLowerCase()];
  return (
    <article className="grid gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] lg:grid-rows-[auto_1fr] lg:gap-x-8">
      <header className="flex flex-col gap-1.5">
        <h2 className="text-(length:--text-section) leading-none text-fg">{show.title}</h2>
        <p className="text-sm text-fg-muted">{facts.filter(Boolean).join(", ")}</p>
      </header>
      <Link
        href={step.watch?.href ?? page}
        aria-label={step.watch ? `${step.watch.label} of ${show.title}` : `See ${show.title}`}
        className="block aspect-square overflow-hidden rounded-lg border border-border outline-none focus-visible:ring-2 focus-visible:ring-ring sm:aspect-[4/5] lg:order-first lg:row-span-2"
      >
        <PosterArt src={show.poster ?? step.cover} alt={`Poster of ${show.title}`} words={show.title} eager={eager} />
      </Link>
      <div className="flex flex-col gap-4">
        <div className="flex flex-wrap items-center gap-2 lg:order-last">
          <Link href={step.watch?.href ?? page} className={cn(buttonVariants({ size: "lg" }), "max-sm:flex-1")}>
            {step.watch?.label ?? `See ${show.title}`}
          </Link>
          {step.watch && (
            <Link href={page} className={buttonVariants({ variant: "ghost", size: "lg" })}>
              All episodes
            </Link>
          )}
        </div>
        <p className="text-pretty text-fg">{show.promise}</p>
        {step.line && <p className="text-sm text-fg-muted">{step.line}</p>}
      </div>
    </article>
  );
}

"use client";

import Link from "next/link";
import type { NextEpisode } from "@/features/originals/hooks/use-next-episode";
import { type EpisodeJoinPlacement, trackEpisodeJoinClick } from "@/lib/browser/ga4-originals";
import { cn } from "@/lib/utils";
import { buttonVariants } from "@/ui/button";
import { Spinner } from "@/ui/spinner";

export interface NextActionProps {
  show: string;
  next: NextEpisode;
  placement: EpisodeJoinPlacement;
  className?: string;
}

/** The button that leads to an episode: watch it, or join and come back to it. */
export function NextAction({ show, next, placement, className }: NextActionProps) {
  if (next.checking) return <Spinner size="md" label="Checking your account" className="my-3" />;
  if (!next.action) return null;
  const { href, label, isJoin } = next.action;
  const onClick = isJoin ? () => trackEpisodeJoinClick({ show, number: next.episode.number }, placement) : undefined;
  return (
    <Link href={href} onClick={onClick} className={cn(buttonVariants({ size: "lg" }), className)}>
      {label}
    </Link>
  );
}

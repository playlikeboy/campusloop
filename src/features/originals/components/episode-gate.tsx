"use client";

import Link from "next/link";
import { trackEpisodeJoinClick } from "@/lib/browser/ga4-originals";
import { joinHref } from "@/lib/courses/door";
import { type Access, joinLabel, whenLabel } from "@/lib/originals/schedule";
import { episodePath, type EpisodeView } from "@/lib/originals/view";
import { cn } from "@/lib/utils";
import { buttonVariants } from "@/ui/button";
import { Spinner } from "@/ui/spinner";
import { CountdownSticker } from "@/ui/stickers";
import { PosterArt } from "./poster-art";

export interface EpisodeGateProps {
  show: string;
  episode: EpisodeView;
  access: Access;
  checking: boolean;
  now: number;
}

/** The place of the player while this visitor cannot watch yet: the cover, the day, and how to see it earlier. */
export function EpisodeGate({ show, episode, access, checking, now }: EpisodeGateProps) {
  const path = episodePath(show, episode.number);
  const isJoin = access === "join" && !checking;
  return (
    <div className="flex size-full flex-col overflow-hidden bg-surface">
      <div className="min-h-0 flex-1">
        <PosterArt src={episode.cover} alt={`Cover of episode ${episode.number}`} words={episode.hook || `Episode ${episode.number}`} eager />
      </div>
      <div className="flex flex-col gap-3 border-t border-border bg-surface p-4">
        {checking && <Spinner size="md" label="Checking your account" className="mx-auto my-4" />}
        {access === "late" && <p className="text-fg">This episode is running late. It appears here as soon as it is ready.</p>}
        {access === "wait" && <CountdownSticker variant="flat" title={`Out ${whenLabel(episode.at, now)}`} target={episode.at} doneLabel="Any moment now" />}
        {isJoin && (
          <>
            <p className="text-fg">
              Out {whenLabel(episode.at, now)}. Members can watch it now, and joining is free.
            </p>
            <Link
              href={joinHref(path)}
              onClick={() => trackEpisodeJoinClick({ show, number: episode.number }, "episode_cover")}
              className={cn(buttonVariants({ size: "lg" }), "w-full")}
            >
              {joinLabel(now)}
            </Link>
            <p className="text-center text-sm text-fg-muted">
              Already a member?{" "}
              <Link href={`/sign-in?returnTo=${encodeURIComponent(path)}`} className="inline-block py-1 font-semibold text-brand-text underline-offset-4 hover:underline">
                Sign in
              </Link>
            </p>
          </>
        )}
      </div>
    </div>
  );
}

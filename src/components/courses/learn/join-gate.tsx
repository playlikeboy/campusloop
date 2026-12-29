"use client";

import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Sticker } from "@/components/ui/stickers";

interface JoinGateProps {
  /** Sign-up that comes back to the next lecture. */
  href: string;
  nextTitle: string;
  onJoin: () => void;
  onCancel: () => void;
}

/** Over the finished video when a guest has watched the last free lecture. */
export function JoinGate({ href, nextTitle, onJoin, onCancel }: JoinGateProps) {
  return (
    <section className="absolute inset-0 z-10 flex items-center justify-center bg-overlay p-3" aria-label="Keep going">
      <Sticker pop className="w-full max-w-sm p-4 text-center sm:p-5">
        <p className="sticker-caption text-xl text-fg">Keep going, it's free</p>
        <p className="mt-1.5 line-clamp-2 text-sm text-fg-muted">
          Next: {nextTitle}. An account saves your place.
        </p>
        <div className="mt-3 flex justify-center gap-2">
          <Button asChild>
            <Link href={href} onClick={onJoin}>
              Join and continue
            </Link>
          </Button>
          <Button variant="secondary" onClick={onCancel}>
            Not now
          </Button>
        </div>
      </Sticker>
    </section>
  );
}

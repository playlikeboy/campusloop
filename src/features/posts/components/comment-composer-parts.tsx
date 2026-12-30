"use client";

import { ArrowUp, Globe, Loader2, VenetianMask } from "lucide-react";
import type * as React from "react";

import { cn } from "@/lib/utils";

/**
 * Small pieces shared by every comment composer (the comments sheet, the inline
 * reply box and the comment permalink page), so they look and behave the same.
 */

/** Public / Anonymous switch. A pill that reads its current state and tints brand when anonymous. */
export function CommentAudienceToggle({
  anonymous,
  onToggle,
  className,
}: {
  anonymous: boolean;
  onToggle: () => void;
  className?: string;
}) {
  return (
    <button
      type="button"
      onClick={onToggle}
      aria-pressed={anonymous}
      title={anonymous ? "Anonymous comment. Tap to comment publicly" : "Public comment. Tap to comment anonymously"}
      className={cn(
        "relative inline-flex h-8 shrink-0 cursor-pointer items-center gap-1.5 rounded-full px-3 text-xs font-medium select-none",
        "transition-ui active:scale-[0.97] after:absolute after:-inset-y-1.5 after:inset-x-0 after:content-['']",
        "outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-bg",
        anonymous
          ? "bg-brand-subtle text-brand-text ring-1 ring-inset ring-brand-subtle-border"
          : "bg-surface-muted text-fg-muted hover:bg-surface-sunken hover:text-fg",
        className
      )}
    >
      {anonymous ? (
        <VenetianMask className="size-3.5 shrink-0" aria-hidden />
      ) : (
        <Globe className="size-3.5 shrink-0" aria-hidden />
      )}
      <span>{anonymous ? "Anonymous" : "Public"}</span>
    </button>
  );
}

/** Round send button that sits at the end of a comment field. Brand when there is text to send. */
export function CommentSendButton({
  ready,
  busy = false,
  label = "Send comment",
  className,
  ...props
}: Omit<React.ButtonHTMLAttributes<HTMLButtonElement>, "children"> & {
  /** There is text to send and nothing is in flight. */
  ready: boolean;
  busy?: boolean;
  label?: string;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      disabled={!ready || busy}
      className={cn(
        "inline-flex size-11 shrink-0 items-center justify-center rounded-full transition-ui",
        "outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-bg",
        ready && !busy
          ? "cursor-pointer bg-brand text-brand-fg hover:bg-brand-hover active:scale-95"
          : "cursor-not-allowed bg-surface-muted text-fg-subtle",
        className
      )}
      {...props}
    >
      {busy ? (
        <Loader2 className="size-4 animate-spin" aria-hidden />
      ) : (
        <ArrowUp className="size-5" strokeWidth={2.25} aria-hidden />
      )}
    </button>
  );
}

"use client";

import { Code2, ExternalLink } from "lucide-react";

interface CodePenEmbedProps {
  embedUrl: string;
  penId?: string;
  author?: string;
  rawUrl?: string;
}

export function CodePenEmbed({ embedUrl, penId, author, rawUrl }: CodePenEmbedProps) {
  return (
    <div
      className="mt-3 overflow-hidden rounded-lg border border-border bg-surface shadow-xs transition-ui hover:border-border"
      onClick={(e) => e.stopPropagation()}
    >
      <div className="flex items-center justify-between border-b border-border bg-surface-muted px-3.5 py-1.5">
        <div className="flex items-center gap-1.5 text-xs font-bold text-fg">
          <Code2 className="size-3.5 text-brand-text" />
          <span>CodePen</span>
          {author && <span className="text-xs font-normal text-fg-muted">by @{author}</span>}
        </div>
        {rawUrl && (
          <a
            href={rawUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="flex items-center gap-1 text-xs font-bold text-fg-muted hover:text-fg transition-colors"
          >
            <span>Edit on CodePen</span>
            <ExternalLink className="size-3 opacity-70" />
          </a>
        )}
      </div>

      <iframe
        src={embedUrl}
        height="320"
        width="100%"
        scrolling="no"
        frameBorder="no"
        loading="lazy"
        allowTransparency
        allowFullScreen
        className="w-full bg-surface"
      />
    </div>
  );
}

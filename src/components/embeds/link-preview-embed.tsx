"use client";

import { ExternalLink, Globe } from "lucide-react";
import useSWR from "swr";
import { fetcher } from "@/lib/api";
import { isMediaImageUrl } from "@/lib/embeds";
import { MEMBER_LINK_REL } from "@/lib/member-link-rel";

interface LinkPreviewEmbedProps {
  url: string;
}

interface OgData {
  url: string;
  title?: string;
  description?: string;
  image?: string;
  siteName?: string;
  favicon?: string;
}

export function LinkPreviewEmbed({ url }: LinkPreviewEmbedProps) {
  // If this URL is a direct media/image asset, never show as a link preview
  const isImage = isMediaImageUrl(url);

  const { data, isLoading } = useSWR<OgData>(
    isImage ? null : `/api/embed/preview?url=${encodeURIComponent(url)}`,
    fetcher,
    {
      revalidateOnFocus: false,
      dedupingInterval: 86400000,
    }
  );

  if (isImage) {
    return null;
  }

  if (isLoading) {
    return (
      <div className="mt-3 p-3 rounded-lg border border-border bg-surface-muted animate-pulse flex items-center gap-3">
        <div className="size-12 rounded-xl bg-surface-muted" />
        <div className="space-y-1.5 flex-1">
          <div className="h-3.5 bg-surface-muted rounded-md w-3/4" />
          <div className="h-3 bg-surface-muted rounded-md w-1/2" />
        </div>
      </div>
    );
  }

  let domain = "";
  try {
    domain = new URL(url).hostname.replace(/^www\./, "");
  } catch {
    domain = url;
  }

  // If no rich metadata exists, or title is merely the bare domain without image or description, do not render
  if (
    !data ||
    (!data.title && !data.description && !data.image) ||
    (!data.image && !data.description && (!data.title || data.title.toLowerCase() === domain.toLowerCase()))
  ) {
    return null;
  }

  return (
    <a
      href={url}
      target="_blank"
      rel={MEMBER_LINK_REL}
      onClick={(e) => e.stopPropagation()}
      className="mt-3 block overflow-hidden rounded-lg border border-border bg-surface hover:bg-surface-muted transition-ui shadow-xs group"
    >
      {data.image && (
        <div className="relative aspect-1.91/1 max-h-52 w-full overflow-hidden bg-surface-muted">
          <img
            src={data.image}
            alt={data.title || "Link Preview"}
            className="h-full w-full object-cover transition-transform duration-300"
            loading="lazy"
            onError={(e) => {
              (e.target as HTMLElement).style.display = "none";
            }}
          />
        </div>
      )}

      <div className="p-3.5 space-y-1">
        <div className="flex items-center gap-1.5 text-xs font-bold text-fg-muted">
          {data.favicon ? (
            <img
              src={data.favicon}
              alt=""
              className="size-3.5 rounded-xs"
              onError={(e) => {
                (e.target as HTMLElement).style.display = "none";
              }}
            />
          ) : (
            <Globe className="size-3.5 opacity-70" />
          )}
          <span className="truncate">{data.siteName || domain}</span>
          <ExternalLink className="size-3 ml-auto opacity-60 group-hover:opacity-100 transition-opacity" />
        </div>

        {data.title && (
          <h4 className="font-bold text-xs text-fg line-clamp-1 group-hover:underline">
            {data.title}
          </h4>
        )}

        {data.description && (
          <p className="text-xs text-fg-muted line-clamp-2 leading-relaxed">{data.description}</p>
        )}
      </div>
    </a>
  );
}

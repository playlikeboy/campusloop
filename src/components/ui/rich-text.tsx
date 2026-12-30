"use client";

import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  ExternalLink,
  Image as ImageIcon,
  MapPin,
  X,
  ZoomIn,
} from "lucide-react";
import Link from "next/link";
import type React from "react";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { PostEmbedRenderer } from "@/components/embeds/post-embed-renderer";
import { AudioPlayer } from "@/components/media/audio-player";
import { DocumentCard } from "@/components/media/document-card";
import { VideoPlayer } from "@/components/media/video-player";
import { hasAttachedVideoContent, isMediaImageUrl, isMediaVideoUrl } from "@/lib/embeds";
import { extractMediaAttachments } from "@/lib/media-attachments";
import { cleanPostHtml } from "@/lib/html-sanitize";
import { MEMBER_LINK_REL } from "@/lib/member-link-rel";
import {
  internalPath,
  isSafeHref,
  linkLabel,
  parseRichTextBlocks,
  splitTrailingPunctuation,
} from "@/lib/rich-text-blocks";
import { cn, formatImagePostDate } from "@/lib/utils";
import { MentionTag } from "@/components/ui/stickers";

interface RichTextProps {
  content: string;
  className?: string;
  disableEmbeds?: boolean;
  disableLinkPreview?: boolean;
  hasAttachedVideo?: boolean;
  onImageClick?: (url: string) => void;
  maxHeight?: number;
  createdAt?: string | Date | null;
  collegeName?: string | null;
}

export function RichText({
  content,
  className = "",
  disableEmbeds = false,
  disableLinkPreview = false,
  hasAttachedVideo = false,
  onImageClick,
  maxHeight,
  createdAt,
  collegeName,
}: RichTextProps) {
  const [selectedImage, setSelectedImage] = useState<string | null>(null);
  const [mounted, setMounted] = useState(false);
  const [isExpanded, setIsExpanded] = useState(false);
  const [isClamped, setIsClamped] = useState(false);
  const textContainerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    if (!selectedImage) return;

    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") {
        setSelectedImage(null);
      }
    }

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [selectedImage]);

  useEffect(() => {
    if (maxHeight && textContainerRef.current) {
      if (textContainerRef.current.scrollHeight > maxHeight + 8) {
        setIsClamped(true);
      } else {
        setIsClamped(false);
      }
    }
  }, [maxHeight, content]);

  if (!content) return null;

  const sanitizedContent = cleanPostHtml(content);

  const parsedMedia = extractMediaAttachments(sanitizedContent);

  const images = parsedMedia.attachments
    .filter((attachment) => attachment.type === "image")
    .map((attachment) => ({
      alt: attachment.label || "Attached image",
      url: attachment.url,
    }));

  const videos = parsedMedia.attachments
    .filter((attachment) => attachment.type === "video")
    .map((attachment) => ({
      title: attachment.label || "Campus Video Clip",
      url: attachment.url,
    }));

  const audios = parsedMedia.attachments
    .filter((attachment) => attachment.type === "audio")
    .map((attachment) => ({
      title: attachment.label || "Voice Memo",
      url: attachment.url,
    }));

  const documents = parsedMedia.attachments
    .filter((attachment) => attachment.type === "document")
    .map((attachment) => ({
      name: attachment.label || "Campus Study Notes",
      url: attachment.url,
      size: attachment.size,
    }));

  // Never expose internal media markers as user-authored text.
  const textWithoutMedia = parsedMedia.text;

  const hasVideoAttached =
    hasAttachedVideo ||
    videos.length > 0 ||
    hasAttachedVideoContent(sanitizedContent) ||
    hasAttachedVideoContent(content);

  function handleOpenImage(e: React.MouseEvent, url: string) {
    e.preventDefault();
    e.stopPropagation();
    if (e.nativeEvent && (e.nativeEvent as MouseEvent).stopImmediatePropagation) {
      (e.nativeEvent as MouseEvent).stopImmediatePropagation();
    }
    if (onImageClick) {
      onImageClick(url);
    } else {
      setSelectedImage(url);
    }
  }

  // Helper to parse links, hashtags, mentions, and bare URLs
  function parseText(text: string) {
    const tokenRegex =
      /(\*\*([^*\n]+?)\*\*|\[([^\]]+)\]\(((?:https?:\/\/|\/(?!\/))[^\s)]+)\)|https?:\/\/[^\s<]+|#[a-zA-Z0-9_]+|@[a-zA-Z0-9_\-.]+)/g;

    const parts: React.ReactNode[] = [];
    let lastIndex = 0;
    let tokenMatch: RegExpExecArray | null;

    while ((tokenMatch = tokenRegex.exec(text)) !== null) {
      if (tokenMatch.index > lastIndex) {
        parts.push(text.substring(lastIndex, tokenMatch.index));
      }

      let raw = tokenMatch[0];
      let trailing = "";

      if (raw.startsWith("**") && tokenMatch[2]) {
        // Markdown bold; the inside can still hold links, tags and mentions.
        parts.push(
          <strong key={`bold-${tokenMatch.index}`} className="font-semibold text-fg">
            {parseText(tokenMatch[2])}
          </strong>
        );
      } else if (raw.startsWith("[") && tokenMatch[3] && tokenMatch[4]) {
        // Markdown link: same-site targets stay in the app, others open a new tab.
        const href = tokenMatch[4];
        const inApp = internalPath(href);
        if (inApp !== null) {
          parts.push(
            <Link
              key={`link-${tokenMatch.index}`}
              href={inApp}
              onClick={(e) => e.stopPropagation()}
              className="text-brand-text font-semibold hover:underline"
            >
              {parseText(tokenMatch[3])}
            </Link>
          );
        } else if (isSafeHref(href)) {
          parts.push(
            <a
              key={`link-${tokenMatch.index}`}
              href={href}
              target="_blank"
              rel={MEMBER_LINK_REL}
              onClick={(e) => e.stopPropagation()}
              className="text-brand-text font-semibold hover:underline"
            >
              {tokenMatch[3]}
              <ExternalLink className="ml-0.5 inline size-3 align-baseline opacity-70" aria-hidden />
            </a>
          );
        } else {
          parts.push(tokenMatch[3]);
        }
      } else if (raw.startsWith("http://") || raw.startsWith("https://")) {
        // "see https://x.com/a." keeps the full stop as text, not in the link.
        ({ url: raw, trailing } = splitTrailingPunctuation(raw));

        // If this URL is already an attached image, video, audio, or document, do not render again
        const isAlreadyAttached =
          images.some((img) => img.url === raw) ||
          videos.some((vid) => vid.url === raw) ||
          audios.some((aud) => aud.url === raw) ||
          documents.some((doc) => doc.url === raw);

        if (isAlreadyAttached) {
          if (trailing) parts.push(trailing);
          lastIndex = tokenRegex.lastIndex;
          continue;
        }

        // Standalone Media URL detection
        const isImageUrl = isMediaImageUrl(raw);
        const isVideoUrl = isMediaVideoUrl(raw);
        const isAudioUrl = /\.(mp3|wav|m4a|ogg)($|\?)/i.test(raw) || raw.includes("/api/files/r2/audio/");
        const isPdfUrl = /\.(pdf)($|\?)/i.test(raw) || raw.includes("/api/files/r2/documents/");

        if (isImageUrl) {
          const formattedDate = formatImagePostDate(createdAt);
          parts.push(
            <div
              key={`img-bare-${tokenMatch.index}`}
              className="my-2 block no-card-nav relative group rounded-lg overflow-hidden border border-border bg-surface-muted shadow-xs max-w-lg cursor-pointer"
              data-no-nav="true"
              onClick={(e) => handleOpenImage(e, raw)}
              onPointerDown={(e) => e.stopPropagation()}
            >
              <img
                src={raw}
                alt="Shared media"
                data-no-nav="true"
                className="w-full max-h-96 object-cover group-hover:scale-[1.01] transition-transform duration-300"
                loading="lazy"
              />
              {/* Bottom Vignette Gradient */}
              {(formattedDate || collegeName) && (
                <div className="pointer-events-none absolute inset-x-0 bottom-0 h-28 bg-gradient-to-t from-black/85 via-black/45 to-transparent" />
              )}
              {/* Stamped Metadata Overlay: Time & College with shadows */}
              {(formattedDate || collegeName) && (
                <div className="pointer-events-none absolute bottom-3 left-3.5 z-10 space-y-0.5 select-none text-white drop-shadow-[0_2px_4px_rgba(0,0,0,0.95)]">
                  {formattedDate && (
                    <div className="flex items-center gap-1.5 text-xs font-semibold text-white drop-shadow-[0_2px_4px_rgba(0,0,0,0.95)]">
                      <ImageIcon className="size-3.5 shrink-0 opacity-90 drop-shadow" />
                      <span>{formattedDate}</span>
                    </div>
                  )}
                  {collegeName && (
                    <div className="flex items-center gap-1.5 text-xs font-semibold text-white drop-shadow-[0_2px_4px_rgba(0,0,0,0.95)]">
                      <MapPin className="size-3.5 shrink-0 opacity-90 drop-shadow" />
                      <span>{collegeName}</span>
                    </div>
                  )}
                </div>
              )}
              <div className="absolute inset-0 bg-black/0 group-hover:bg-black/20 transition-colors flex items-center justify-center opacity-0 group-hover:opacity-100 pointer-events-none">
                <span className="p-2 rounded-full bg-black/60 text-white">
                  <ZoomIn className="size-4" />
                </span>
              </div>
            </div>
          );
        } else if (isVideoUrl) {
          parts.push(
            <div key={`video-bare-${tokenMatch.index}`} className="my-2">
              <VideoPlayer src={raw} />
            </div>
          );
        } else if (isAudioUrl) {
          parts.push(
            <div key={`audio-bare-${tokenMatch.index}`} className="my-2">
              <AudioPlayer src={raw} />
            </div>
          );
        } else if (isPdfUrl) {
          parts.push(
            <div key={`doc-bare-${tokenMatch.index}`} className="my-2">
              <DocumentCard url={raw} name="Campus Document.pdf" />
            </div>
          );
        } else {
          const inApp = internalPath(raw);
          parts.push(
            inApp !== null ? (
              <Link
                key={`url-${tokenMatch.index}`}
                href={inApp}
                onClick={(e) => e.stopPropagation()}
                className="text-brand-text font-semibold hover:underline [overflow-wrap:anywhere]"
              >
                {linkLabel(raw)}
              </Link>
            ) : (
              <a
                key={`url-${tokenMatch.index}`}
                href={raw}
                target="_blank"
                rel={MEMBER_LINK_REL}
                onClick={(e) => e.stopPropagation()}
                title={raw}
                className="text-brand-text font-semibold hover:underline [overflow-wrap:anywhere]"
              >
                {linkLabel(raw)}
              </a>
            )
          );
        }
        if (trailing) parts.push(trailing);
      } else if (raw.startsWith("#")) {
        const tag = raw.slice(1);
        parts.push(
          <Link
            key={`tag-${tokenMatch.index}`}
            href={`/hashtag/${tag}`}
            onClick={(e) => e.stopPropagation()}
            className="text-brand-text font-bold hover:underline cursor-pointer"
          >
            {raw}
          </Link>
        );
      } else if (raw.startsWith("@")) {
        const username = raw.slice(1);
        parts.push(
          <MentionTag
            key={`mention-${tokenMatch.index}`}
            username={username}
            href={`/@${username}`}
            size="sm"
            onClick={(e) => e.stopPropagation()}
            className="align-baseline"
          />
        );
      }

      lastIndex = tokenRegex.lastIndex;
    }

    if (lastIndex < text.length) {
      parts.push(text.substring(lastIndex));
    }

    return parts;
  }

  return (
    <div className={`w-full min-w-0 max-w-full space-y-2 leading-relaxed ${className}`}>
      {/* Render Text Body */}
      {textWithoutMedia && (
        <div className="relative">
          <div
            ref={textContainerRef}
            className={cn(
              "w-full min-w-0 max-w-full space-y-2.5 break-words [overflow-wrap:anywhere]",
              maxHeight && isClamped && !isExpanded && "overflow-hidden relative"
            )}
            style={maxHeight && isClamped && !isExpanded ? { maxHeight: `${maxHeight}px` } : undefined}
          >
            {parseRichTextBlocks(textWithoutMedia).map((block, blockIdx) => {
              const key = `block-${blockIdx}`;
              if (block.type === "heading") {
                return (
                  <div key={key} className="font-bold text-fg">
                    {parseText(block.text)}
                  </div>
                );
              }
              if (block.type === "list") {
                const ListTag = block.ordered ? "ol" : "ul";
                return (
                  <ListTag
                    key={key}
                    className={cn(
                      "space-y-1.5 pl-5 marker:text-fg-muted",
                      block.ordered ? "list-decimal marker:font-semibold" : "list-disc"
                    )}
                  >
                    {block.items.map((item, itemIdx) => (
                      <li key={`${key}-${itemIdx}`} className="pl-0.5">
                        {parseText(item)}
                      </li>
                    ))}
                  </ListTag>
                );
              }
              return (
                <div key={key} className="whitespace-pre-wrap">
                  {parseText(block.text)}
                </div>
              );
            })}
            {maxHeight && isClamped && !isExpanded && (
              <div className="pointer-events-none absolute inset-x-0 bottom-0 h-12 bg-linear-to-t from-surface via-surface/80 to-transparent" />
            )}
          </div>

          {maxHeight && isClamped && (
            <button
              type="button"
              onClick={(e) => {
                e.preventDefault();
                e.stopPropagation();
                setIsExpanded((prev) => !prev);
              }}
              className="mt-1.5 inline-flex items-center gap-1 text-xs font-bold text-brand-text hover:underline cursor-pointer select-none"
            >
              <span>{isExpanded ? "Show less" : "Show more"}</span>
              {isExpanded ? <ChevronUp className="size-3.5" /> : <ChevronDown className="size-3.5" />}
            </button>
          )}
        </div>
      )}

      {/* Render Attached Videos */}
      {videos.map((vid, idx) => (
        <div key={`vid-${idx}`} className="my-2">
          <VideoPlayer src={vid.url} />
        </div>
      ))}

      {/* Render Attached Audio / Voice Notes */}
      {audios.map((aud, idx) => (
        <div key={`aud-${idx}`} className="my-2">
          <AudioPlayer src={aud.url} title={aud.title} />
        </div>
      ))}

      {/* Render Attached Notes / PDFs */}
      {documents.map((doc, idx) => (
        <div key={`doc-${idx}`} className="my-2">
          <DocumentCard url={doc.url} name={doc.name} size={doc.size} />
        </div>
      ))}

      {/* Render Images / Multi-Image Carousel */}
      {images.length > 0 && (
        <ImageCarousel
          images={images}
          onOpenImage={handleOpenImage}
          createdAt={createdAt}
          collegeName={collegeName}
        />
      )}

      {/* Rich Embeds */}
      {!disableEmbeds && (
        <PostEmbedRenderer
          content={textWithoutMedia}
          hasAttachedVideo={hasVideoAttached}
          disableLinkPreview={disableLinkPreview}
        />
      )}

      {/* Fullscreen Lightbox Modal for Images */}
      {mounted &&
        selectedImage &&
        createPortal(
          <div
            className="fixed inset-0 z-(--z-modal) bg-black/95 flex flex-col items-center justify-between p-4 select-none animate-in fade-in duration-200"
            onClick={(e) => {
              e.preventDefault();
              e.stopPropagation();
              setSelectedImage(null);
            }}
            onPointerDown={(e) => e.stopPropagation()}
          >
            <div
              className="w-full max-w-4xl flex items-center justify-between px-2 pt-2 z-10"
              onClick={(e) => e.stopPropagation()}
            >
              <span className="text-xs font-semibold text-white/60">Image Preview</span>
              <div className="flex items-center gap-2">
                <a
                  href={selectedImage}
                  target="_blank"
                  rel="noopener noreferrer"
                  download
                  onClick={(e) => e.stopPropagation()}
                  className="flex size-9 items-center justify-center rounded-full bg-white/10 text-white hover:bg-white/20 transition-colors cursor-pointer"
                  title="Open full resolution"
                  aria-label="Open in new tab"
                >
                  <ExternalLink className="size-4" />
                </a>
                <button
                  type="button"
                  onClick={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    setSelectedImage(null);
                  }}
                  className="flex size-9 items-center justify-center rounded-full bg-white/10 text-white hover:bg-white/20 transition-colors cursor-pointer"
                  aria-label="Close image preview"
                >
                  <X className="size-5" />
                </button>
              </div>
            </div>

            <div
              className="flex-1 flex items-center justify-center w-full max-w-5xl overflow-hidden py-4"
              onClick={(e) => {
                e.preventDefault();
                e.stopPropagation();
                setSelectedImage(null);
              }}
            >
              <img
                src={selectedImage}
                alt="Expanded view"
                className="max-h-[85vh] max-w-[95vw] object-contain rounded-lg shadow-2xl transition-transform"
                onClick={(e) => e.stopPropagation()}
              />
            </div>

            <div className="pb-2 text-center text-xs text-white/50" onClick={(e) => e.stopPropagation()}>
              Tap anywhere outside image to close · Press Esc
            </div>
          </div>,
          document.body
        )}
    </div>
  );
}

interface ImageCarouselProps {
  images: { alt: string; url: string }[];
  onOpenImage: (e: React.MouseEvent, url: string) => void;
  createdAt?: string | Date | null;
  collegeName?: string | null;
}

function ImageCarousel({ images, onOpenImage, createdAt, collegeName }: ImageCarouselProps) {
  const [currentIndex, setCurrentIndex] = useState(0);
  const [touchStartX, setTouchStartX] = useState<number | null>(null);
  const formattedDate = formatImagePostDate(createdAt);

  if (images.length === 1) {
    const single = images[0];
    return (
      <div
        className="relative group rounded-lg overflow-hidden border border-border bg-surface-muted shadow-xs max-w-lg cursor-pointer no-card-nav"
        data-no-nav="true"
        onClick={(e) => onOpenImage(e, single.url)}
        onPointerDown={(e) => e.stopPropagation()}
      >
        <img
          src={single.url}
          alt={single.alt}
          data-no-nav="true"
          className="w-full max-h-96 object-cover group-hover:scale-[1.01] transition-transform duration-300"
          loading="lazy"
          onError={(e) => {
            (e.target as HTMLElement).style.display = "none";
          }}
        />

        {/* Bottom Vignette Gradient */}
        {(formattedDate || collegeName) && (
          <div className="pointer-events-none absolute inset-x-0 bottom-0 h-28 bg-gradient-to-t from-black/85 via-black/45 to-transparent" />
        )}

        {/* Stamped Metadata Overlay: Time & College with shadows */}
        {(formattedDate || collegeName) && (
          <div className="pointer-events-none absolute bottom-3 left-3.5 z-10 space-y-0.5 select-none text-white drop-shadow-[0_2px_4px_rgba(0,0,0,0.95)]">
            {formattedDate && (
              <div className="flex items-center gap-1.5 text-xs font-semibold text-white drop-shadow-[0_2px_4px_rgba(0,0,0,0.95)]">
                <ImageIcon className="size-3.5 shrink-0 opacity-90 drop-shadow" />
                <span>{formattedDate}</span>
              </div>
            )}
            {collegeName && (
              <div className="flex items-center gap-1.5 text-xs font-semibold text-white drop-shadow-[0_2px_4px_rgba(0,0,0,0.95)]">
                <MapPin className="size-3.5 shrink-0 opacity-90 drop-shadow" />
                <span>{collegeName}</span>
              </div>
            )}
          </div>
        )}

        <div className="absolute inset-0 bg-black/0 group-hover:bg-black/20 transition-colors flex items-center justify-center opacity-0 group-hover:opacity-100 pointer-events-none">
          <span className="p-2 rounded-full bg-black/60 text-white">
            <ZoomIn className="size-4" />
          </span>
        </div>
      </div>
    );
  }

  const prev = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setCurrentIndex((i) => (i > 0 ? i - 1 : images.length - 1));
  };

  const next = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setCurrentIndex((i) => (i < images.length - 1 ? i + 1 : 0));
  };

  const handleTouchStart = (e: React.TouchEvent) => {
    setTouchStartX(e.touches[0].clientX);
  };

  const handleTouchEnd = (e: React.TouchEvent) => {
    if (touchStartX === null) return;
    const touchEndX = e.changedTouches[0].clientX;
    const diff = touchStartX - touchEndX;
    if (diff > 40) {
      setCurrentIndex((i) => (i < images.length - 1 ? i + 1 : 0));
    } else if (diff < -40) {
      setCurrentIndex((i) => (i > 0 ? i - 1 : images.length - 1));
    }
    setTouchStartX(null);
  };

  return (
    <div
      className="relative rounded-lg overflow-hidden border border-border bg-black/5 dark:bg-surface-muted shadow-xs max-w-lg select-none no-card-nav group"
      data-no-nav="true"
      onPointerDown={(e) => e.stopPropagation()}
      onTouchStart={handleTouchStart}
      onTouchEnd={handleTouchEnd}
    >
      <div
        className="relative w-full aspect-4/3 sm:aspect-16/10 cursor-pointer overflow-hidden flex items-center justify-center bg-black/20"
        onClick={(e) => onOpenImage(e, images[currentIndex].url)}
      >
        <img
          src={images[currentIndex].url}
          alt={images[currentIndex].alt}
          data-no-nav="true"
          className="w-full h-full object-contain transition-opacity duration-300"
          loading="lazy"
        />

        {/* Bottom Vignette Gradient */}
        {(formattedDate || collegeName) && (
          <div className="pointer-events-none absolute inset-x-0 bottom-0 h-28 bg-gradient-to-t from-black/85 via-black/45 to-transparent" />
        )}

        {/* Stamped Metadata Overlay: Time & College with shadows */}
        {(formattedDate || collegeName) && (
          <div className="pointer-events-none absolute bottom-3 left-3.5 z-10 space-y-0.5 select-none text-white drop-shadow-[0_2px_4px_rgba(0,0,0,0.95)]">
            {formattedDate && (
              <div className="flex items-center gap-1.5 text-xs font-semibold text-white drop-shadow-[0_2px_4px_rgba(0,0,0,0.95)]">
                <ImageIcon className="size-3.5 shrink-0 opacity-90 drop-shadow" />
                <span>{formattedDate}</span>
              </div>
            )}
            {collegeName && (
              <div className="flex items-center gap-1.5 text-xs font-semibold text-white drop-shadow-[0_2px_4px_rgba(0,0,0,0.95)]">
                <MapPin className="size-3.5 shrink-0 opacity-90 drop-shadow" />
                <span>{collegeName}</span>
              </div>
            )}
          </div>
        )}

        <div className="absolute inset-0 bg-black/0 group-hover:bg-black/15 transition-colors flex items-center justify-center opacity-0 group-hover:opacity-100 pointer-events-none">
          <span className="p-2 rounded-full bg-black/60 text-white">
            <ZoomIn className="size-4" />
          </span>
        </div>
      </div>

      <div className="absolute top-3 right-3 rounded-full bg-black/65 px-2.5 py-0.5 text-[11px] font-bold text-white shadow-xs pointer-events-none">
        {currentIndex + 1}/{images.length}
      </div>

      <button
        type="button"
        aria-label="Previous image"
        onClick={prev}
        className="absolute left-2 top-1/2 -translate-y-1/2 rounded-full bg-black/50 hover:bg-black/75 text-white p-1.5 transition-opacity opacity-80 group-hover:opacity-100 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <ChevronLeft className="size-4" />
      </button>

      <button
        type="button"
        aria-label="Next image"
        onClick={next}
        className="absolute right-2 top-1/2 -translate-y-1/2 rounded-full bg-black/50 hover:bg-black/75 text-white p-1.5 transition-opacity opacity-80 group-hover:opacity-100 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <ChevronRight className="size-4" />
      </button>

      <div className="absolute bottom-2.5 left-1/2 -translate-x-1/2 flex items-center gap-1.5 p-1 rounded-full bg-black/40 pointer-events-none">
        {images.map((_, idx) => (
          <span
            key={idx}
            className={`size-1.5 rounded-full transition-[opacity,transform] ${
              idx === currentIndex ? "bg-white scale-125" : "bg-white/50 scale-75"
            }`}
          />
        ))}
      </div>
    </div>
  );
}

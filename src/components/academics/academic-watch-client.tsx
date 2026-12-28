"use client";

import { ArrowLeft, Check, ExternalLink, FileText, Play } from "lucide-react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import type { AcademicModule } from "@/db/schema/academic-resources";
import { flattenModules } from "@/lib/academics/modules";
import { VideoPlayer } from "@/components/video-player/video-player";
import { getYoutubeEmbedInfo, isYoutubeUrl } from "@/lib/academics/youtube";
import { cn } from "@/lib/utils";

interface AcademicWatchClientProps {
  resourceId: string;
  title: string;
  subjectCode: string;
  modules: AcademicModule[];
  /** The resource's own link, played when it has no module items (a single-video resource). */
  fallbackUrl?: string | null;
}

function getWatchedStorageKey(resourceId: string): string {
  return `campusloop_academic_watched_${resourceId}`;
}

function readWatched(resourceId: string): Set<string> {
  if (typeof window === "undefined") return new Set();
  try {
    const raw = window.localStorage.getItem(getWatchedStorageKey(resourceId));
    return raw ? new Set(JSON.parse(raw)) : new Set();
  } catch {
    return new Set();
  }
}

export function AcademicWatchClient({
  resourceId,
  title,
  subjectCode,
  modules,
  fallbackUrl,
}: AcademicWatchClientProps) {
  const searchParams = useSearchParams();
  const flat = useMemo(() => flattenModules(modules), [modules]);
  const firstVideo = flat.find((f) => isYoutubeUrl(f.attachment.url));

  const requestedId = searchParams.get("a");
  const initial =
    (requestedId && flat.find((f) => f.attachment.id === requestedId)) || firstVideo || flat[0] || null;

  const [activeId, setActiveId] = useState<string | null>(initial?.attachment.id || null);
  const [watched, setWatched] = useState<Set<string>>(() => readWatched(resourceId));

  const active = flat.find((f) => f.attachment.id === activeId) || null;
  const fallbackVideo = !active && fallbackUrl && isYoutubeUrl(fallbackUrl) ? fallbackUrl : null;
  const isActiveVideo = active ? isYoutubeUrl(active.attachment.url) : Boolean(fallbackVideo);
  const ytInfo = useMemo(
    () => getYoutubeEmbedInfo(active?.attachment.url || fallbackVideo || ""),
    [active, fallbackVideo]
  );

  useEffect(() => {
    if (!activeId) return;
    setWatched((prev) => {
      if (prev.has(activeId)) return prev;
      const next = new Set(prev);
      next.add(activeId);
      try {
        window.localStorage.setItem(getWatchedStorageKey(resourceId), JSON.stringify(Array.from(next)));
      } catch {}
      return next;
    });
  }, [activeId, resourceId]);

  const completedCount = flat.filter((f) => watched.has(f.attachment.id)).length;

  return (
    <div className="min-h-dvh bg-background max-sm:-mx-4">
      {/* Top bar */}
      <div className="border-b border-border bg-surface sticky top-(--app-bar-h) z-20">
        <div className="mx-auto flex h-14 max-w-7xl items-center justify-between gap-3 px-2 sm:px-5">
          <div className="flex items-center gap-3 min-w-0">
            <Link
              href={`/academics/study-material/${resourceId}`}

              aria-label="Back to the study material"
              className="flex size-11 shrink-0 items-center justify-center rounded-full text-fg-muted transition-colors hover:bg-surface-muted hover:text-fg"
            >
              <ArrowLeft className="size-5" aria-hidden />
            </Link>
            <div className="min-w-0">
              <p className="text-xs font-mono font-bold text-primary">{subjectCode}</p>
              <h1 className="text-sm font-bold text-foreground truncate">{title}</h1>
            </div>
          </div>
          {flat.length > 0 && (
            <span className="text-xs font-bold text-muted-foreground shrink-0 tabular-nums">
              {completedCount}/{flat.length} viewed
            </span>
          )}
        </div>
      </div>

      <div className="mx-auto grid max-w-7xl grid-cols-1 items-start lg:grid-cols-12 lg:gap-5 lg:px-5 lg:py-5">
        {/* Main stage: player + notes. Phones: the player runs edge to edge and stays pinned. */}
        <div className="lg:col-span-8">
          <div className="sticky top-[calc(var(--app-bar-h)+3.5rem)] z-10 overflow-hidden bg-black lg:static lg:rounded-lg">
            {isActiveVideo && (ytInfo.videoId || ytInfo.playlistId) ? (
              <VideoPlayer
                key={active?.attachment.id}
                source={{
                  kind: "youtube",
                  videoId: ytInfo.videoId ?? undefined,
                  playlistId: ytInfo.playlistId ?? undefined,
                }}
                title={active?.attachment.title || title}
                keyboard="global"
              />
            ) : (
              <div className="flex aspect-video w-full flex-col items-center justify-center gap-3 bg-surface-sunken p-6 text-center text-fg-muted">
                <FileText className="size-8" aria-hidden />
                <p className="text-sm font-semibold">This one is a file, not a video.</p>
                {active && (
                  <a
                    href={active.attachment.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex min-h-11 items-center gap-1.5 rounded-full bg-brand px-4 text-sm font-semibold text-brand-fg transition-ui hover:bg-brand-hover"
                  >
                    <span>Open file</span>
                    <ExternalLink className="size-3" aria-hidden />
                  </a>
                )}
              </div>
            )}
          </div>

          <div className="space-y-1 border-b border-border px-4 py-3 lg:border-0 lg:px-0">
            <h2 className="text-base font-bold text-fg">{active?.attachment.title || title}</h2>
            <p className="text-xs font-semibold text-fg-muted">{active?.moduleTitle}</p>
            {active?.attachment.description ? (
              <p className="whitespace-pre-line pt-1 text-sm leading-relaxed text-fg">
                {active.attachment.description}
              </p>
            ) : null}
          </div>
        </div>

        {/* Sidebar: course content / curriculum */}
        {flat.length > 0 && (
        <aside className="overflow-hidden lg:col-span-4 lg:rounded-lg lg:border lg:border-border lg:bg-surface">
          <div className="border-b border-border px-4 py-3">
            <h3 className="text-xs font-bold text-foreground">Course Content</h3>
            <p className="text-xs text-muted-foreground">
              {modules.length} {modules.length === 1 ? "module" : "modules"} · {flat.length} items
            </p>
          </div>
          <div className="lg:max-h-[70vh] lg:overflow-y-auto">
            {modules.map((mod, mIdx) => (
              <div key={mod.id} className="border-b border-border/20 last:border-b-0">
                <div className="px-4 py-2 bg-muted/20 text-xs font-bold text-foreground">
                  {mod.title?.trim() || `Module ${mIdx + 1}`}
                </div>
                {mod.attachments.map((att) => {
                  const isVideo = isYoutubeUrl(att.url);
                  const isActive = att.id === activeId;
                  const isWatched = watched.has(att.id);
                  return (
                    <button
                      key={att.id}
                      type="button"
                      onClick={() => {
                        setActiveId(att.id);
                      }}
                      className={cn(
                        "flex min-h-11 w-full cursor-pointer items-center gap-2.5 px-4 py-2.5 text-left transition-colors",
                        isActive ? "bg-primary/10" : "hover:bg-muted/40"
                      )}
                    >
                      <span
                        className={cn(
                          "flex size-5 items-center justify-center rounded-full border shrink-0",
                          isWatched
                            ? "bg-success-subtle border-success/40 text-success"
                            : "border-border/50 text-muted-foreground"
                        )}
                      >
                        {isWatched ? (
                          <Check className="size-3 stroke-[3]" />
                        ) : isVideo ? (
                          <Play className="size-2.5 fill-current" />
                        ) : (
                          <FileText className="size-2.5" />
                        )}
                      </span>
                      <span
                        className={cn(
                          "line-clamp-2 flex-1 text-sm",
                          isActive ? "font-bold text-primary" : "font-semibold text-foreground"
                        )}
                      >
                        {att.title}
                      </span>
                    </button>
                  );
                })}
              </div>
            ))}
          </div>
        </aside>
        )}
      </div>
    </div>
  );
}

"use client";

import { ArrowLeft, Check, ExternalLink, FileText, Play } from "lucide-react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { BOARD_COLUMN } from "@/features/shell/components/board-page";
import type { AcademicModule } from "@/server/db/schema/academic-resources";
import { flattenModules } from "@/lib/academics/modules";
import { VideoPlayer } from "@/features/video-player/components/video-player";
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
  const [watched, setWatched] = useState<Set<string>>(() => new Set());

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
      // Read here, not in the first render: the server has no history and the two would not match.
      const next = new Set([...readWatched(resourceId), ...prev]);
      next.add(activeId);
      try {
        window.localStorage.setItem(getWatchedStorageKey(resourceId), JSON.stringify(Array.from(next)));
      } catch {}
      return next;
    });
  }, [activeId, resourceId]);

  const completedCount = flat.filter((f) => watched.has(f.attachment.id)).length;

  return (
    <div className={cn(BOARD_COLUMN, "min-h-dvh max-w-6xl pb-24")}>
      <div className="sticky top-(--app-bar-h) z-20 bg-bg">
        <div className="flex h-14 items-center justify-between gap-3 pr-4 pl-1.5 sm:px-0">
          <div className="flex items-center gap-3 min-w-0">
            <Link
              href={`/academics/study-material/${resourceId}`}

              aria-label="Back to the study material"
              className="flex size-11 shrink-0 items-center justify-center rounded-full text-fg-muted transition-colors hover:bg-surface-muted hover:text-fg"
            >
              <ArrowLeft className="size-5" aria-hidden />
            </Link>
            <div className="min-w-0">
              <p className="text-xs text-fg-muted">{subjectCode}</p>
              <h1 className="truncate text-lg text-fg">{title}</h1>
            </div>
          </div>
          {flat.length > 0 && (
            <span className="shrink-0 text-sm text-fg-muted tabular-nums">
              {completedCount}/{flat.length} viewed
            </span>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 items-start gap-2 sm:gap-3 lg:grid-cols-12 lg:gap-6">
        {/* Main stage: player + notes. Phones: the player runs edge to edge and stays pinned. */}
        <div className="board-sheet lg:col-span-8">
          <div className="sticky top-[calc(var(--app-bar-h)+3.5rem)] z-10 overflow-hidden bg-black sm:rounded-t-lg lg:static">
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

          <div className="space-y-1 p-4 sm:p-5">
            <h2 className="text-xl text-fg">{active?.attachment.title || title}</h2>
            <p className="text-sm text-fg-muted">{active?.moduleTitle}</p>
            {active?.attachment.description ? (
              <p className="whitespace-pre-line pt-1 text-sm leading-relaxed text-fg">
                {active.attachment.description}
              </p>
            ) : null}
          </div>
        </div>

        {/* Sidebar: course content / curriculum */}
        {flat.length > 0 && (
        <aside className="overflow-hidden board-sheet lg:col-span-4" aria-label="Files">
          <div className="border-b border-border px-4 py-3">
            <h2 className="text-lg text-fg">In this pack</h2>
            <p className="text-sm text-fg-muted">
              {modules.length} {modules.length === 1 ? "module" : "modules"} · {flat.length}{" "}
              {flat.length === 1 ? "item" : "items"}
            </p>
          </div>
          <div className="lg:max-h-[70vh] lg:overflow-y-auto">
            {modules.map((mod, mIdx) => (
              <div key={mod.id} className="border-b border-border last:border-b-0">
                <div className="px-4 pt-3 pb-1 text-sm font-semibold text-fg-muted">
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
                        isActive ? "bg-brand-subtle" : "hover:bg-surface-muted"
                      )}
                    >
                      <span
                        className={cn(
                          "flex size-5 items-center justify-center rounded-full border shrink-0",
                          isWatched
                            ? "bg-success-subtle border-success/40 text-success"
                            : "border-border text-fg-muted"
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
                          isActive ? "font-bold text-brand-text" : "font-semibold text-fg"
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

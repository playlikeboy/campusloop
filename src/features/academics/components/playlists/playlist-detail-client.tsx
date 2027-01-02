"use client";

import {
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  FolderPlus,
  Layers,
  Lightbulb,
  Link2,
  Loader2,
  Share2,
  Star,
} from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { AcademicPdfViewer } from "@/features/academics/components/academic-pdf-viewer";
import { playlistCoverClass } from "@/features/academics/lib/playlist-cover";
import { BOARD_COLUMN } from "@/features/shell/components/board-page";
import { Avatar, AvatarFallback, AvatarImage } from "@/ui/avatar";
import { Button } from "@/ui/button";
import { EmptyState } from "@/ui/empty-state";
import { haptics } from "@/lib/browser/haptics";
import { sounds } from "@/lib/browser/sounds";
import { cn, initialOf } from "@/lib/utils";
import { stripEmptyParens } from "@/lib/academics/display";

interface PlaylistItemData {
  id: string;
  sectionName: string;
  sortOrder: number;
  curatorNote?: string | null;
  resource: {
    id: string;
    title: string;
    description?: string | null;
    subjectCode: string;
    subjectName: string;
    branch: string;
    semester: number;
    resourceType: string;
    fileUrl?: string | null;
    driveUrl?: string | null;
    upvotesCount: number;
    downloadsCount: number;
    viewsCount: number;
    isVerified: boolean;
  };
}

interface PlaylistDetailData {
  id: string;
  slug: string;
  title: string;
  description?: string | null;
  category: string;
  branch: string;
  semester?: number | null;
  coverGradient: string;
  starsCount: number;
  viewsCount: number;
  itemsCount: number;
  isStarred: boolean;
  isOwner: boolean;
  creator: {
    id: string;
    displayName: string;
    username: string;
    avatarUrl?: string | null;
    role?: string;
    isVerified?: boolean;
  };
  institution?: {
    id: string;
    name: string;
    shortName?: string | null;
  } | null;
}

export function PlaylistDetailClient({ slugOrId }: { slugOrId: string }) {
  const [playlist, setPlaylist] = useState<PlaylistDetailData | null>(null);
  const [items, setItems] = useState<PlaylistItemData[]>([]);
  const [activeIndex, setActiveIndex] = useState<number>(0);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [isStarring, setIsStarring] = useState<boolean>(false);
  const [isQueueOpen, setIsQueueOpen] = useState<boolean>(true);

  // Load playlist data
  useEffect(() => {
    let isMounted = true;
    setIsLoading(true);

    fetch(`/api/academics/playlists/${encodeURIComponent(slugOrId)}`)
      .then(async (res) => {
        if (!res.ok) throw new Error("Playlist not found");
        return res.json();
      })
      .then((data: any) => {
        if (!isMounted) return;
        setPlaylist(data.playlist);
        setItems(data.items || []);
        setActiveIndex(0);
      })
      .catch((err) => {
        console.error("Error loading playlist:", err);
        toast.error("Couldn't load this playlist. Try again.");
      })
      .finally(() => {
        if (isMounted) setIsLoading(false);
      });

    return () => {
      isMounted = false;
    };
  }, [slugOrId]);

  // Keyboard navigation for previous/next document
  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      if (e.key === "ArrowRight" || e.key === "j") {
        nextItem();
      } else if (e.key === "ArrowLeft" || e.key === "k") {
        prevItem();
      }
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  });

  function nextItem() {
    if (activeIndex < items.length - 1) {
      setActiveIndex((i) => i + 1);
    }
  }

  function prevItem() {
    if (activeIndex > 0) {
      setActiveIndex((i) => i - 1);
    }
  }

  async function handleStar() {
    if (!playlist || isStarring) return;
    haptics.medium();
    setIsStarring(true);

    const prevStarred = playlist.isStarred;
    const prevCount = playlist.starsCount;

    setPlaylist((p) =>
      p
        ? {
            ...p,
            isStarred: !prevStarred,
            starsCount: prevStarred ? Math.max(0, prevCount - 1) : prevCount + 1,
          }
        : null
    );

    try {
      const res = await fetch(`/api/academics/playlists/${playlist.id}/star`, { method: "POST" });
      if (!res.ok) {
        if (res.status === 401) {
          toast.error("Sign in to save playlists.");
        } else {
          toast.error("Couldn't save this playlist. Try again.");
        }
        setPlaylist((p) => (p ? { ...p, isStarred: prevStarred, starsCount: prevCount } : null));
        return;
      }
      const data = (await res.json()) as any;
      setPlaylist((p) => (p ? { ...p, isStarred: data.isStarred, starsCount: data.starsCount } : null));
      if (data.isStarred) {
        sounds.pop();
        haptics.success();
        toast.success("Playlist saved");
      }
    } catch {
      toast.error("Couldn't save this playlist. Try again.");
      setPlaylist((p) => (p ? { ...p, isStarred: prevStarred, starsCount: prevCount } : null));
    } finally {
      setIsStarring(false);
    }
  }

  function handleShareWhatsApp() {
    if (!playlist) return;

    const url = window.location.href;
    const text = `Hey, check out this "${playlist.title}" study playlist on CampusLoop! Contains ${items.length} curated papers, notes & cheat sheets: ${url}`;
    const waUrl = `https://api.whatsapp.com/send?text=${encodeURIComponent(text)}`;
    window.open(waUrl, "_blank", "noopener,noreferrer");
  }

  function handleCopyLink() {
    navigator.clipboard.writeText(window.location.href);
    toast.success("Link copied");
  }

  if (isLoading) {
    return (
      <div className="min-h-[70vh] flex flex-col items-center justify-center space-y-3">
        <Loader2 className="size-8 animate-spin text-brand-text" />
        <p className="text-xs font-bold text-fg-muted">Loading playlist…</p>
      </div>
    );
  }

  if (!playlist) {
    return (
      <div className="min-h-[60vh] flex flex-col items-center justify-center space-y-4 text-center px-4">
        <Layers className="size-12 text-fg-muted opacity-40" />
        <h2 className="text-lg font-bold text-fg">Playlist not found</h2>
        <p className="text-xs text-fg-muted max-w-sm">It may have been deleted or made private.</p>
        <Link
          href="/academics/study-material"
          className="px-5 py-2.5 rounded-full text-xs font-bold bg-brand text-brand-fg hover:bg-brand-hover shadow-xs cursor-pointer transition-colors"
        >
          Go to study material
        </Link>
      </div>
    );
  }

  const currentItem = items[activeIndex];

  const facts = [
    playlist.branch,
    playlist.semester ? `Sem ${playlist.semester}` : null,
    playlist.institution?.name ? playlist.institution.shortName || playlist.institution.name.split(",")[0] : null,
    `${items.length} ${items.length === 1 ? "file" : "files"}`,
    `${playlist.viewsCount} views`,
  ].filter(Boolean);

  return (
    <div className={cn(BOARD_COLUMN, "board-stack min-h-dvh max-w-6xl pt-2 pb-24")}>
      <div className="flex items-center justify-between gap-2 pr-4 pl-1.5 sm:px-0">
        <Button asChild variant="ghost" size="sm">
          <Link href="/academics/study-material">
            <ArrowLeft className="size-4" aria-hidden="true" />
            Study material
          </Link>
        </Button>
        <div className="flex items-center gap-1">
          <Button variant="ghost" size="icon" onClick={handleShareWhatsApp} aria-label="Share on WhatsApp">
            <Share2 className="size-5" aria-hidden="true" />
          </Button>
          <Button variant="ghost" size="icon" onClick={handleCopyLink} aria-label="Copy link">
            <Link2 className="size-5" aria-hidden="true" />
          </Button>
        </div>
      </div>

      <header className="overflow-hidden board-sheet">
        <div className={cn("h-3", playlistCoverClass(playlist.coverGradient))} aria-hidden="true" />
        <div className="flex flex-col gap-4 p-4 sm:flex-row sm:items-start sm:justify-between sm:p-6">
          <div className="min-w-0 space-y-2">
            <h1 className="text-3xl leading-tight text-fg text-balance">{playlist.title}</h1>
            {playlist.description && (
              <p className="line-clamp-3 max-w-[68ch] text-base text-fg-muted">{playlist.description}</p>
            )}
            <p className="text-sm text-fg-muted tabular-nums">{facts.join(" · ")}</p>
            <Link
              href={`/@${playlist.creator.username}?tab=academics`}
              className="inline-flex min-h-9 items-center gap-2 text-sm font-semibold text-fg hover:underline"
            >
              <Avatar className="size-6">
                <AvatarImage src={playlist.creator.avatarUrl || ""} alt="" />
                <AvatarFallback className="bg-surface-muted text-xs font-semibold">
                  {initialOf(playlist.creator.displayName)}
                </AvatarFallback>
              </Avatar>
              @{playlist.creator.username}
            </Link>
          </div>
          <Button
            variant={playlist.isStarred ? "secondary" : "primary"}
            onClick={handleStar}
            disabled={isStarring}
            aria-pressed={playlist.isStarred}
            className="shrink-0 self-start"
          >
            <Star className={cn("size-4", playlist.isStarred && "fill-current")} aria-hidden="true" />
            {playlist.isStarred ? "Saved" : "Save"}
            <span className="tabular-nums">{playlist.starsCount}</span>
          </Button>
        </div>
      </header>

      {items.length > 0 ? (
        <div className="grid grid-cols-1 items-start gap-2 sm:gap-3 lg:grid-cols-12 lg:gap-6">
          <section
            className={cn("board-sheet", isQueueOpen ? "lg:col-span-4" : "lg:col-span-1")}
            aria-label="Files in this playlist"
          >
            <div className="flex items-center justify-between gap-2 p-4 pb-2">
              <h2 className={cn("text-lg text-fg", !isQueueOpen && "lg:sr-only")}>Files</h2>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => setIsQueueOpen(!isQueueOpen)}
                aria-expanded={isQueueOpen}
                className="-my-2 -mr-2 hidden lg:inline-flex"
              >
                {isQueueOpen ? "Hide" : "Show"}
              </Button>
            </div>

            <ol className="max-h-[45dvh] divide-y divide-border overflow-y-auto overscroll-contain lg:max-h-[560px]">
              {items.map((item, idx) => {
                const isActive = idx === activeIndex;
                return (
                  <li key={item.id}>
                    <button
                      type="button"
                      onClick={() => {
                        setActiveIndex(idx);
                      }}
                      aria-current={isActive ? "true" : undefined}
                      aria-label={isQueueOpen ? undefined : item.resource.title}
                      className={cn(
                        "flex min-h-14 w-full cursor-pointer items-start gap-3 px-4 py-3 text-left transition-ui outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring",
                        isActive ? "bg-brand-subtle" : "hover:bg-surface-muted"
                      )}
                    >
                      <span
                        className={cn(
                          "w-5 shrink-0 text-center text-sm font-semibold tabular-nums",
                          isActive ? "text-brand-text" : "text-fg-muted"
                        )}
                      >
                        {idx + 1}
                      </span>
                      <span className={cn("min-w-0 flex-1", !isQueueOpen && "lg:hidden")}>
                        <span className="line-clamp-2 text-sm font-semibold text-fg">{item.resource.title}</span>
                        <span className="block text-xs text-fg-muted">
                          {item.resource.subjectCode} · {item.resource.resourceType}
                        </span>
                        {item.curatorNote && (
                          <span className="mt-1 flex items-start gap-1 text-xs text-fg-muted">
                            <Lightbulb className="mt-0.5 size-3 shrink-0" aria-hidden="true" />
                            <span className="line-clamp-2">{item.curatorNote}</span>
                          </span>
                        )}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ol>
          </section>

          {currentItem && (
            <div className={cn("board-stack min-w-0", isQueueOpen ? "lg:col-span-8" : "lg:col-span-11")}>
              <div className="flex items-center justify-between gap-3 board-sheet p-4">
                <div className="min-w-0">
                  <h2 className="line-clamp-2 text-xl text-fg">{currentItem.resource.title}</h2>
                  <p className="truncate text-sm text-fg-muted">
                    {currentItem.resource.subjectCode} · {stripEmptyParens(currentItem.resource.subjectName)}
                  </p>
                </div>
                <Button asChild variant="outline" size="sm" className="shrink-0">
                  <Link href={`/academics/study-material/${currentItem.resource.id}`} target="_blank">
                    Full page
                    <ExternalLink className="size-3.5" aria-hidden="true" />
                  </Link>
                </Button>
              </div>

              <AcademicPdfViewer
                fileUrl={currentItem.resource.fileUrl}
                driveUrl={currentItem.resource.driveUrl}
                title={currentItem.resource.title}
                subjectCode={currentItem.resource.subjectCode}
                pageUrl={`https://campusloop.space/academics/study-material/${(currentItem.resource as any).slug || currentItem.resource.id}`}
              />

              <nav aria-label="Files" className="flex items-center justify-between gap-2 board-sheet p-3">
                <Button variant="outline" size="sm" onClick={prevItem} disabled={activeIndex <= 0}>
                  <ChevronLeft className="size-4" aria-hidden="true" />
                  Previous
                </Button>
                <span className="text-sm text-fg-muted tabular-nums">
                  {activeIndex + 1} of {items.length}
                </span>
                <Button size="sm" onClick={nextItem} disabled={activeIndex >= items.length - 1}>
                  Next
                  <ChevronRight className="size-4" aria-hidden="true" />
                </Button>
              </nav>
            </div>
          )}
        </div>
      ) : (
        <EmptyState
          bordered
          icon={FolderPlus}
          title="This playlist is empty"
          description="Add notes from any study material page."
          action={
            <Button asChild>
              <Link href="/academics/study-material">Browse study material</Link>
            </Button>
          }
        />
      )}
    </div>
  );
}

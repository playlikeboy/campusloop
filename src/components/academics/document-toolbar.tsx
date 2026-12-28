"use client";

import {
  Copy,
  Download,
  ExternalLink,
  FolderOpen,
  ListVideo,
  Maximize2,
  Minimize2,
  Moon,
  MoreHorizontal,
  Play,
  RotateCw,
  Sun,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import type { DocumentKind, DocumentSource, FolderLayout, ViewerEngine } from "@/lib/academics/document-source";

export const MIN_ZOOM = 60;
export const MAX_ZOOM = 200;

const PRIMARY: Partial<Record<DocumentKind, { label: string; icon: typeof Download }>> = {
  video: { label: "Watch on YouTube", icon: Play },
  page: { label: "Open page", icon: ExternalLink },
  site: { label: "Open site", icon: ExternalLink },
  folder: { label: "Open folder", icon: FolderOpen },
};

interface DocumentToolbarProps {
  title: string;
  source: DocumentSource;
  zoom: number;
  isNight: boolean;
  isFullscreen: boolean;
  engine: ViewerEngine;
  folderLayout: FolderLayout;
  onZoom: (zoom: number) => void;
  onRotate: () => void;
  onToggleNight: () => void;
  onToggleFullscreen: () => void;
  onToggleEngine: () => void;
  onToggleFolderLayout: () => void;
  onPrimary: () => void;
  onCopyLink: () => void;
  onAskAi: (agent: "ChatGPT" | "Claude") => void;
  /** Opens the watch page with notes. Only given for videos that have one. */
  onOpenPlayer?: () => void;
}

/** One row above the file: its name, the reading controls and the main action. */
export function DocumentToolbar({
  title,
  source,
  zoom,
  isNight,
  isFullscreen,
  engine,
  folderLayout,
  onZoom,
  onRotate,
  onToggleNight,
  onToggleFullscreen,
  onToggleEngine,
  onToggleFolderLayout,
  onPrimary,
  onCopyLink,
  onAskAi,
  onOpenPlayer,
}: DocumentToolbarProps) {
  const isVideo = source.kind === "video";
  const canZoom = !isVideo && source.kind !== "folder" && Boolean(source.embedUrl);
  const primary = PRIMARY[source.kind] ?? { label: "Download", icon: Download };
  const PrimaryIcon = primary.icon;

  return (
    <div className="flex shrink-0 items-center gap-1 border-b border-border py-2 pr-2 pl-4">
      <p className="min-w-0 flex-1 truncate text-sm font-semibold text-fg">{title}</p>

      {canZoom && (
        <div className="hidden items-center md:flex">
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label="Zoom out"
            disabled={zoom <= MIN_ZOOM}
            onClick={() => onZoom(zoom - 20)}
          >
            <ZoomOut />
          </Button>
          <span className="w-11 text-center text-xs text-fg-muted tabular-nums">{zoom}%</span>
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label="Zoom in"
            disabled={zoom >= MAX_ZOOM}
            onClick={() => onZoom(zoom + 20)}
          >
            <ZoomIn />
          </Button>
          <Button variant="ghost" size="icon-sm" aria-label="Rotate the page" onClick={onRotate}>
            <RotateCw />
          </Button>
        </div>
      )}

      {!isVideo && source.embedUrl && (
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label="Night reading"
          aria-pressed={isNight}
          onClick={onToggleNight}
        >
          {isNight ? <Sun /> : <Moon />}
        </Button>
      )}

      {!isVideo && (
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label={isFullscreen ? "Exit full screen" : "Full screen"}
          onClick={onToggleFullscreen}
        >
          {isFullscreen ? <Minimize2 /> : <Maximize2 />}
        </Button>
      )}

      {/* The menu opens outside the reader, so the browser cannot draw it over a full screen reader. */}
      {!isFullscreen && (
        <DropdownMenu>
          <DropdownMenuTrigger render={<Button variant="ghost" size="icon-sm" aria-label="More options" />}>
            <MoreHorizontal />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-56">
            {source.openUrl && (
              <DropdownMenuItem onClick={onCopyLink}>
                <Copy /> Copy file link
              </DropdownMenuItem>
            )}
            {source.kind === "folder" && source.embedUrl && (
              <DropdownMenuItem onClick={onToggleFolderLayout}>
                <FolderOpen /> {folderLayout === "grid" ? "Show as a list" : "Show as a grid"}
              </DropdownMenuItem>
            )}
            {source.canSwitchEngine && (
              <DropdownMenuItem onClick={onToggleEngine}>
                <ExternalLink /> {engine === "google" ? "Use the browser's viewer" : "Use Google's viewer"}
              </DropdownMenuItem>
            )}
            <DropdownMenuSeparator />
            <DropdownMenuItem onClick={() => onAskAi("ChatGPT")}>Study with ChatGPT</DropdownMenuItem>
            <DropdownMenuItem onClick={() => onAskAi("Claude")}>Study with Claude</DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      )}

      {onOpenPlayer && (
        <Button size="sm" onClick={onOpenPlayer}>
          <ListVideo aria-hidden /> Watch with notes
        </Button>
      )}
      <Button
        size="sm"
        variant={onOpenPlayer ? "secondary" : "primary"}
        aria-label={primary.label}
        onClick={onPrimary}
        className="max-sm:px-3"
      >
        <PrimaryIcon aria-hidden />
        <span className="max-sm:hidden">{primary.label}</span>
      </Button>
    </div>
  );
}

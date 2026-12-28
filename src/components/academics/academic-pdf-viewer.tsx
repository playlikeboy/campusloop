"use client";

import { Cpu, Download, ExternalLink, FileText, FolderOpen } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Chip } from "@/components/ui/chip";
import { EmptyState } from "@/components/ui/empty-state";
import { Spinner } from "@/components/ui/spinner";
import { VideoPlayer } from "@/components/video-player/video-player";
import type { AcademicAttachment } from "@/db/schema/academic-resources";
import { buildAcademicStudyPrompt, getChatGptStudyUrl, getClaudeStudyUrl } from "@/lib/academics/ai-prompts";
import {
  describeDocument,
  downloadName,
  type FolderLayout,
  startDownload,
  type ViewerEngine,
} from "@/lib/academics/document-source";
import { haptics } from "@/lib/haptics";
import { sounds } from "@/lib/sounds";
import { cn } from "@/lib/utils";
import { DocumentToolbar } from "./document-toolbar";

interface AcademicPdfViewerProps {
  fileUrl?: string | null;
  driveUrl?: string | null;
  attachments?: AcademicAttachment[];
  title: string;
  subjectCode: string;
  department?: string;
  semester?: number | string;
  /** Takes over the download, for example to count it or to stop at a limit. */
  onDownload?: (url: string) => void;
  className?: string;
  pageUrl?: string;
  /** When given, videos get a button to the watch page with notes. */
  onOpenPlayer?: (attachment: AcademicAttachment, index: number) => void;
}

const FRAME_PERMISSIONS =
  "accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share; fullscreen";

function openInNewTab(url: string) {
  window.open(url, "_blank", "noopener,noreferrer");
}

/** Shows a study file on the page: PDFs, slides, Drive files and folders, websites and videos. */
export function AcademicPdfViewer({
  fileUrl,
  driveUrl,
  attachments,
  title,
  subjectCode,
  department,
  semester,
  onDownload,
  className,
  pageUrl,
  onOpenPlayer,
}: AcademicPdfViewerProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [zoom, setZoom] = useState(100);
  const [rotation, setRotation] = useState(0);
  const [isNight, setIsNight] = useState(false);
  const [folderLayout, setFolderLayout] = useState<FolderLayout>("grid");
  const [engine, setEngine] = useState<ViewerEngine>("google");
  const [selectedIndex, setSelectedIndex] = useState(0);
  // The frame address that finished or failed, so a new address starts out as loading.
  const [loadedUrl, setLoadedUrl] = useState<string | null>(null);
  const [failedUrl, setFailedUrl] = useState<string | null>(null);

  const files = useMemo<AcademicAttachment[]>(() => {
    if (Array.isArray(attachments) && attachments.length > 0) return attachments;
    const url = (fileUrl || driveUrl || "").trim();
    return url ? [{ id: "default-doc-1", title, url, type: driveUrl ? "DRIVE" : "PDF" }] : [];
  }, [attachments, fileUrl, driveUrl, title]);

  const index = selectedIndex < files.length ? selectedIndex : 0;
  const file = files[index] ?? null;
  const rawUrl = (file?.url || fileUrl || driveUrl || "").trim();
  const source = useMemo(
    () => describeDocument(rawUrl, { type: file?.type, title, engine, folderLayout }),
    [rawUrl, file?.type, title, engine, folderLayout]
  );
  const { kind, embedUrl, openUrl } = source;
  const isPlayable = kind === "video" && Boolean(source.videoId || source.playlistId);

  useEffect(() => {
    const onChange = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener("fullscreenchange", onChange);
    return () => document.removeEventListener("fullscreenchange", onChange);
  }, []);

  function handleDownload() {
    sounds.pop();
    haptics.success();
    if (onDownload) {
      onDownload(rawUrl);
      return;
    }
    if (!rawUrl) {
      toast.error("This file's link is broken right now. Try again later.");
      return;
    }
    startDownload(rawUrl, downloadName(rawUrl, subjectCode, title));
    toast.success(kind === "folder" ? "Opening the Google Drive folder" : "Download started");
  }

  function handlePrimary() {
    if (kind === "video" || kind === "page" || kind === "site") openInNewTab(openUrl);
    else handleDownload();
  }

  function handleAskAi(agent: "ChatGPT" | "Claude") {
    haptics.medium();
    const page = pageUrl || window.location.href;
    const prompt = buildAcademicStudyPrompt({
      title,
      subjectCode,
      department,
      semester,
      materialUrl: rawUrl || page,
      pageUrl: page,
    });
    openInNewTab(agent === "ChatGPT" ? getChatGptStudyUrl(prompt) : getClaudeStudyUrl(prompt));
  }

  async function handleCopyLink() {
    try {
      await navigator.clipboard.writeText(openUrl);
      toast.success("Link copied");
    } catch {
      toast.error("Couldn't copy the link. Open the file and copy its address instead.");
    }
  }

  function toggleFullscreen() {
    haptics.medium();
    if (isFullscreen) {
      if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
      setIsFullscreen(false);
      return;
    }
    const request = containerRef.current?.requestFullscreen?.();
    // iPhones have no full screen for page parts, so the reader covers the page instead.
    if (request) request.catch(() => setIsFullscreen(true));
    else setIsFullscreen(true);
  }

  if (kind === "circuit") {
    return (
      <EmptyState
        bordered
        className={className}
        icon={Cpu}
        title="Multisim circuit file"
        description="It opens in NI Multisim 14 or newer, not in the browser."
        action={
          <Button onClick={handleDownload}>
            <Download aria-hidden /> Download .ms14 file
          </Button>
        }
      />
    );
  }

  return (
    <div
      ref={containerRef}
      className={cn(
        "relative flex w-full max-w-full min-w-0 flex-col overflow-hidden board-sheet select-none",
        // A video sizes itself (16:9); documents get a tall reading frame.
        !isPlayable && "h-[70vh] max-h-[760px] min-h-[380px]",
        isFullscreen && "fixed inset-0 z-(--z-modal) h-dvh max-h-none [--sheet-inline:0px] [--sheet-radius:0px]",
        className
      )}
    >
      {files.length > 1 && (
        <div
          role="group"
          aria-label="Files"
          className="no-scrollbar flex shrink-0 gap-2 overflow-x-auto border-b border-border px-4 py-2"
        >
          {files.map((item, i) => (
            <Chip
              key={item.id || i}
              size="sm"
              tone="soft"
              selected={i === index}
              onClick={() => setSelectedIndex(i)}
              className="max-w-56 [&>span]:truncate"
            >
              {item.title || `File ${i + 1}`}
            </Chip>
          ))}
        </div>
      )}

      <DocumentToolbar
        title={file?.title || title}
        source={source}
        zoom={zoom}
        isNight={isNight}
        isFullscreen={isFullscreen}
        engine={engine}
        folderLayout={folderLayout}
        onZoom={setZoom}
        onRotate={() => setRotation((r) => (r + 90) % 360)}
        onToggleNight={() => setIsNight((on) => !on)}
        onToggleFullscreen={toggleFullscreen}
        onToggleEngine={() => setEngine((e) => (e === "google" ? "native" : "google"))}
        onToggleFolderLayout={() => setFolderLayout((l) => (l === "grid" ? "list" : "grid"))}
        onPrimary={handlePrimary}
        onCopyLink={handleCopyLink}
        onAskAi={handleAskAi}
        onOpenPlayer={kind === "video" && onOpenPlayer && file ? () => onOpenPlayer(file, index) : undefined}
      />

      {kind === "site" && (
        <p className="shrink-0 border-b border-border px-4 py-2 text-xs text-fg-muted">
          Some sites and college networks block this view. If it stays empty, open the site instead.
        </p>
      )}
      {kind === "page" && (
        <p className="shrink-0 border-b border-border px-4 py-2 text-xs text-fg-muted">
          Scripts are off in this preview, to keep you safe.
        </p>
      )}

      <div className="relative flex min-h-0 w-full flex-1 items-center justify-center overflow-hidden bg-surface-sunken">
        {isPlayable ? (
          <VideoPlayer
            key={rawUrl}
            source={{
              kind: "youtube",
              videoId: source.videoId ?? undefined,
              playlistId: source.playlistId ?? undefined,
            }}
            title={file?.title || title}
            className="max-h-full"
          />
        ) : embedUrl && failedUrl !== embedUrl ? (
          <div
            className="relative flex h-full w-full origin-center items-center justify-center overflow-auto transition-transform duration-200"
            style={{
              transform: `scale(${zoom / 100}) rotate(${rotation}deg)`,
              filter: isNight ? "invert(90%) hue-rotate(180deg)" : "none",
            }}
          >
            {loadedUrl !== embedUrl && (
              <div
                role="status"
                className="pointer-events-none absolute inset-0 z-10 flex flex-col items-center justify-center gap-2 bg-surface text-sm text-fg-muted"
              >
                <Spinner />
                {kind === "folder" ? "Loading the folder" : "Loading the file"}
              </div>
            )}
            <iframe
              key={embedUrl}
              src={embedUrl}
              title={title}
              className="h-full w-full border-0 bg-surface"
              allow={kind === "page" ? undefined : FRAME_PERMISSIONS}
              // Static HTML attachments render in an opaque-origin sandbox with NO tokens —
              // this disables scripts, forms, popups and top-navigation client-side, as a
              // second layer on top of the server's CSP `sandbox` header. Never add
              // "allow-same-origin" here; combined with "allow-scripts" it would defeat the sandbox.
              sandbox={kind === "page" ? "" : undefined}
              allowFullScreen={kind !== "page"}
              loading="lazy"
              onLoad={() => setLoadedUrl(embedUrl)}
              onError={() => setFailedUrl(embedUrl)}
            />
          </div>
        ) : kind === "folder" ? (
          <EmptyState
            icon={FolderOpen}
            title="This folder opens in Google Drive"
            description="It can't be shown here."
            action={
              <Button onClick={handleDownload}>
                <ExternalLink aria-hidden /> Open folder
              </Button>
            }
          />
        ) : (
          <EmptyState
            icon={FileText}
            title="No preview for this file"
            description="Open it to keep reading."
            action={
              <Button onClick={handlePrimary}>
                <Download aria-hidden /> {kind === "video" ? "Watch on YouTube" : "Download"}
              </Button>
            }
          />
        )}
      </div>
    </div>
  );
}

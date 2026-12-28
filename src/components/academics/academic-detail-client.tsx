"use client";

import { StudyTools } from "@/components/plans/study-tools";
import { describeDocument, downloadName, startDownload } from "@/lib/academics/document-source";
import { MIN_STUDY_TEXT } from "@/lib/plans/study";
import {
  AlertTriangle,
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  Bookmark,
  CheckCircle2,
  Download,
  ExternalLink,
  FolderPlus,
  Share2,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type * as React from "react";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import useSWR from "swr";
import { AcademicAiStudyBar } from "@/components/academics/academic-ai-study-bar";
import { AcademicAuthBenefitsCard } from "@/components/academics/academic-auth-benefits-card";
import { AcademicAuthModal } from "@/components/academics/academic-auth-modal";
import { AcademicPdfViewer } from "@/components/academics/academic-pdf-viewer";
import { AddToPlaylistModal } from "@/components/academics/add-to-playlist-modal";
import { SimilarResourcesWidget } from "@/components/academics/similar-resources-widget";
import { BOARD_COLUMN } from "@/components/shells/board-page";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Chip } from "@/components/ui/chip";
import { Input } from "@/components/ui/input";
import { VerifiedSticker } from "@/components/ui/stickers";
import { useScrollIsolation } from "@/hooks/use-scroll-isolation";
import { checkAndRecordDownload, GUEST_DOWNLOAD_LIMIT } from "@/lib/academic-download-limiter";
import {
  trackAcademicDownload,
  trackAcademicLimitReached,
  trackAcademicShare,
  trackAcademicView,
  trackAcademicVote,
} from "@/lib/analytics/ga4";
import { fetcher } from "@/lib/api";
import { haptics } from "@/lib/haptics";
import { sounds } from "@/lib/sounds";
import { cn, formatTimeAgo, getAvatarUrl } from "@/lib/utils";
import { stripEmptyParens } from "@/lib/academics/display";

interface AcademicDetailClientProps {
  initialResource: any;
  currentUserId?: string | null;
  canonicalUrl?: string;
}

export function AcademicDetailClient({
  initialResource,
  currentUserId,
  canonicalUrl,
}: AcademicDetailClientProps) {
  const router = useRouter();
  const [resource] = useState(initialResource);
  const effectivePageUrl =
    canonicalUrl ||
    `https://campusloop.space/academics/study-material/${initialResource.slug || initialResource.id}`;
  const [upvotes, setUpvotes] = useState(initialResource.upvotesCount || 0);
  const [downvotes, setDownvotes] = useState(initialResource.downvotesCount || 0);
  const [downloads, setDownloads] = useState(initialResource.downloadsCount || 0);
  const [views] = useState(initialResource.viewsCount || 1);
  const [userVote, setUserVote] = useState<"UP" | "DOWN" | null>(null);
  const { data: savedNotes } = useSWR<{ items: { id: string }[] }>(
    currentUserId ? "/api/academics/saved" : null,
    fetcher
  );
  const [savedOverride, setSavedOverride] = useState<boolean | null>(null);
  const isSaved = savedOverride ?? Boolean(savedNotes?.items?.some((item) => item.id === resource.id));
  const [isAddToPlaylistOpen, setIsAddToPlaylistOpen] = useState(false);
  const scrollRef = useScrollIsolation<HTMLElement>();

  // Peer comments state
  const [comments, setComments] = useState<any[]>(initialResource.comments || []);
  const [commentText, setCommentText] = useState("");
  const [isHelpful, setIsHelpful] = useState(true);
  const [isSubmittingComment, setIsSubmittingComment] = useState(false);

  // Guest conversion modal
  const [isAuthModalOpen, setIsAuthModalOpen] = useState(false);
  const [authModalReason, setAuthModalReason] = useState<
    "SAVE" | "VOTE" | "COMMENT" | "UPLOAD" | "AI" | "DOWNLOAD_LIMIT"
  >("SAVE");

  const totalVotes = upvotes + downvotes;
  const helpfulPercent = totalVotes > 0 ? Math.round((upvotes / totalVotes) * 100) : null;
  const uploaderAvatar = getAvatarUrl(
    initialResource.uploader?.avatarUrl,
    initialResource.uploader?.username
  );

  // The review composer shows the viewer, not the uploader.

  // Track Academic Material View in GA4
  useEffect(() => {
    trackAcademicView({
      id: resource.id,
      title: resource.title,
      subjectCode: resource.subjectCode,
      subjectName: resource.subjectName,
      branch: resource.branch,
      semester: resource.semester,
      resourceType: resource.resourceType,
    });
  }, [resource]);

  // Handle peer voting with Loop Points feedback
  async function handleToggleSave() {
    if (!currentUserId) {
      setAuthModalReason("SAVE");
      setIsAuthModalOpen(true);
      return;
    }
    const next = !isSaved;
    setSavedOverride(next);
    try {
      const res = await fetch(`/api/academics/${resource.id}/analytics`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: next ? "SAVE" : "UNSAVE" }),
      });
      if (!res.ok) throw new Error(`Save failed with ${res.status}`);
      toast.success(next ? "Saved" : "Removed from saved");
    } catch {
      setSavedOverride(!next);
      toast.error("Couldn't save. Try again.");
    }
  }

  async function handleVote(action: "UP" | "DOWN") {
    if (!currentUserId) {
      setAuthModalReason("VOTE");
      setIsAuthModalOpen(true);
      return;
    }

    if (userVote === action) return;

    haptics.medium();

    if (action === "UP") {
      setUpvotes((v: number) => v + 1);
      if (userVote === "DOWN") setDownvotes((v: number) => Math.max(0, v - 1));
      setUserVote("UP");
      trackAcademicVote(resource.id, "UP");
      toast.success("Thanks for voting");

      fetch(`/api/academics/${resource.id}/analytics`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "UPVOTE" }),
      }).catch(() => {});
    } else {
      setDownvotes((v: number) => v + 1);
      if (userVote === "UP") setUpvotes((v: number) => Math.max(0, v - 1));
      setUserVote("DOWN");
      trackAcademicVote(resource.id, "DOWN");
      toast.info("Thanks. We'll take a look.");

      fetch(`/api/academics/${resource.id}/analytics`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "DOWNVOTE" }),
      }).catch(() => {});
    }
  }

  // Handle file open & download tracking
  function handleDownload(url: string = (resource.fileUrl || resource.driveUrl || "").trim()) {
    const downloadCheck = checkAndRecordDownload(Boolean(currentUserId));
    if (!downloadCheck.allowed) {
      sounds.pop();
      haptics.error();
      trackAcademicLimitReached();
      setAuthModalReason("DOWNLOAD_LIMIT");
      setIsAuthModalOpen(true);
      toast.error(`You've used your ${GUEST_DOWNLOAD_LIMIT} free downloads. Sign in to download more.`);
      return;
    }

    haptics.success();
    setDownloads((d: number) => d + 1);
    trackAcademicDownload(resource, !currentUserId, downloadCheck.count);

    fetch(`/api/academics/${resource.id}/analytics`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "DOWNLOAD" }),
    }).catch(() => {});

    if (!url) {
      toast.error("This file's link is broken right now. Try again later.");
      return;
    }
    startDownload(url, downloadName(url, resource.subjectCode, resource.title));
    if (describeDocument(url).kind === "folder") {
      toast.success("Opening the Google Drive folder");
    } else if (currentUserId) {
      toast.success("Download started");
    } else if (downloadCheck.remaining > 0) {
      toast.success(`Download started. ${downloadCheck.remaining} free downloads left.`);
    } else {
      toast.info("Download started. That was your last free one. Sign in to get more.");
    }
  }

  // Share note link
  function handleShare() {
    const canNativeShare = typeof navigator !== "undefined" && "share" in navigator;
    trackAcademicShare(resource.id, resource.subjectCode, canNativeShare ? "share_api" : "clipboard");
    const url = window.location.href;
    if (canNativeShare) {
      navigator.share({
        title: resource.title,
        text: `Download ${resource.subjectCode} (${stripEmptyParens(resource.subjectName)}) study materials on CampusLoop:`,
        url,
      });
    } else {
      navigator.clipboard.writeText(url);
      toast.success("Link copied");
    }
  }

  // Submit peer review
  async function handleSubmitComment(e: React.FormEvent) {
    e.preventDefault();
    if (!commentText.trim()) return;

    if (!currentUserId) {
      setAuthModalReason("COMMENT");
      setIsAuthModalOpen(true);
      return;
    }

    setIsSubmittingComment(true);

    try {
      const res = await fetch(`/api/academics/${resource.id}/comments`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          body: commentText.trim(),
          isHelpful,
        }),
      });

      if (!res.ok) throw new Error("Failed to post comment");
      const json = (await res.json()) as { comment: any };

      setComments((prev) => [json.comment, ...prev]);
      setCommentText("");
      toast.success("Review posted. Thanks.");
      haptics.success();
    } catch {
      toast.error("Couldn't post your review. Try again.");
    } finally {
      setIsSubmittingComment(false);
    }
  }

  const collegeName = resource.institution?.name?.split(",")[0];
  const details: [string, React.ReactNode][] = [
    ["Course code", resource.subjectCode],
    ["Subject", stripEmptyParens(resource.subjectName)],
    ["Branch", resource.branch],
    ["Semester", resource.semester],
    ["Type", <span key="type" className="capitalize">{resource.resourceType?.replace("_", " ").toLowerCase()}</span>],
    [
      "College",
      resource.institution?.slug && collegeName ? (
        <Link
          key="college"
          href={`/college/${resource.institution.slug}`}
          className="underline-offset-4 hover:underline"
        >
          {collegeName}
        </Link>
      ) : (
        collegeName || "All colleges"
      ),
    ],
  ];

  return (
    <div className={cn(BOARD_COLUMN, "board-stack max-w-6xl pt-2 pb-24 text-fg")}>
      <div className="flex items-center justify-between gap-2 pr-4 pl-1.5 sm:px-0">
        <Button asChild variant="ghost" size="sm">
          <Link href="/academics">
            <ArrowLeft className="size-4" aria-hidden="true" />
            Study material
          </Link>
        </Button>

        <div className="flex shrink-0 items-center gap-1">
          <Button
            variant="ghost"
            size="icon"
            selected={isSaved}
            onClick={handleToggleSave}
            aria-label={isSaved ? "Remove from saved" : "Save"}
            aria-pressed={isSaved}
          >
            <Bookmark className={cn("size-5", isSaved && "fill-current")} aria-hidden="true" />
          </Button>
          <Button variant="ghost" size="icon" onClick={handleShare} aria-label="Share">
            <Share2 className="size-5" aria-hidden="true" />
          </Button>
          <Button size="sm" onClick={() => handleDownload()} className="hidden sm:inline-flex">
            <Download className="size-4" aria-hidden="true" />
            Download PDF
          </Button>
        </div>
      </div>

      <div className="space-y-4 board-sheet p-4 sm:p-6">
        <div className="space-y-2">
          <p className="flex flex-wrap items-center gap-x-1.5 text-sm text-fg-muted">
            <span className="font-semibold text-brand-text">{resource.subjectCode}</span>
            <span aria-hidden="true">·</span>
            <span>{stripEmptyParens(resource.subjectName)}</span>
            <span aria-hidden="true">·</span>
            <span className="capitalize">
              {resource.resourceType?.replace("_", " ").toLowerCase() || "notes"}
            </span>
            <span aria-hidden="true">·</span>
            <span>
              {resource.branch}, Sem {resource.semester}
            </span>
          </p>
          <h1 className="text-3xl leading-tight text-fg text-balance sm:text-4xl">
            {stripEmptyParens(resource.title)}
          </h1>
          {resource.description && (
            <p className="max-w-[72ch] text-base text-fg-muted">{resource.description}</p>
          )}
          {/* Pro AI study tools read the description, so only offer them when there is enough of it. */}
          {(resource.description?.trim().length ?? 0) >= MIN_STUDY_TEXT && (
            <StudyTools source="note" id={resource.id} className="pt-1" />
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-4 border-t border-border pt-4">
          <div className="flex min-w-0 items-center gap-3">
            <Link
              href={`/@${resource.uploader?.username}?tab=academics`}
              className="shrink-0"
              tabIndex={-1}
              aria-hidden="true"
            >
              <Avatar className="size-10">
                <AvatarImage src={uploaderAvatar} />
                <AvatarFallback className="bg-surface-muted text-sm font-semibold">
                  {resource.uploader?.displayName?.[0] || "U"}
                </AvatarFallback>
              </Avatar>
            </Link>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <Link
                  href={`/@${resource.uploader?.username}?tab=academics`}
                  className="truncate text-sm font-semibold text-fg hover:underline"
                >
                  {resource.uploader?.displayName}
                </Link>
                {resource.isVerified && (
                  <VerifiedSticker size="sm" label="Checked" className="shrink-0 shadow-none" />
                )}
              </div>
              <p className="truncate text-xs text-fg-muted">
                @{resource.uploader?.username} · {resource.institution?.name?.split(",")[0] || "Campus"} ·{" "}
                {formatTimeAgo(resource.createdAt)}
              </p>
            </div>
          </div>

          <p className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-fg-muted tabular-nums">
            <span>
              <strong className="font-semibold text-fg">{upvotes}</strong> helpful
              {helpfulPercent !== null && ` (${helpfulPercent}% of ${totalVotes})`}
            </span>
            <span>
              <strong className="font-semibold text-fg">{views}</strong> views
            </span>
            <span>
              <strong className="font-semibold text-fg">{downloads}</strong> downloads
            </span>
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 items-start gap-2 sm:gap-3 lg:grid-cols-12 lg:gap-6">
        <div className="board-stack min-w-0 lg:col-span-8">
          {/* Interactive Document Previewer & Reader */}
          <AcademicPdfViewer
            fileUrl={resource.fileUrl}
            driveUrl={resource.driveUrl}
            attachments={resource.attachments}
            title={resource.title}
            subjectCode={resource.subjectCode}
            department={resource.branch || undefined}
            semester={resource.semester || undefined}
            onDownload={handleDownload}
            pageUrl={effectivePageUrl}
            onOpenPlayer={(attachment) =>
              router.push(
                `/academics/study-material/${resource.id}/watch?a=${encodeURIComponent(attachment.id)}`
              )
            }
          />

          {/* Attached Files & Supplementary Links Tray (Multi-File Notes) */}
          {resource.attachments && Array.isArray(resource.attachments) && resource.attachments.length > 1 && (
            <section className="board-sheet p-4 sm:p-5" aria-labelledby="note-files">
              <h2 id="note-files" className="text-lg text-fg">
                {resource.attachments.length} files
              </h2>
              <p className="text-sm text-fg-muted">Switch between them in the reader above.</p>
              <ul className="mt-2 divide-y divide-border">
                {resource.attachments.map((att: any, idx: number) => (
                  <li key={att.id || idx} className="flex min-h-12 items-center justify-between gap-3 py-1.5">
                    <span className="min-w-0 truncate text-sm font-medium text-fg">
                      {att.title || `Document ${idx + 1}`}{" "}
                      <span className="font-normal text-fg-muted">{att.type || "PDF"}</span>
                    </span>
                    <Button asChild variant="ghost" size="sm">
                      <a href={att.url} target="_blank" rel="noopener noreferrer">
                        Open
                        <ExternalLink className="size-3.5" aria-hidden="true" />
                      </a>
                    </Button>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {/* Study with AI Agents Bar */}
          <AcademicAiStudyBar
            title={resource.title}
            subjectCode={resource.subjectCode}
            courseCode={resource.courseCode || resource.subjectCode}
            department={resource.branch || undefined}
            semester={resource.semester || undefined}
            description={resource.description || undefined}
            materialUrl={effectivePageUrl}
            pageUrl={effectivePageUrl}
            collegeName={resource.institution?.name}
          />

          {/* Peer Reviews & Discussion Thread */}
          <section className="space-y-4 board-sheet p-4 sm:p-5" aria-labelledby="note-reviews">
            <div>
              <h2 id="note-reviews" className="text-lg text-fg">
                Reviews <span className="text-base font-normal text-fg-muted tabular-nums">{comments.length}</span>
              </h2>
              <p className="text-sm text-fg-muted">Corrections, missing answers and exam tips.</p>
            </div>

            <form onSubmit={handleSubmitComment} className="space-y-2">
              <fieldset className="flex gap-2">
                <legend className="sr-only">What kind of review is it?</legend>
                <Chip selected={isHelpful} onClick={() => setIsHelpful(true)} icon={<CheckCircle2 />}>
                  Helpful
                </Chip>
                <Chip selected={!isHelpful} onClick={() => setIsHelpful(false)} icon={<AlertTriangle />}>
                  Has mistakes
                </Chip>
              </fieldset>
              <div className="flex items-center gap-2">
                <Input
                  type="text"
                  aria-label="Your review"
                  placeholder="Add a correction or exam tip"
                  value={commentText}
                  onChange={(e) => setCommentText(e.target.value)}
                  className="min-w-0 flex-1"
                />
                <Button type="submit" disabled={!commentText.trim()} loading={isSubmittingComment}>
                  Post
                </Button>
              </div>
            </form>

            {comments.length === 0 ? (
              <p className="py-4 text-center text-sm text-fg-muted">
                No reviews yet. Spot a mistake or have a tip? Add it above.
              </p>
            ) : (
              <ul className="divide-y divide-border">
                {comments.map((c) => (
                  <li key={c.id} className="flex items-start gap-3 py-3">
                    <Avatar className="size-8 shrink-0">
                      <AvatarImage src={getAvatarUrl(c.author?.avatarUrl, c.author?.username)} />
                      <AvatarFallback className="text-xs font-semibold">
                        {c.author?.displayName?.[0] || "U"}
                      </AvatarFallback>
                    </Avatar>
                    <div className="min-w-0 flex-1 space-y-1">
                      <p className="flex flex-wrap items-center gap-x-1.5 text-xs text-fg-muted">
                        <span className="text-sm font-semibold text-fg">{c.author?.displayName || "Student"}</span>
                        <span>
                          @{c.author?.username} · {formatTimeAgo(c.createdAt)}
                        </span>
                        <Badge variant={c.isHelpful ? "neutral" : "warning"} className="ml-auto">
                          {c.isHelpful ? "Helpful" : "Has mistakes"}
                        </Badge>
                      </p>
                      <p className="text-sm text-fg">{c.body}</p>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>

        <aside
          ref={scrollRef}
          className="board-stack lg:col-span-4 lg:sticky lg:top-[calc(var(--app-bar-h)+1rem)] lg:max-h-[calc(100dvh-var(--app-bar-h)-2rem)] lg:overflow-y-auto lg:overscroll-contain lg:pr-1 lg:pb-16 no-scrollbar"
        >
          <section className="space-y-3 board-sheet p-4" aria-label="Actions">
            <div className="grid grid-cols-2 gap-2">
              <Button
                variant={userVote === "UP" ? "primary" : "outline"}
                aria-pressed={userVote === "UP"}
                onClick={() => handleVote("UP")}
              >
                <ArrowUp className="size-4" aria-hidden="true" />
                <span className="tabular-nums">Helpful ({upvotes})</span>
              </Button>
              <Button
                variant={userVote === "DOWN" ? "secondary" : "outline"}
                aria-pressed={userVote === "DOWN"}
                onClick={() => handleVote("DOWN")}
                title="Mark as outdated or wrong"
              >
                <ArrowDown className="size-4" aria-hidden="true" />
                Has mistakes
              </Button>
            </div>
            <Button className="w-full" onClick={() => handleDownload()}>
              <Download className="size-4" aria-hidden="true" />
              Download
            </Button>
            <Button variant="outline" className="w-full" onClick={() => setIsAddToPlaylistOpen(true)}>
              <FolderPlus className="size-4" aria-hidden="true" />
              Save to playlist
            </Button>
          </section>

          {/* Curriculum & Specs Card */}
          <section
            className="space-y-2 board-sheet p-4"
            aria-labelledby="material-details-title"
          >
            <h2 id="material-details-title" className="text-lg text-fg">
              Details
            </h2>

            <dl className="divide-y divide-border text-sm">
              {details.map(([label, value]) => (
                <div key={label} className="flex items-center justify-between gap-4 py-2">
                  <dt className="shrink-0 text-fg-muted">{label}</dt>
                  <dd className="min-w-0 truncate font-medium text-fg">{value}</dd>
                </div>
              ))}
            </dl>
          </section>

          {/* Similar Resources Widget in Sidebar */}
          <SimilarResourcesWidget resourceId={resource.id} />

          {/* Guest Student Auth Benefits */}
          {!currentUserId && (
            <AcademicAuthBenefitsCard returnTo={`/academics/study-material/${resource.id}`} />
          )}
        </aside>
      </div>

      {/* Add To Study Playlist Modal */}
      <AddToPlaylistModal
        isOpen={isAddToPlaylistOpen}
        onClose={() => setIsAddToPlaylistOpen(false)}
        resourceId={resource.id}
        resourceTitle={resource.title}
      />

      {/* Guest Auth Modal */}
      <AcademicAuthModal
        isOpen={isAuthModalOpen}
        onClose={() => setIsAuthModalOpen(false)}
        actionReason={authModalReason}
        returnTo={`/academics/study-material/${resource.id}`}
      />
    </div>
  );
}

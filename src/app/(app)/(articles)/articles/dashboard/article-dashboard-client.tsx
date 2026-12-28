"use client";

import { FileText, Plus } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { toast } from "sonner";
import { type DashboardArticle, DashboardArticleRow } from "@/components/articles/dashboard-article-row";
import { BrandedQrModal } from "@/components/common/branded-qr-modal";
import { BOARD_INSET, BoardPage } from "@/components/shells/board-page";
import { Button } from "@/components/ui/button";
import { CaptionTabCount, CaptionTabMark, captionTabClass } from "@/components/ui/caption-tab";
import { EmptyState } from "@/components/ui/empty-state";
import { CANONICAL_ARTICLE_HOST } from "@/constants/articles";
import { haptics } from "@/lib/haptics";
import { cn } from "@/lib/utils";

type DashboardTab = "published" | "drafts" | "archived";

const EMPTY_COPY: Record<DashboardTab, string> = {
  published: "Nothing published yet",
  drafts: "No drafts",
  archived: "Nothing archived",
};

interface ArticleDashboardClientProps {
  publishedArticles: DashboardArticle[];
  draftArticles: DashboardArticle[];
  archivedArticles: DashboardArticle[];
  stats: {
    totalViews: number;
    totalUpvotes: number;
    publishedCount: number;
    draftsCount: number;
    archivedCount: number;
  };
}

export function ArticleDashboardClient({
  publishedArticles: initialPublished,
  draftArticles: initialDrafts,
  archivedArticles: initialArchived,
}: ArticleDashboardClientProps) {
  const [activeTab, setActiveTab] = useState<"published" | "drafts" | "archived">("published");
  const [published, setPublished] = useState<DashboardArticle[]>(initialPublished);
  const [drafts, setDrafts] = useState<DashboardArticle[]>(initialDrafts);
  const [archived, setArchived] = useState<DashboardArticle[]>(initialArchived);
  const [selectedArticleForQr, setSelectedArticleForQr] = useState<DashboardArticle | null>(null);

  const totalViews = published.reduce((sum, a) => sum + (a.viewsCount || 0), 0);
  const totalUpvotes = published.reduce((sum, a) => sum + (a.upvotesCount || 0), 0);

  async function handleDelete(article: DashboardArticle) {
    if (!confirm(`Delete "${article.title}"? This can't be undone.`)) return;

    haptics.medium();
    try {
      const res = await fetch(`/api/articles/${article.slug}`, { method: "DELETE" });
      if (!res.ok) throw new Error();

      toast.success("Article deleted");
      if (article.status === "PUBLISHED") {
        setPublished((prev) => prev.filter((a) => a.id !== article.id));
      } else if (article.status === "DRAFT") {
        setDrafts((prev) => prev.filter((a) => a.id !== article.id));
      } else {
        setArchived((prev) => prev.filter((a) => a.id !== article.id));
      }
    } catch {
      toast.error("Couldn't delete the article. Try again.");
    }
  }

  async function handleArchiveToggle(article: DashboardArticle) {
    const isCurrentlyArchived = article.status === "ARCHIVED";
    const nextStatus = isCurrentlyArchived ? "PUBLISHED" : "ARCHIVED";
    const actionLabel = isCurrentlyArchived ? "unarchive" : "archive";

    haptics.light();
    try {
      const res = await fetch(`/api/articles/${article.slug}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: nextStatus }),
      });

      if (!res.ok) throw new Error(`Failed to ${actionLabel}`);

      const updated = { ...article, status: nextStatus as any };
      toast.success(isCurrentlyArchived ? "Published again" : "Archived");

      if (isCurrentlyArchived) {
        setArchived((prev) => prev.filter((a) => a.id !== article.id));
        setPublished((prev) => [updated, ...prev]);
      } else {
        setPublished((prev) => prev.filter((a) => a.id !== article.id));
        setArchived((prev) => [updated, ...prev]);
      }
    } catch {
      toast.error(`Couldn't ${actionLabel} the article. Try again.`);
    }
  }

  function handleShare(article: DashboardArticle) {
    const url = `${CANONICAL_ARTICLE_HOST}/articles/${article.slug}`;
    navigator.clipboard
      ?.writeText(url)
      .then(() => toast.success("Link copied"))
      .catch(() => toast.error("Couldn't copy the link."));
  }

  const currentList = activeTab === "published" ? published : activeTab === "drafts" ? drafts : archived;

  const tabs = [
    { value: "published", label: "Published", count: published.length },
    { value: "drafts", label: "Drafts", count: drafts.length },
    { value: "archived", label: "Archived", count: archived.length },
  ] as const;

  return (
    <BoardPage
      title="My articles"
      back={{ href: "/articles", label: "All articles" }}
      className="max-w-3xl"
      description={
        published.length > 0
          ? `${totalViews} reads and ${totalUpvotes} upvotes across ${published.length} published ${published.length === 1 ? "article" : "articles"}.`
          : "Your published articles, drafts and archive."
      }
      actions={
        <Button asChild>
          <Link href="/articles/new">
            <Plus className="size-4" />
            New article
          </Link>
        </Button>
      }
    >
      <fieldset className={cn(BOARD_INSET, "mb-2 flex gap-5")}>
        <legend className="sr-only">Show articles</legend>
        {tabs.map((tab) => (
          <button
            key={tab.value}
            type="button"
            aria-pressed={activeTab === tab.value}
            onClick={() => setActiveTab(tab.value)}
            className={captionTabClass(activeTab === tab.value)}
          >
            {tab.label}
            <CaptionTabCount>{tab.count}</CaptionTabCount>
            {activeTab === tab.value && <CaptionTabMark />}
          </button>
        ))}
      </fieldset>

      {currentList.length > 0 ? (
        <ul className="divide-y divide-border board-sheet px-4">
          {currentList.map((item) => (
            <DashboardArticleRow
              key={item.id}
              item={item}
              onShowQr={() => setSelectedArticleForQr(item)}
              onCopyLink={() => handleShare(item)}
              onArchiveToggle={() => handleArchiveToggle(item)}
              onDelete={() => handleDelete(item)}
            />
          ))}
        </ul>
      ) : (
        <EmptyState
          icon={FileText}
          title={EMPTY_COPY[activeTab]}
          description="Write about your placement prep, a project or campus life."
          action={
            <Button asChild>
              <Link href="/articles/new">Write an article</Link>
            </Button>
          }
          bordered
        />
      )}

      {selectedArticleForQr && (
        <BrandedQrModal
          isOpen={Boolean(selectedArticleForQr)}
          onClose={() => setSelectedArticleForQr(null)}
          title={selectedArticleForQr.title}
          subtitle={`${selectedArticleForQr.readingTimeMinutes || 3} min read`}
          badgeText="Article"
          shortUrl={`${CANONICAL_ARTICLE_HOST}/articles/${selectedArticleForQr.slug}`}
          category="article"
        />
      )}
    </BoardPage>
  );
}

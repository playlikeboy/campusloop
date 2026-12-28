"use client";

import {
  Bookmark,
  BookOpen,
  FileQuestion,
  FlaskConical,
  Search,
  Trash2,
  Zap,
} from "lucide-react";
import Link from "next/link";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import useSWR from "swr";
import { AcademicAiStudyBar } from "@/components/academics/academic-ai-study-bar";
import { BoardPage } from "@/components/shells/board-page";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Chip } from "@/components/ui/chip";
import { EmptyState } from "@/components/ui/empty-state";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { fetcher } from "@/lib/api";
import { haptics } from "@/lib/haptics";
import { sounds } from "@/lib/sounds";

interface AcademicResourceItem {
  id: string;
  title: string;
  description?: string | null;
  subjectCode: string;
  subjectName: string;
  branch: string;
  semester: number;
  resourceType: string;
  moduleOrChapter?: string | null;
  fileUrl?: string | null;
  driveUrl?: string | null;
  viewsCount: number;
  downloadsCount: number;
  upvotesCount: number;
  savedSemester?: number;
  savedAt?: string;
  institution?: {
    id: string;
    name: string;
    slug: string;
  } | null;
}

const MATERIAL_TYPES = [
  { id: "ALL", label: "All Formats" },
  { id: "NOTES", label: "Notes", icon: BookOpen },
  { id: "PYQ", label: "PYQs", icon: FileQuestion },
  { id: "CHEAT_SHEET", label: "Cheat Sheets", icon: Zap },
  { id: "LAB_MANUAL", label: "Lab Manuals", icon: FlaskConical },
] as const;

export function SavedMaterialsClient() {
  const [selectedSemester, setSelectedSemester] = useState<number | "ALL">("ALL");
  const [selectedType, setSelectedType] = useState<string>("ALL");
  const [searchQuery, setSearchQuery] = useState("");
  const [savingPackSem, setSavingPackSem] = useState<number | null>(null);

  const { data, error, isLoading, mutate } = useSWR<{
    items: AcademicResourceItem[];
    total: number;
    bySemester: Record<number, AcademicResourceItem[]>;
    availableSemesters: number[];
  }>("/api/academics/saved", fetcher);

  const savedItems = data?.items || [];

  // Auto-organize filtered items by subject
  const filteredItems = useMemo(() => {
    return savedItems.filter((item) => {
      const matchSem =
        selectedSemester === "ALL" || (item.savedSemester || item.semester) === selectedSemester;
      const matchType = selectedType === "ALL" || item.resourceType === selectedType;
      const matchQuery =
        !searchQuery.trim() ||
        item.title.toLowerCase().includes(searchQuery.toLowerCase()) ||
        item.subjectCode.toLowerCase().includes(searchQuery.toLowerCase()) ||
        item.subjectName.toLowerCase().includes(searchQuery.toLowerCase());
      return matchSem && matchType && matchQuery;
    });
  }, [savedItems, selectedSemester, selectedType, searchQuery]);

  // Group by Subject Code
  const groupedBySubject = useMemo(() => {
    const groups: Record<
      string,
      { code: string; name: string; semester: number; items: AcademicResourceItem[] }
    > = {};

    for (const item of filteredItems) {
      const code = item.subjectCode || "GENERAL";
      if (!groups[code]) {
        groups[code] = {
          code,
          name: item.subjectName || code,
          semester: item.savedSemester || item.semester || 1,
          items: [],
        };
      }
      groups[code].items.push(item);
    }

    return Object.values(groups).sort((a, b) => a.code.localeCompare(b.code));
  }, [filteredItems]);

  async function handleRemove(id: string) {
    try {
      const res = await fetch(`/api/academics/${id}/analytics`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "UNSAVE" }),
      });
      if (res.ok) {
        toast.success("Removed from Saved");
        mutate(
          (prev) =>
            prev
              ? {
                  ...prev,
                  items: prev.items.filter((i) => i.id !== id),
                  total: Math.max(0, prev.total - 1),
                }
              : prev,
          false
        );
      }
    } catch {
      toast.error("Couldn't remove it. Check your internet and try again.");
    }
  }

  async function handleSaveSemesterPack(sem: number) {
    sounds.send();
    haptics.medium();
    setSavingPackSem(sem);

    try {
      const res = await fetch("/api/academics/saved/semester-pack", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ semester: sem }),
      });
      const resData = (await res.json()) as any;

      if (res.ok && resData.success) {
        sounds.pop();
        haptics.success();
        toast.success(resData.message || `Saved semester ${sem} files`);
        mutate();
      } else {
        toast.error(resData.message || `No files for semester ${sem} yet.`);
      }
    } catch {
      toast.error("Couldn't save. Check your connection and try again.");
    } finally {
      setSavingPackSem(null);
    }
  }

  return (
    <BoardPage
      title="Saved notes"
      back={{ href: "/academics/study-material", label: "Study material" }}
      className="board-stack max-w-3xl"
      loose
      description={`${savedItems.length === 1 ? "1 file" : `${savedItems.length} files`} you bookmarked, sorted by semester.`}
    >
      <section
        className="space-y-3 board-sheet p-4 sm:p-5"
        aria-labelledby="sem-pack-title"
      >
        <div className="space-y-1">
          <h2 id="sem-pack-title" className="text-lg text-fg">
            Save a whole semester
          </h2>
          <p className="text-sm text-fg-muted">
            Adds the notes, PYQs and cheat sheets for that semester to Saved.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {[1, 2, 3, 4, 5, 6, 7, 8].map((sem) => (
            <Button
              key={sem}
              variant="pill"
              size="sm"
              disabled={savingPackSem !== null}
              loading={savingPackSem === sem}
              onClick={() => handleSaveSemesterPack(sem)}
              aria-label={`Save all files for semester ${sem}`}
            >
              Sem {sem}
            </Button>
          ))}
        </div>
      </section>

      <div className="space-y-2 py-1">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 no-scrollbar sm:mx-0 sm:px-0">
            {(["ALL", 1, 2, 3, 4, 5, 6, 7, 8] as const).map((sem) => (
              <Chip
                key={sem}
                size="sm"
                selected={selectedSemester === sem}
                onSelectedChange={() => {
                  setSelectedSemester(sem);
                }}
              >
                {sem === "ALL" ? "All" : `Sem ${sem}`}
              </Chip>
            ))}
          </div>
          <div className="relative w-full sm:w-64">
            <Search
              className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-fg-subtle"
              aria-hidden="true"
            />
            <Input
              type="search"
              aria-label="Search saved files"
              placeholder="Search saved"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="pl-10"
            />
          </div>
        </div>
        <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 no-scrollbar sm:mx-0 sm:px-0">
          {MATERIAL_TYPES.map((type) => (
            <Chip
              key={type.id}
              size="sm"
              selected={selectedType === type.id}
              onSelectedChange={() => {
                setSelectedType(type.id);
              }}
            >
              {type.label}
            </Chip>
          ))}
        </div>
      </div>

      {isLoading ? (
        <div className="divide-y divide-border board-sheet" role="status">
          <span className="sr-only">Loading saved files</span>
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="space-y-2 p-4">
              <Skeleton className="h-5 w-20 rounded-full" />
              <Skeleton className="h-5 w-3/4 rounded-sm" />
            </div>
          ))}
        </div>
      ) : groupedBySubject.length > 0 ? (
        <div className="space-y-6">
          {groupedBySubject.map((group) => (
            <section key={group.code} className="space-y-2" aria-label={group.name}>
              <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
                <h2 className="flex items-center gap-2 text-lg text-fg">
                  <Badge variant="outline">{group.code}</Badge>
                  {group.name}
                </h2>
                <span className="text-sm text-fg-muted">
                  Sem {group.semester} · {group.items.length} {group.items.length === 1 ? "file" : "files"}
                </span>
              </div>
              <ul className="divide-y divide-border board-sheet">
                {group.items.map((item) => (
                  <li key={item.id} className="flex flex-col gap-2 p-4 sm:flex-row sm:items-center sm:gap-4">
                    <div className="min-w-0 flex-1 space-y-1">
                      <Badge variant="neutral">{item.resourceType}</Badge>
                      <h3 className="line-clamp-2 font-sans text-base font-semibold text-fg">
                        <Link
                          href={`/academics/study-material/${item.id}`}
                          className="rounded-xs hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                        >
                          {item.title}
                        </Link>
                      </h3>
                      {item.moduleOrChapter && <p className="text-sm text-fg-muted">{item.moduleOrChapter}</p>}
                    </div>
                    <div className="flex items-center justify-between gap-1">
                      <AcademicAiStudyBar
                        title={item.title}
                        subjectCode={item.subjectCode}
                        materialUrl={
                          item.fileUrl ||
                          item.driveUrl ||
                          `https://campusloop.space/academics/study-material/${item.id}`
                        }
                        pageUrl={`https://campusloop.space/academics/study-material/${item.id}`}
                        compact={true}
                      />
                      <Button
                        variant="ghost"
                        size="icon"
                        onClick={() => handleRemove(item.id)}
                        aria-label={`Remove ${item.title} from saved`}
                      >
                        <Trash2 className="size-4" aria-hidden="true" />
                      </Button>
                    </div>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      ) : error ? (
        <EmptyState
          bordered
          icon={Bookmark}
          title="Couldn't load your saved files"
          description="Check your connection and try again."
          action={
            <Button variant="secondary" onClick={() => mutate()}>
              Try again
            </Button>
          }
        />
      ) : savedItems.length > 0 ? (
        <EmptyState
          bordered
          icon={Search}
          title="Nothing matches"
          description="Try another semester, type or search."
          action={
            <Button
              variant="secondary"
              onClick={() => {
                setSelectedSemester("ALL");
                setSelectedType("ALL");
                setSearchQuery("");
              }}
            >
              Clear filters
            </Button>
          }
        />
      ) : (
        <EmptyState
          bordered
          icon={Bookmark}
          title="Nothing saved yet"
          description="Tap the bookmark on any note or PYQ to keep it here."
          action={
            <Button asChild>
              <Link href="/academics/study-material">Browse study material</Link>
            </Button>
          }
        />
      )}
    </BoardPage>
  );
}

"use client";

import { ExternalLink, FileText, Search } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { Button } from "@/ui/button";
import { Chip } from "@/ui/chip";
import { EmptyState } from "@/ui/empty-state";
import { Input } from "@/ui/input";
import { trackAcademicSourceClick } from "@/lib/browser/ga4";
import {
  type AcademicSource,
  type AcademicSourceCategory,
  SOURCE_CATEGORY_LABELS,
  VERIFIED_ACADEMIC_SOURCES,
} from "@/features/academics/lib/academic-sources-data";

export type { AcademicSource } from "@/features/academics/lib/academic-sources-data";
export { VERIFIED_ACADEMIC_SOURCES } from "@/features/academics/lib/academic-sources-data";

const CATEGORY_FILTERS: { id: "all" | AcademicSourceCategory; label: string }[] = [
  { id: "all", label: "All" },
  { id: "Official University Archive", label: "College archives" },
  { id: "Curated Student Hub", label: "Student sites" },
  { id: "State Tech Board", label: "State universities" },
  { id: "National Repository", label: "National" },
];

export function AcademicSourcesDirectory() {
  const [activeCategory, setActiveCategory] = useState<string>("all");
  const [search, setSearch] = useState("");

  const q = search.trim().toLowerCase();
  const filteredSources = VERIFIED_ACADEMIC_SOURCES.filter((s) => {
    const matchesCategory = activeCategory === "all" || s.category === activeCategory;
    const matchesSearch =
      !q ||
      s.name.toLowerCase().includes(q) ||
      s.university.toLowerCase().includes(q) ||
      s.coverage.toLowerCase().includes(q);
    return matchesCategory && matchesSearch;
  });

  return (
    <div className="space-y-3">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 scrollbar-none sm:mx-0 sm:px-0">
          {CATEGORY_FILTERS.map((cat) => (
            <Chip
              key={cat.id}
              size="sm"
              selected={activeCategory === cat.id}
              onSelectedChange={() => {
                setActiveCategory(cat.id);
              }}
            >
              {cat.label}
            </Chip>
          ))}
        </div>
        <div className="relative w-full sm:w-72">
          <Search
            className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-fg-subtle"
            aria-hidden="true"
          />
          <Input
            type="search"
            aria-label="Search websites"
            placeholder="Search by college or subject"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="pl-10"
          />
        </div>
      </div>

      {filteredSources.length === 0 ? (
        <EmptyState
          bordered
          icon={Search}
          title="No websites match"
          description="Try another college or subject name."
          action={
            <Button
              variant="secondary"
              onClick={() => {
                setSearch("");
                setActiveCategory("all");
              }}
            >
              Clear search
            </Button>
          }
        />
      ) : (
        <ul className="divide-y divide-border board-sheet">
          {filteredSources.map((source) => (
            <SourceRow key={source.id} source={source} />
          ))}
        </ul>
      )}
    </div>
  );
}

function SourceRow({ source }: { source: AcademicSource }) {
  const track = (action: "browse_internal" | "visit_external") =>
    trackAcademicSourceClick({ id: source.id, name: source.name, university: source.university, action });

  return (
    <li className="space-y-3 p-4 sm:p-5">
      <div>
        <h2 className="text-xl text-fg">{source.name}</h2>
        <p className="text-sm text-fg-muted">
          {source.university} · {SOURCE_CATEGORY_LABELS[source.category]}
        </p>
      </div>
      <div className="space-y-1.5 text-sm">
        <p className="text-fg">{source.description}</p>
        <p className="text-fg-muted">
          <span className="font-semibold text-fg">Covers:</span> {source.coverage}
        </p>
        <p className="text-fg-muted">
          <span className="font-semibold text-fg">Has:</span> {source.offers}
        </p>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Button asChild size="sm">
          <Link href={source.campusLoopFilterUrl} onClick={() => track("browse_internal")}>
            <FileText className="size-4" aria-hidden="true" />
            Browse on CampusLoop
          </Link>
        </Button>
        <Button asChild size="sm" variant="ghost">
          <a
            href={source.officialUrl}
            target="_blank"
            rel="noopener noreferrer"
            onClick={() => track("visit_external")}
          >
            Open site
            <ExternalLink className="size-3.5" aria-hidden="true" />
            <span className="sr-only">(opens in a new tab)</span>
          </a>
        </Button>
      </div>
    </li>
  );
}

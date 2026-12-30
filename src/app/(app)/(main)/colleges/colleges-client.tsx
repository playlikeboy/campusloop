"use client";

import { ChevronDown, Plus, Search, X } from "lucide-react";
import { useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { AddCollegeModal } from "@/features/colleges/components/add-college-modal";
import {
  AllIndiaCollegePodium,
  type LeaderboardCollegeItem,
} from "@/features/colleges/components/all-india-college-podium";
import {
  CollegeDirectoryList,
  CollegeListSkeleton,
  CollegePager,
  CollegeStandingsList,
} from "@/features/colleges/components/college-directory-list";
import type { CollegeItem } from "@/features/colleges/components/college-hub-row";
import { BOARD_INSET, BoardPage } from "@/features/shell/components/board-page";
import { Button } from "@/ui/button";
import { CaptionTabMark, captionTabClass } from "@/ui/caption-tab";
import { Chip } from "@/ui/chip";
import { fieldClassName, Input } from "@/ui/input";
import { fetcher } from "@/lib/browser/api";
import { COLLEGE_DIRECTORY_STATES, COLLEGES_PAGE_SIZE, directoryPlace } from "@/lib/colleges/directory-shared";
import { countryName, isForeignCountry, normalizeCountryCode } from "@/lib/country";
import { cn } from "@/lib/utils";

const CATEGORY_FILTERS = [
  { id: "ALL", label: "All" },
  { id: "IIT_NIT", label: "IITs & NITs" },
  { id: "NIRF", label: "NIRF top 100" },
  { id: "CENTRAL", label: "Central universities" },
  { id: "INDIA", label: "India" },
  { id: "INTL", label: "Outside India" },
];

const VIEW_TABS = [
  { id: "directory", label: "All colleges" },
  { id: "leaderboard", label: "Most active" },
] as const;

/** The state list for the chosen country: India's states by default, none when a country has no state pages. */
function statesFor(country: string | null, countryStates: string[], selected: string): string[] {
  const states: string[] = isForeignCountry(country) ? countryStates : [...COLLEGE_DIRECTORY_STATES];
  // A link can name a state that is not on the list. Keep it selectable, or the box would show the wrong one.
  if (selected !== "ALL" && !states.includes(selected)) states.unshift(selected);
  return states.length > 0 ? ["ALL", ...states] : [];
}

/** Filters that still mean something once one country is picked. */
function filtersFor(country: string | null) {
  if (!country) return CATEGORY_FILTERS;
  return country === "IN" ? CATEGORY_FILTERS.filter(({ id }) => id !== "INDIA" && id !== "INTL") : [];
}

interface CollegesClientProps {
  /** Server-rendered first page (page, state and country only) so college links exist in the initial HTML. */
  initialColleges?: CollegeItem[];
  initialTotal?: number;
  initialTotalPages?: number;
  /** States with their own page, when the URL names a country outside India. */
  countryStates?: string[];
}

export default function CollegesClient({
  initialColleges,
  initialTotal,
  initialTotalPages,
  countryStates = [],
}: CollegesClientProps) {
  const searchParams = useSearchParams();

  const initialTab = searchParams.get("tab") === "leaderboard" ? "leaderboard" : "directory";
  const initialSearch = searchParams.get("q") || "";
  const initialCategory = searchParams.get("category") || "ALL";
  const initialState = searchParams.get("state") || "ALL";
  const initialCountry = normalizeCountryCode(searchParams.get("country"));
  const initialPage = parseInt(searchParams.get("page") || "1", 10) || 1;

  const [activeTab, setActiveTab] = useState<"directory" | "leaderboard">(initialTab);
  const [search, setSearch] = useState(initialSearch);
  const [selectedCategory, setSelectedCategory] = useState(initialCategory);
  const [selectedState, setSelectedState] = useState(initialState);
  /** Set by country links (landing page, "Colleges by country"); cleared with its chip. */
  const [selectedCountry, setSelectedCountry] = useState(initialCountry);
  const [page, setPage] = useState(initialPage);
  const [limit] = useState(COLLEGES_PAGE_SIZE);
  const [total, setTotal] = useState(initialTotal ?? 0);
  const [totalPages, setTotalPages] = useState(initialTotalPages ?? 1);
  const [colleges, setColleges] = useState<CollegeItem[]>(initialColleges ?? []);
  const [loading, setLoading] = useState(!initialColleges);
  // The server already rendered the first page; skip the duplicate fetch on mount.
  const skipFirstFetch = useRef(Boolean(initialColleges));

  function hrefFor(overrides: { page?: number; category?: string }) {
    const params = new URLSearchParams();
    if (activeTab !== "directory") params.set("tab", activeTab);
    if (search.trim()) params.set("q", search.trim());
    const nextCategory = overrides.category ?? selectedCategory;
    if (nextCategory !== "ALL") params.set("category", nextCategory);
    if (selectedState !== "ALL") params.set("state", selectedState);
    if (selectedCountry) params.set("country", selectedCountry);
    const nextPage = overrides.page ?? page;
    if (nextPage > 1) params.set("page", String(nextPage));
    const query = params.toString();
    return query ? `/colleges?${query}` : "/colleges";
  }

  const [leaderboard, setLeaderboard] = useState<LeaderboardCollegeItem[]>([]);
  const [leaderboardLoading, setLeaderboardLoading] = useState(false);

  const [showAddModal, setShowAddModal] = useState(false);
  const [newCollegeName, setNewCollegeName] = useState("");
  const [newCollegeState, setNewCollegeState] = useState("");
  const [newCollegeDistrict, setNewCollegeDistrict] = useState("");
  const [newCollegeWebsite, setNewCollegeWebsite] = useState("");
  const [submitting, setSubmitting] = useState(false);

  // Sync state with URL
  const isFirstRender = useRef(true);
  useEffect(() => {
    if (isFirstRender.current) {
      isFirstRender.current = false;
      return;
    }

    const params = new URLSearchParams();
    if (activeTab !== "directory") params.set("tab", activeTab);
    if (search.trim()) params.set("q", search.trim());
    if (selectedCategory !== "ALL") params.set("category", selectedCategory);
    if (selectedState !== "ALL") params.set("state", selectedState);
    if (selectedCountry) params.set("country", selectedCountry);
    if (page > 1) params.set("page", String(page));

    const query = params.toString();
    const newUrl = query ? `/colleges?${query}` : "/colleges";

    if (typeof window !== "undefined" && window.location.pathname + window.location.search !== newUrl) {
      window.history.replaceState(null, "", newUrl);
    }
  }, [activeTab, search, selectedCategory, selectedState, selectedCountry, page]);

  // Fetch Directory Colleges
  useEffect(() => {
    if (skipFirstFetch.current) {
      skipFirstFetch.current = false;
      return;
    }
    let ignore = false;
    async function fetchColleges() {
      setLoading(true);
      try {
        const url = new URL("/api/colleges", window.location.origin);
        url.searchParams.set("page", String(page));
        url.searchParams.set("limit", String(limit));
        if (search.trim()) url.searchParams.set("q", search.trim());
        if (selectedState !== "ALL") url.searchParams.set("state", selectedState);
        if (selectedCountry) url.searchParams.set("country", selectedCountry);
        if (selectedCategory !== "ALL") url.searchParams.set("category", selectedCategory);

        const data = await fetcher<{
          colleges: CollegeItem[];
          total?: number;
          totalPages?: number;
          hasMore: boolean;
        }>(url.toString());
        if (!ignore) {
          setColleges(data.colleges || []);
          if (typeof data.total === "number") setTotal(data.total);
          if (typeof data.totalPages === "number") setTotalPages(data.totalPages);
        }
      } catch (err) {
        console.error("Failed to load colleges:", err);
      } finally {
        if (!ignore) setLoading(false);
      }
    }

    const timer = setTimeout(() => fetchColleges(), 200);
    return () => {
      ignore = true;
      clearTimeout(timer);
    };
  }, [search, selectedState, selectedCountry, selectedCategory, page, limit]);

  // Most active colleges: top 3 on the list view, top 50 on the Most active view
  useEffect(() => {
    let ignore = false;
    async function fetchLeaderboard() {
      setLeaderboardLoading(true);
      try {
        const url = new URL("/api/colleges/leaderboard", window.location.origin);
        url.searchParams.set("limit", activeTab === "leaderboard" ? "50" : "3");
        if (selectedState !== "ALL") url.searchParams.set("state", selectedState);
        if (selectedCategory !== "ALL") url.searchParams.set("category", selectedCategory);

        const data = await fetcher<{
          leaderboard: LeaderboardCollegeItem[];
        }>(url.toString());
        if (!ignore && data.leaderboard) {
          setLeaderboard(data.leaderboard);
        }
      } catch (err) {
        console.error("Failed to load leaderboard:", err);
      } finally {
        if (!ignore) setLeaderboardLoading(false);
      }
    }

    fetchLeaderboard();
    return () => {
      ignore = true;
    };
  }, [activeTab, selectedState, selectedCategory]);

  async function handleAddCollege(e: React.FormEvent) {
    e.preventDefault();
    if (!newCollegeName.trim() || submitting) return;

    setSubmitting(true);
    try {
      const res = await fetch("/api/colleges", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: newCollegeName,
          state: newCollegeState,
          district: newCollegeDistrict,
          website: newCollegeWebsite,
        }),
      });

      if (!res.ok) throw new Error("Couldn't send your request. Check the name and try again.");

      toast.success("Thanks! We'll review your college and add it soon.");
      setShowAddModal(false);
      setNewCollegeName("");
      setNewCollegeState("");
      setNewCollegeDistrict("");
      setNewCollegeWebsite("");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Couldn't send your request. Try again.");
    } finally {
      setSubmitting(false);
    }
  }

  const searchTrimmed = search.trim();
  const stateOptions = statesFor(selectedCountry, countryStates, selectedState);

  return (
    <BoardPage
      title={selectedCountry ? `Colleges in ${directoryPlace(selectedState, selectedCountry)}` : "Colleges"}
      description={`${total > 0 ? `${total.toLocaleString("en")} ${total === 1 ? "college" : "colleges"}. ` : ""}Find yours and see what students are posting.`}
      className="min-h-dvh max-w-3xl pb-12"
      actions={
        <Button variant="outline" size="header" onClick={() => setShowAddModal(true)}>
          <Plus />
          <span className="hidden sm:inline">Add your college</span>
          <span className="sm:hidden">Add yours</span>
        </Button>
      }
    >
      <fieldset className={cn(BOARD_INSET, "flex gap-5")}>
        <legend className="sr-only">View</legend>
        {VIEW_TABS.map((tab) => (
          <button
            key={tab.id}
            type="button"
            aria-pressed={activeTab === tab.id}
            onClick={() => {
              setActiveTab(tab.id);
              setPage(1);
            }}
            className={captionTabClass(activeTab === tab.id)}
          >
            {tab.label}
            {activeTab === tab.id && <CaptionTabMark />}
          </button>
        ))}
      </fieldset>

      <section aria-label="Search and filters" className={cn(BOARD_INSET, "space-y-3 py-3")}>
        <div className="flex flex-col gap-2 sm:flex-row">
          <div className="relative flex-1">
            <Search
              className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-fg-subtle"
              aria-hidden="true"
            />
            <Input
              type="search"
              aria-label="Search colleges"
              placeholder="College name, city or country"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              className="pr-11 pl-10"
            />
            {search && (
              <Button
                variant="ghost"
                size="icon-sm"
                onClick={() => setSearch("")}
                aria-label="Clear search"
                className="absolute top-1/2 right-1 -translate-y-1/2"
              >
                <X />
              </Button>
            )}
          </div>

          {stateOptions.length > 0 && (
            <div className="relative shrink-0 sm:w-52">
              <select
                aria-label="State"
                value={selectedState}
                onChange={(e) => {
                  setSelectedState(e.target.value);
                  setPage(1);
                }}
                className={cn(fieldClassName, "h-11 cursor-pointer appearance-none pr-10")}
              >
                {stateOptions.map((s) => (
                  <option key={s} value={s}>
                    {s === "ALL" ? "All states" : s}
                  </option>
                ))}
              </select>
              <ChevronDown
                className="pointer-events-none absolute top-1/2 right-3.5 size-4 -translate-y-1/2 text-fg-subtle"
                aria-hidden="true"
              />
            </div>
          )}
        </div>

        <fieldset className="no-scrollbar -mx-4 flex gap-2 overflow-x-auto px-4 sm:mx-0 sm:px-0">
          <legend className="sr-only">College type</legend>
          {selectedCountry && (
            <Chip
              size="sm"
              selected
              aria-label={`Remove country filter: ${countryName(selectedCountry)}`}
              onClick={() => {
                // A state abroad means nothing without its country.
                if (isForeignCountry(selectedCountry)) setSelectedState("ALL");
                setSelectedCountry(null);
                setPage(1);
              }}
            >
              {countryName(selectedCountry)}
              <X className="ml-1 size-3.5" aria-hidden="true" />
            </Chip>
          )}
          {filtersFor(selectedCountry).map((cat) => (
            <Chip
              key={cat.id}
              size="sm"
              selected={selectedCategory === cat.id}
              onClick={() => {
                setSelectedCategory(cat.id);
                setPage(1);
              }}
            >
              {cat.label}
            </Chip>
          ))}
        </fieldset>
      </section>

      {activeTab === "directory" && (
        <section aria-label="College list" className="board-stack">
          {page === 1 && !searchTrimmed && !selectedCountry && (
            <AllIndiaCollegePodium
              leaderboard={leaderboard.slice(0, 3)}
              loading={leaderboardLoading && leaderboard.length === 0}
              onExploreMore={() => {
                setActiveTab("leaderboard");
                setPage(1);
              }}
            />
          )}

          {loading ? (
            <CollegeListSkeleton />
          ) : (
            <CollegeDirectoryList colleges={colleges} onRequest={() => setShowAddModal(true)} />
          )}

          {!loading && colleges.length > 0 && (
            <CollegePager
              page={page}
              totalPages={totalPages}
              hrefFor={(p) => hrefFor({ page: p })}
              onPage={setPage}
            />
          )}
        </section>
      )}

      {activeTab === "leaderboard" && (
        <section aria-label="Most active colleges">
          {leaderboardLoading ? <CollegeListSkeleton /> : <CollegeStandingsList leaderboard={leaderboard} />}
        </section>
      )}

      <AddCollegeModal
        isOpen={showAddModal}
        onClose={() => setShowAddModal(false)}
        newCollegeName={newCollegeName}
        setNewCollegeName={setNewCollegeName}
        newCollegeState={newCollegeState}
        setNewCollegeState={setNewCollegeState}
        newCollegeDistrict={newCollegeDistrict}
        setNewCollegeDistrict={setNewCollegeDistrict}
        newCollegeWebsite={newCollegeWebsite}
        setNewCollegeWebsite={setNewCollegeWebsite}
        submitting={submitting}
        onSubmit={handleAddCollege}
      />
    </BoardPage>
  );
}

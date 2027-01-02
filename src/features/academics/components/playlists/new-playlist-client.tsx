"use client";

import { Check, Loader2, Plus, Search, Trash2 } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { toast } from "sonner";
import {
  PLAYLIST_COVER_THEMES,
  type PlaylistCoverTheme,
  playlistCoverClass,
} from "@/features/academics/lib/playlist-cover";
import { BOARD_INSET, BoardPage } from "@/features/shell/components/board-page";
import { Button } from "@/ui/button";
import { Input } from "@/ui/input";
import { Label } from "@/ui/label";
import { type ComboboxOption, SearchableCombobox } from "@/ui/searchable-combobox";
import { Textarea } from "@/ui/textarea";
import { haptics } from "@/lib/browser/haptics";
import { sounds } from "@/lib/browser/sounds";
import { cn } from "@/lib/utils";

const GRADIENTS = PLAYLIST_COVER_THEMES;

const CATEGORIES = [
  { value: "SEMESTER_PACK", label: "Full semester" },
  { value: "EXAM_PREP", label: "Midsem / endsem prep" },
  { value: "SUBJECT_BUNDLE", label: "One subject" },
  { value: "GATE", label: "GATE and placements" },
  { value: "CUSTOM", label: "Other" },
];

const BRANCHES = [
  "All",
  "Computer Science",
  "Information Technology",
  "ECE",
  "Electrical",
  "Mechanical",
  "Civil",
  "Chemical",
  "Biotechnology",
];

const CATEGORY_OPTIONS: ComboboxOption[] = CATEGORIES.map((cat) => ({
  value: cat.value,
  label: cat.label,
}));

const BRANCH_OPTIONS: ComboboxOption[] = BRANCHES.map((b) => ({
  value: b,
  label: b,
}));

const SEMESTER_OPTIONS: ComboboxOption[] = [
  { value: "all", label: "All Semesters" },
  ...[1, 2, 3, 4, 5, 6, 7, 8].map((s) => ({
    value: String(s),
    label: `Semester ${s}`,
  })),
];

interface ResourceSearchResult {
  id: string;
  title: string;
  subjectCode: string;
  subjectName: string;
  branch: string;
  semester: number;
  resourceType: string;
}

export function NewPlaylistClient() {
  const router = useRouter();

  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [category, setCategory] = useState("SEMESTER_PACK");
  const [branch, setBranch] = useState("Computer Science");
  const [semester, setSemester] = useState("4");
  const [coverGradient, setCoverGradient] = useState<PlaylistCoverTheme>(GRADIENTS[0].value);
  const [visibility] = useState("PUBLIC");

  // Material picker state
  const [selectedResources, setSelectedResources] = useState<ResourceSearchResult[]>([]);
  const [searchQuery, setSearchQuery] = useState("");
  const [isSearching, setIsSearching] = useState(false);
  const [searchResults, setSearchResults] = useState<ResourceSearchResult[]>([]);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Answers can arrive out of order; only the latest query may fill the list.
  const searchId = useRef(0);

  async function handleSearch(query: string) {
    setSearchQuery(query);
    searchId.current += 1;
    const id = searchId.current;
    if (!query.trim()) {
      setSearchResults([]);
      setIsSearching(false);
      return;
    }

    setIsSearching(true);
    try {
      const res = await fetch(
        `/api/academics?q=${encodeURIComponent(query.trim())}&limit=8&scope=global&sort=latest`
      );
      if (res.ok) {
        const data = (await res.json()) as any;
        if (id === searchId.current) setSearchResults(data.items || []);
      }
    } catch (err) {
      console.error("Failed to search resources:", err);
    } finally {
      if (id === searchId.current) setIsSearching(false);
    }
  }

  function addResource(res: ResourceSearchResult) {
    if (selectedResources.some((r) => r.id === res.id)) {
      toast.info("Already added to this playlist");
      return;
    }
    setSelectedResources((prev) => [...prev, res]);
  }

  function removeResource(id: string) {
    setSelectedResources((prev) => prev.filter((r) => r.id !== id));
  }

  async function handleSubmit(e?: React.FormEvent) {
    if (e) e.preventDefault();
    if (!title.trim()) {
      toast.error("Add a playlist name first.");
      return;
    }

    if (selectedResources.length === 0) {
      toast.error("Add at least one file to your playlist first.");
      return;
    }

    setIsSubmitting(true);
    try {
      const res = await fetch("/api/academics/playlists", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: title.trim(),
          description: description.trim() || undefined,
          category,
          branch,
          semester: semester === "all" ? null : parseInt(semester, 10),
          coverGradient,
          visibility,
          initialResourceIds: selectedResources.map((r) => r.id),
        }),
      });

      if (!res.ok) {
        const errData = ((await res.json().catch(() => ({}))) || {}) as any;
        throw new Error(errData.error || "Failed to create playlist");
      }

      const data = (await res.json()) as any;
      sounds.pop();
      haptics.success();
      toast.success("Playlist published");
      router.push(`/academics/study-material/playlists/${data.playlist.slug || data.playlist.id}`);
    } catch (err: unknown) {
      const errorMsg = err instanceof Error ? err.message : "Couldn't publish the playlist. Try again.";
      toast.error(errorMsg);
      setIsSubmitting(false);
    }
  }

  return (
    <BoardPage
      title="New playlist"
      back={{ href: "/academics/study-material", label: "Back to study material" }}
      description="Group notes and PYQs for one subject or exam."
    >
      <form onSubmit={handleSubmit} className="board-stack">
        <section className="overflow-hidden board-sheet" aria-label="Cover">
          <div
            className={cn(
              "flex h-28 flex-col justify-end p-4 transition-colors duration-300",
              playlistCoverClass(coverGradient)
            )}
          >
            <p className="line-clamp-1 font-display text-xl font-bold">{title.trim() || "Untitled playlist"}</p>
            <p className="text-sm">
              {branch} · {semester === "all" ? "All semesters" : `Semester ${semester}`} ·{" "}
              {selectedResources.length} {selectedResources.length === 1 ? "file" : "files"}
            </p>
          </div>
          <fieldset className="flex items-center gap-3 p-4">
            <legend className="sr-only">Cover colour</legend>
            <span className="text-sm text-fg-muted">Cover</span>
            {GRADIENTS.map((g) => (
              <button
                key={g.value}
                type="button"
                onClick={() => setCoverGradient(g.value)}
                aria-pressed={coverGradient === g.value}
                className={cn(
                  "flex size-9 shrink-0 cursor-pointer items-center justify-center rounded-full transition-ui outline-none focus-visible:ring-2 focus-visible:ring-ring",
                  g.className,
                  coverGradient === g.value && "ring-2 ring-ring ring-offset-2 ring-offset-surface"
                )}
                title={g.label}
                aria-label={g.label}
              >
                {coverGradient === g.value && <Check className="size-4" aria-hidden="true" />}
              </button>
            ))}
          </fieldset>
        </section>

        <section className="space-y-4 board-sheet p-4 sm:p-5" aria-label="Details">
          <div className="space-y-1.5">
            <Label htmlFor="playlist-title" required>
              Title
            </Label>
            <Input
              id="playlist-title"
              type="text"
              placeholder="e.g. Sem 4 endsem: OS, DBMS, CN"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              required
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="playlist-tips">Tips for your batch (optional)</Label>
            <Textarea
              id="playlist-tips"
              placeholder="Which units to focus on, what usually comes in the exam"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              rows={3}
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="space-y-1.5">
              <Label>Category</Label>
              <SearchableCombobox
                options={CATEGORY_OPTIONS}
                value={category}
                onChange={(val) => setCategory(val)}
                placeholder="Select category..."
                searchPlaceholder="Search category..."
                clearable={false}
              />
            </div>

            <div className="space-y-1.5">
              <Label>Branch</Label>
              <SearchableCombobox
                options={BRANCH_OPTIONS}
                value={branch}
                onChange={(val) => setBranch(val)}
                placeholder="Select branch..."
                searchPlaceholder="Search branch, e.g. CSE"
                clearable={false}
              />
            </div>

            <div className="space-y-1.5">
              <Label>Semester</Label>
              <SearchableCombobox
                options={SEMESTER_OPTIONS}
                value={semester}
                onChange={(val) => setSemester(val)}
                placeholder="Select semester..."
                searchPlaceholder="Search semester (1–8)..."
                clearable={false}
              />
            </div>
          </div>
        </section>

        <section className="space-y-4 board-sheet p-4 sm:p-5" aria-labelledby="playlist-files">
          <div>
            <h2 id="playlist-files" className="text-lg text-fg">
              Files{" "}
              <span className="text-base font-normal text-fg-muted tabular-nums">{selectedResources.length}</span>
            </h2>
            <p className="text-sm text-fg-muted">Search for notes and PYQs to add.</p>
          </div>

          <div className="relative">
            <Search
              className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-fg-subtle"
              aria-hidden="true"
            />
            <Input
              type="search"
              aria-label="Search study material"
              placeholder="Subject name or code, e.g. CS304"
              value={searchQuery}
              onChange={(e) => handleSearch(e.target.value)}
              className="px-10"
            />
            {isSearching && (
              <Loader2
                className="absolute top-1/2 right-3.5 size-4 -translate-y-1/2 animate-spin text-fg-muted"
                aria-hidden="true"
              />
            )}
          </div>

          {searchResults.length > 0 && (
            <ul className="max-h-64 divide-y divide-border overflow-y-auto rounded-md border border-border">
              {searchResults.map((res) => {
                const isSelected = selectedResources.some((r) => r.id === res.id);
                return (
                  <li key={res.id} className="flex items-center justify-between gap-3 p-3">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold text-fg">{res.title}</p>
                      <p className="truncate text-xs text-fg-muted">
                        {res.subjectCode} · {res.resourceType} · Sem {res.semester}
                      </p>
                    </div>
                    <Button
                      type="button"
                      size="sm"
                      variant={isSelected ? "secondary" : "primary"}
                      onClick={() => (isSelected ? removeResource(res.id) : addResource(res))}
                      aria-pressed={isSelected}
                      className="shrink-0"
                    >
                      {isSelected ? <Check aria-hidden="true" /> : <Plus aria-hidden="true" />}
                      {isSelected ? "Added" : "Add"}
                    </Button>
                  </li>
                );
              })}
            </ul>
          )}

          {selectedResources.length > 0 ? (
            <ol className="max-h-72 divide-y divide-border overflow-y-auto border-t border-border">
              {selectedResources.map((item, index) => (
                <li key={item.id} className="flex items-center gap-3 py-2">
                  <span className="w-5 shrink-0 text-center text-sm font-semibold text-fg-muted tabular-nums">
                    {index + 1}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-semibold text-fg">{item.title}</p>
                    <p className="truncate text-xs text-fg-muted">
                      {item.subjectCode} · {item.resourceType}
                    </p>
                  </div>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    onClick={() => removeResource(item.id)}
                    aria-label={`Remove ${item.title} from playlist`}
                  >
                    <Trash2 aria-hidden="true" />
                  </Button>
                </li>
              ))}
            </ol>
          ) : (
            <p className="rounded-md bg-surface-muted px-4 py-6 text-center text-sm text-fg-muted">
              No files yet. Search above to add notes and PYQs.
            </p>
          )}
        </section>

        <div className={cn(BOARD_INSET, "flex items-center justify-end gap-2 pt-2")}>
          <Button asChild variant="ghost">
            <Link href="/academics/study-material">Cancel</Link>
          </Button>
          <Button type="submit" disabled={!title.trim()} loading={isSubmitting}>
            Publish playlist
          </Button>
        </div>
      </form>
    </BoardPage>
  );
}

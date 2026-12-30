"use client";

import { Check, ChevronDown, Globe, Hash, School, Search } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { Sheet, SheetBody, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/ui/sheet";
import { type Community, useCommunities } from "@/features/communities/hooks/use-communities";
import { fetcher } from "@/lib/browser/api";
import { haptics } from "@/lib/browser/haptics";
import { cn } from "@/lib/utils";

export type ComposerScope = "CAMPUS" | "GLOBAL";

function communitySlug(c: Community) {
  if (c.slug?.trim()) return c.slug.trim();
  return c.name
    .toLowerCase()
    .replace(/[^\w\s-]/g, "")
    .replace(/\s+/g, "-");
}

const rowClass =
  "flex min-h-13 w-full cursor-pointer items-center gap-3 rounded-md px-3 py-2 text-left transition-ui hover:bg-surface-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

/**
 * One "Posting to" chip for the composer. It opens a sheet that sets the two
 * values the API takes: scope (everyone or your college) and an optional
 * community. Nothing new: the same choices the old two pickers offered.
 */
export function ComposerAudience({
  scope,
  onScopeChange,
  communityId,
  onCommunityChange,
  campusName,
  lockedCommunityName,
}: {
  scope: ComposerScope;
  onScopeChange: (scope: ComposerScope) => void;
  communityId: string;
  onCommunityChange: (id: string) => void;
  /** Short name of the student's college, when known. */
  campusName?: string | null;
  lockedCommunityName?: string;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [remote, setRemote] = useState<Community[] | null>(null);
  const { communities } = useCommunities();

  const known = useMemo(() => {
    const map = new Map<string, Community>();
    for (const c of communities) map.set(c.id, c);
    for (const c of remote ?? []) map.set(c.id, c);
    return [...map.values()];
  }, [communities, remote]);

  const selected = communityId !== "NONE" ? known.find((c) => c.id === communityId) ?? null : null;

  // Server search for communities you haven't loaded yet.
  useEffect(() => {
    const clean = query.trim().replace(/^c\//, "").replace(/^#/, "");
    if (!clean) {
      setRemote(null);
      return;
    }
    const timer = setTimeout(() => {
      fetcher<Community[]>(`/api/communities?q=${encodeURIComponent(clean)}&limit=15`)
        .then((res) => Array.isArray(res) && setRemote(res))
        .catch(() => {});
    }, 220);
    return () => clearTimeout(timer);
  }, [query]);

  const list = useMemo(() => {
    const clean = query.trim().toLowerCase().replace(/^c\//, "").replace(/^#/, "");
    const rows = clean
      ? known.filter(
          (c) => c.name.toLowerCase().includes(clean) || communitySlug(c).toLowerCase().includes(clean)
        )
      : known;
    // Yours first.
    return [...rows].sort((a, b) => Number(Boolean(b.isMember)) - Number(Boolean(a.isMember))).slice(0, 30);
  }, [known, query]);

  const campusLabel = campusName || "My college";
  const scopeLabel = scope === "CAMPUS" ? campusLabel : "Everyone";
  const ScopeIcon = scope === "CAMPUS" ? School : Globe;

  if (lockedCommunityName) {
    return (
      <span className="inline-flex h-9 items-center gap-1.5 rounded-full bg-surface-muted px-3 text-sm font-medium text-fg-muted">
        <Hash className="size-3.5" aria-hidden />
        c/{lockedCommunityName}
      </span>
    );
  }

  const pickScope = (next: ComposerScope) => {
    haptics.light();
    onScopeChange(next);
  };

  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-haspopup="dialog"
        className={cn(
          "relative inline-flex h-9 max-w-full cursor-pointer items-center gap-1.5 rounded-full bg-surface-muted pl-3 pr-2.5 text-sm text-fg transition-ui",
          "after:absolute after:inset-x-0 after:-inset-y-1 after:content-['']",
          "hover:bg-surface-sunken focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        )}
      >
        <span className="shrink-0 text-fg-muted">Posting to</span>
        <ScopeIcon className="size-3.5 shrink-0 text-brand-text" aria-hidden />
        <span className="min-w-0 truncate font-semibold">
          {selected ? `c/${communitySlug(selected)}` : scopeLabel}
        </span>
        <ChevronDown className="size-3.5 shrink-0 text-fg-muted" aria-hidden />
      </button>

      <SheetContent aria-describedby={undefined}>
        <SheetHeader>
          <SheetTitle>Who sees this?</SheetTitle>
          <SheetDescription>Pick the feed first. A community is optional.</SheetDescription>
        </SheetHeader>
        <SheetBody className="space-y-4">
          <div role="radiogroup" aria-label="Feed" className="space-y-1">
            {(
              [
                { id: "GLOBAL", icon: Globe, label: "Everyone", desc: "Students from every college" },
                { id: "CAMPUS", icon: School, label: campusLabel, desc: "Shows only to your college. Anyone with the link can open it." },
              ] as const
            ).map((opt) => {
              const on = scope === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  role="radio"
                  aria-checked={on}
                  onClick={() => pickScope(opt.id)}
                  className={cn(rowClass, on && "bg-brand-subtle hover:bg-brand-subtle")}
                >
                  <span
                    className={cn(
                      "flex size-9 shrink-0 items-center justify-center rounded-full",
                      on ? "bg-brand text-brand-fg" : "bg-surface-muted text-fg-muted"
                    )}
                  >
                    <opt.icon className="size-4" aria-hidden />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-semibold text-fg">{opt.label}</span>
                    <span className="block truncate text-xs text-fg-muted">{opt.desc}</span>
                  </span>
                  {on && <Check className="size-4 shrink-0 text-brand-text" aria-hidden />}
                </button>
              );
            })}
          </div>

          <div>
            <p className="mb-2 px-1 text-sm font-semibold text-fg">Community</p>
            <label className="relative mb-2 block">
              <span className="sr-only">Search communities</span>
              <Search
                className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-fg-subtle"
                aria-hidden
              />
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search communities"
                className="h-11 w-full rounded-md border border-border bg-surface pl-9 pr-3 text-base text-fg placeholder:text-fg-subtle focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:text-sm"
              />
            </label>
            <div role="radiogroup" aria-label="Community" className="space-y-0.5">
              <button
                type="button"
                role="radio"
                aria-checked={communityId === "NONE"}
                onClick={() => {
                  onCommunityChange("NONE");
                  setOpen(false);
                }}
                className={rowClass}
              >
                <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-surface-muted text-fg-muted">
                  <Hash className="size-4" aria-hidden />
                </span>
                <span className="min-w-0 flex-1 truncate text-sm font-medium text-fg">No community</span>
                {communityId === "NONE" && <Check className="size-4 shrink-0 text-brand-text" aria-hidden />}
              </button>
              {list.map((c) => {
                const on = c.id === communityId;
                return (
                  <button
                    key={c.id}
                    type="button"
                    role="radio"
                    aria-checked={on}
                    onClick={() => {
                      haptics.light();
                      onCommunityChange(c.id);
                      setOpen(false);
                    }}
                    className={rowClass}
                  >
                    <span className="flex size-9 shrink-0 items-center justify-center overflow-hidden rounded-full bg-surface-muted text-xs font-semibold text-fg-muted">
                      {c.avatarUrl ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={c.avatarUrl} alt="" className="size-full object-cover" />
                      ) : (
                        c.name.slice(0, 1).toUpperCase()
                      )}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-medium text-fg">{c.name}</span>
                      <span className="block truncate text-xs text-fg-muted">
                        c/{communitySlug(c)}
                        {c.isMember ? " · Joined" : ""}
                      </span>
                    </span>
                    {on && <Check className="size-4 shrink-0 text-brand-text" aria-hidden />}
                  </button>
                );
              })}
              {list.length === 0 && query.trim() && (
                <p className="px-3 py-4 text-sm text-fg-muted">No community matches “{query.trim()}”.</p>
              )}
            </div>
          </div>
        </SheetBody>
      </SheetContent>
    </Sheet>
  );
}

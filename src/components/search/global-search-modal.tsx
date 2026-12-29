"use client";

import {
  ArrowLeft,
  BookOpen,
  Calendar,
  Clock,
  CornerDownLeft,
  FileText,
  Gamepad2,
  GraduationCap,
  Loader2,
  MessageSquare,
  Search,
  Users,
  X,
  type LucideIcon,
} from "lucide-react";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { ScrollRail } from "@/components/ui/scroll-rail";
import { Skeleton } from "@/components/ui/skeleton";
import { usePresence } from "@/components/ui/use-presence";
import { ROUTES } from "@/constants/navigation";
import { useKeyboardInset } from "@/hooks/use-keyboard-inset";
import { trackSearch } from "@/lib/analytics/ga4";
import { haptics } from "@/lib/haptics";
import type { SearchApiResponse, SearchCategoryFilter, SearchResult } from "@/lib/search/types";
import { cn } from "@/lib/utils";

/** Window event that opens the search sheet. `detail.query` pre-fills the field. */
export const OPEN_SEARCH_EVENT = "campusloop_open_search_palette";

/** Opens the search sheet from anywhere without importing the app shell. */
export function openSearchSheet(query?: string) {
  window.dispatchEvent(new CustomEvent(OPEN_SEARCH_EVENT, { detail: { query } }));
}

// Shared with SearchAutocomplete so both surfaces show the same history.
const RECENT_KEY = "campusloop_recent_searches";
const MAX_RECENT = 8;

function readRecent(): string[] {
  try {
    const raw = JSON.parse(localStorage.getItem(RECENT_KEY) || "[]");
    return Array.isArray(raw) ? raw.filter((s): s is string => typeof s === "string").slice(0, MAX_RECENT) : [];
  } catch {
    return [];
  }
}

function writeRecent(list: string[]) {
  try {
    if (list.length) localStorage.setItem(RECENT_KEY, JSON.stringify(list.slice(0, MAX_RECENT)));
    else localStorage.removeItem(RECENT_KEY);
  } catch {
    /* storage blocked */
  }
}

const CATEGORIES: Array<{ id: SearchCategoryFilter; label: string }> = [
  { id: "ALL", label: "All" },
  { id: "PEOPLE", label: "People" },
  { id: "POSTS", label: "Posts" },
  { id: "COMMUNITIES", label: "Communities" },
  { id: "EVENTS", label: "Events" },
  { id: "ACADEMICS", label: "Study material" },
  { id: "COLLEGES", label: "Colleges" },
  { id: "ARTICLES", label: "Articles" },
];

/** Result groups in display order: keys of `grouped` in /api/search. */
const GROUPS: Array<{ key: string; label: string; icon: LucideIcon }> = [
  { key: "people", label: "People", icon: Users },
  { key: "communities", label: "Communities", icon: Users },
  { key: "events", label: "Events", icon: Calendar },
  { key: "posts", label: "Posts", icon: MessageSquare },
  { key: "academics", label: "Study material", icon: BookOpen },
  { key: "colleges", label: "Colleges", icon: GraduationCap },
  { key: "articles", label: "Articles", icon: FileText },
];

const JUMP_TO: Array<{ href: string; label: string; icon: LucideIcon }> = [
  { href: ROUTES.events, label: "Events", icon: Calendar },
  { href: ROUTES.communities, label: "Communities", icon: Users },
  { href: ROUTES.academics, label: "Study material", icon: BookOpen },
  { href: ROUTES.colleges, label: "Colleges", icon: GraduationCap },
  { href: "/play/games", label: "Games", icon: Gamepad2 },
];

const ROW =
  "flex min-h-12 w-full cursor-pointer items-center gap-3 rounded-md px-3 py-2 text-left transition-ui hover:bg-surface-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

interface GlobalSearchModalProps {
  isOpen: boolean;
  onClose: () => void;
}

/**
 * The app's one search surface. A full-screen sheet on phones with the field
 * pinned at the top; a fixed-size panel from 640px up.
 *
 * Layout stability (the old palette jumped on open and while typing):
 * - portalled to <body>, so no ancestor transform or stacking context moves it;
 * - no scale/rotate entrance on phones, only a fade;
 * - the results area has a fixed height, so it never grows or collapses as
 *   results load; previous results stay up until new ones arrive;
 * - page scroll is locked, reserving the scrollbar gutter on desktop so the
 *   page behind does not shift sideways;
 * - focus uses `preventScroll`, so it never scrolls the page under the sheet;
 * - the field is 16px, so iOS never zooms in.
 * Back (browser, Android, swipe) closes the sheet instead of leaving the page.
 */
export function GlobalSearchModal({ isOpen, onClose }: GlobalSearchModalProps) {
  const router = useRouter();
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const onCloseRef = useRef(onClose);
  const pushedRef = useRef(false);
  const navigatingRef = useRef(false);

  const [query, setQuery] = useState("");
  const [category, setCategory] = useState<SearchCategoryFilter>("ALL");
  const [data, setData] = useState<SearchApiResponse | null>(null);
  const [dataFor, setDataFor] = useState("");
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);
  const [retry, setRetry] = useState(0);
  const [recent, setRecent] = useState<string[]>([]);
  const [active, setActive] = useState(-1);
  const [seed, setSeed] = useState<string | null>(null);
  // Starts false: the first tap can come before this code has loaded, so it may mount already open.
  const [wasOpen, setWasOpen] = useState(false);

  const { mounted, state } = usePresence(isOpen);
  const keyboardInset = useKeyboardInset(isOpen);

  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  // A query passed with the open event (Explore's field) pre-fills the sheet.
  useEffect(() => {
    const onOpen = (e: Event) => {
      const q = (e as CustomEvent<{ query?: string } | undefined>).detail?.query;
      setSeed(typeof q === "string" ? q : null);
    };
    window.addEventListener(OPEN_SEARCH_EVENT, onOpen);
    return () => window.removeEventListener(OPEN_SEARCH_EVENT, onOpen);
  }, []);

  // Reset on every open, during render so the first painted frame is already right.
  if (isOpen !== wasOpen) {
    setWasOpen(isOpen);
    if (isOpen) {
      setQuery(seed ?? "");
      setSeed(null);
      setCategory("ALL");
      setActive(-1);
      setData(null);
      setDataFor("");
      setRecent(readRecent());
    }
  }

  // Focus in the same task as the tap that opened the sheet, so iOS raises the keyboard.
  useLayoutEffect(() => {
    if (!isOpen) return;
    const input = inputRef.current;
    if (!input) return;
    input.focus({ preventScroll: true });
    const end = input.value.length;
    input.setSelectionRange(end, end);
  }, [isOpen]);

  // Lock page scroll. Keep the scrollbar's gutter when the page has one, so nothing behind shifts.
  useLayoutEffect(() => {
    if (!isOpen) return;
    const html = document.documentElement;
    const prev = { overflow: html.style.overflow, gutter: html.style.scrollbarGutter };
    if (window.innerWidth > html.clientWidth) html.style.scrollbarGutter = "stable";
    html.style.overflow = "hidden";
    return () => {
      html.style.overflow = prev.overflow;
      html.style.scrollbarGutter = prev.gutter;
    };
  }, [isOpen]);

  // Back closes the sheet: push an entry for it, close on popstate, and pop it on any other close.
  useEffect(() => {
    if (!isOpen) return;
    navigatingRef.current = false;
    try {
      window.history.pushState({ ...(window.history.state ?? {}), clSearch: true }, "");
      pushedRef.current = true;
    } catch {
      pushedRef.current = false;
    }
    const onPop = () => {
      pushedRef.current = false;
      onCloseRef.current();
    };
    window.addEventListener("popstate", onPop);
    return () => {
      window.removeEventListener("popstate", onPop);
      if (pushedRef.current && !navigatingRef.current) {
        pushedRef.current = false;
        window.history.back();
      }
    };
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onCloseRef.current();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [isOpen]);

  const trimmed = query.trim();

  // Debounced fetch. Old results stay on screen until the new ones land, so the list never collapses.
  useEffect(() => {
    if (!isOpen || !trimmed) {
      setLoading(false);
      setFailed(false);
      return;
    }
    const controller = new AbortController();
    setLoading(true);
    const timer = window.setTimeout(async () => {
      try {
        const res = await fetch(`/api/search?q=${encodeURIComponent(trimmed)}&type=${category}&limit=16`, {
          signal: controller.signal,
        });
        if (!res.ok) throw new Error(String(res.status));
        const json = (await res.json()) as SearchApiResponse;
        setData(json);
        setDataFor(`${trimmed}|${category}`);
        setFailed(false);
        setActive(-1);
      } catch (err) {
        if ((err as Error).name !== "AbortError") setFailed(true);
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }, 200);
    return () => {
      controller.abort();
      window.clearTimeout(timer);
    };
  }, [isOpen, trimmed, category, retry]);

  const groups = useMemo(() => {
    if (!data || !trimmed) return [];
    let start = 0;
    return GROUPS.map((g) => ({ ...g, items: (data.grouped?.[g.key] ?? []).slice(0, category === "ALL" ? 4 : 12) }))
      .filter((g) => g.items.length > 0)
      .map((g) => {
        const withStart = { ...g, start };
        start += g.items.length;
        return withStart;
      });
  }, [data, trimmed, category]);
  const flat = useMemo(() => groups.flatMap((g) => g.items), [groups]);
  const fresh = dataFor === `${trimmed}|${category}`;

  const remember = useCallback((q: string) => {
    const clean = q.trim();
    if (clean.length < 2) return;
    const next = [clean, ...readRecent().filter((s) => s.toLowerCase() !== clean.toLowerCase())].slice(0, MAX_RECENT);
    writeRecent(next);
    setRecent(next);
  }, []);

  const navigateTo = useCallback(
    (href: string, q = trimmed) => {
      if (q) {
        trackSearch(q, category.toLowerCase());
        remember(q);
      }
      // Replace the sheet's own history entry, so Back from the result returns to the page.
      navigatingRef.current = true;
      const replace = pushedRef.current;
      pushedRef.current = false;
      onCloseRef.current();
      if (replace) router.replace(href);
      else router.push(href);
    },
    [category, remember, router, trimmed]
  );

  const seeAll = useCallback(() => {
    if (!trimmed) return;
    const params = new URLSearchParams({ q: trimmed });
    if (category !== "ALL") params.set("type", category.toLowerCase());
    navigateTo(`${ROUTES.explore}?${params.toString()}`);
  }, [category, navigateTo, trimmed]);

  const onInputKey = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "ArrowDown" && flat.length) {
      e.preventDefault();
      setActive((i) => (i + 1) % flat.length);
    } else if (e.key === "ArrowUp" && flat.length) {
      e.preventDefault();
      setActive((i) => (i <= 0 ? flat.length - 1 : i - 1));
    } else if (e.key === "Enter") {
      e.preventDefault();
      const pick = active >= 0 ? flat[active] : null;
      if (pick) navigateTo(pick.href);
      else seeAll();
    }
  };

  // Keep the keyboard-highlighted row in view.
  useEffect(() => {
    if (active < 0) return;
    listRef.current?.querySelector(`[data-index="${active}"]`)?.scrollIntoView({ block: "nearest" });
  }, [active]);

  if (!mounted) return null;

  const removeRecent = (term: string) => {
    const next = recent.filter((s) => s !== term);
    writeRecent(next);
    setRecent(next);
  };

  const body = !trimmed ? (
    <div className="space-y-5 px-2 py-3">
      {recent.length > 0 && (
        <section aria-labelledby="search-recent">
          <div className="flex items-center justify-between px-3 pb-1">
            <h2 id="search-recent" className="text-xs font-semibold text-fg-muted">
              Recent searches
            </h2>
            <button
              type="button"
              onClick={() => {
                writeRecent([]);
                setRecent([]);
              }}
              className="min-h-11 cursor-pointer rounded-full px-3 text-xs font-semibold text-fg-muted transition-ui hover:text-fg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              Clear
            </button>
          </div>
          <ul>
            {recent.map((term) => (
              <li key={term} className="flex items-center">
                <button
                  type="button"
                  onClick={() => {
                    setQuery(term);
                    inputRef.current?.focus({ preventScroll: true });
                  }}
                  className={cn(ROW, "flex-1")}
                >
                  <Clock className="size-4 shrink-0 text-fg-subtle" aria-hidden="true" />
                  <span className="truncate text-sm text-fg">{term}</span>
                </button>
                <button
                  type="button"
                  onClick={() => removeRecent(term)}
                  aria-label={`Remove ${term} from recent searches`}
                  className="flex size-11 shrink-0 cursor-pointer items-center justify-center rounded-full text-fg-subtle transition-ui hover:bg-surface-muted hover:text-fg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <X className="size-4" aria-hidden="true" />
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
      <section aria-labelledby="search-jump">
        <h2 id="search-jump" className="px-3 pb-2 text-xs font-semibold text-fg-muted">
          Jump to
        </h2>
        <div className="flex flex-wrap gap-2 px-3">
          {JUMP_TO.map((j) => (
            <button
              key={j.href}
              type="button"
              onClick={() => navigateTo(j.href, "")}
              className="inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-full bg-surface-muted px-4 text-sm font-medium text-fg-muted transition-ui hover:bg-surface-sunken hover:text-fg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <j.icon className="size-4" aria-hidden="true" />
              {j.label}
            </button>
          ))}
        </div>
      </section>
    </div>
  ) : failed && !fresh ? (
    <div role="alert" className="px-6 py-12 text-center">
      <p className="text-sm font-semibold text-fg">Search didn&rsquo;t load</p>
      <p className="mt-1 text-sm text-fg-muted">Check your connection, then try again.</p>
      <button
        type="button"
        onClick={() => setRetry((n) => n + 1)}
        className="mt-4 inline-flex min-h-11 cursor-pointer items-center rounded-full bg-surface-muted px-5 text-sm font-semibold text-fg transition-ui hover:bg-surface-sunken focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        Try again
      </button>
    </div>
  ) : !data || (!fresh && groups.length === 0) ? (
    <div className="space-y-1 px-2 py-3" aria-hidden="true">
      {Array.from({ length: 6 }).map((_, i) => (
        <div key={i} className="flex min-h-12 items-center gap-3 px-3 py-2">
          <Skeleton className="size-10 shrink-0 rounded-full" />
          <div className="flex-1 space-y-1.5">
            <Skeleton className="h-3.5 w-2/3 rounded-sm" />
            <Skeleton className="h-3 w-1/3 rounded-sm" />
          </div>
        </div>
      ))}
    </div>
  ) : groups.length === 0 ? (
    <div className="px-6 py-12 text-center">
      <p className="text-sm font-semibold text-fg">No matches for &ldquo;{trimmed}&rdquo;</p>
      <p className="mt-1 text-sm text-fg-muted">Try a name, a subject code, a club or a #tag.</p>
    </div>
  ) : (
    <div className={cn("space-y-4 px-2 py-3 transition-ui", !fresh && "opacity-60")}>
      {groups.map((g) => (
        <section key={g.key} aria-labelledby={`search-group-${g.key}`}>
          <h2 id={`search-group-${g.key}`} className="px-3 pb-1 text-xs font-semibold text-fg-muted">
            {g.label}
          </h2>
          <ul>
            {g.items.map((item, n) => {
              const i = g.start + n;
              return (
                <li key={`${item.type}-${item.id}`}>
                  <ResultRow
                    item={item}
                    icon={g.icon}
                    active={active === i}
                    dataIndex={i}
                    onPick={() => navigateTo(item.href)}
                  />
                </li>
              );
            })}
          </ul>
        </section>
      ))}
      <button type="button" onClick={seeAll} className={cn(ROW, "text-sm font-semibold text-brand-text")}>
        <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-surface-muted">
          <Search className="size-4" aria-hidden="true" />
        </span>
        <span className="min-w-0 flex-1 truncate">See all results for &ldquo;{trimmed}&rdquo;</span>
      </button>
    </div>
  );

  return createPortal(
    <div
      data-state={state}
      className="cl-overlay fixed inset-0 z-(--z-modal) flex justify-center bg-surface sm:items-start sm:bg-overlay sm:px-6 sm:pt-[12vh]"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Search CampusLoop"
        data-state={state}
        onClick={(e) => e.stopPropagation()}
        className="cl-panel flex h-dvh w-full flex-col overflow-hidden bg-surface pt-[env(safe-area-inset-top)] max-sm:animate-none sm:h-auto sm:max-w-2xl sm:rounded-xl sm:bg-surface-raised sm:pt-0 sm:shadow-lg"
      >
        <div className="flex shrink-0 items-center gap-1 px-2 py-2 sm:gap-2 sm:border-b sm:border-border sm:px-4 sm:py-3">
          <button
            type="button"
            onClick={onClose}
            aria-label="Close search"
            className="flex size-11 shrink-0 cursor-pointer items-center justify-center rounded-full text-fg transition-ui hover:bg-surface-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:hidden"
          >
            <ArrowLeft className="size-5" aria-hidden="true" />
          </button>
          <div className="relative flex h-11 min-w-0 flex-1 items-center rounded-full bg-surface-muted sm:bg-transparent">
            <Search className="pointer-events-none absolute left-3.5 size-4 text-fg-subtle sm:left-0 sm:size-5" aria-hidden="true" />
            <input
              ref={inputRef}
              type="search"
              inputMode="search"
              enterKeyHint="search"
              autoComplete="off"
              autoCorrect="off"
              spellCheck={false}
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setActive(-1);
              }}
              onKeyDown={onInputKey}
              placeholder="Search people, posts, colleges…"
              aria-label="Search CampusLoop"
              className="h-11 w-full min-w-0 bg-transparent pr-11 pl-10 text-base text-fg outline-none placeholder:text-fg-subtle sm:pl-8 [&::-webkit-search-cancel-button]:hidden"
            />
            <span className="absolute right-0 flex size-11 items-center justify-center">
              {query ? (
                <button
                  type="button"
                  onClick={() => {
                    setQuery("");
                    inputRef.current?.focus({ preventScroll: true });
                  }}
                  aria-label="Clear search"
                  className="flex size-11 cursor-pointer items-center justify-center rounded-full text-fg-subtle transition-ui hover:text-fg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  {loading ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : <X className="size-4" aria-hidden="true" />}
                </button>
              ) : null}
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="hidden min-h-9 shrink-0 cursor-pointer items-center rounded-sm bg-surface-muted px-2 font-mono text-xs text-fg-muted transition-ui hover:text-fg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:inline-flex"
            aria-label="Close search"
          >
            Esc
          </button>
        </div>

        <ScrollRail className="shrink-0 border-b border-border pb-2 sm:pt-2">
          {CATEGORIES.map((c) => (
            <button
              key={c.id}
              type="button"
              aria-pressed={category === c.id}
              onClick={() => {
                haptics.light();
                setCategory(c.id);
                inputRef.current?.focus({ preventScroll: true });
              }}
              className={cn(
                "inline-flex h-9 shrink-0 cursor-pointer items-center rounded-full px-3.5 text-sm font-medium transition-ui focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                category === c.id ? "bg-brand text-brand-fg" : "bg-surface-muted text-fg-muted hover:bg-surface-sunken hover:text-fg"
              )}
            >
              {c.label}
            </button>
          ))}
        </ScrollRail>

        <div
          ref={listRef}
          aria-live="polite"
          aria-busy={loading || undefined}
          className="min-h-0 flex-1 overflow-y-auto overscroll-contain sm:h-[min(28rem,60vh)] sm:flex-none"
          style={keyboardInset ? { paddingBottom: keyboardInset } : undefined}
        >
          {body}
        </div>

        <div className="hidden shrink-0 items-center justify-between border-t border-border px-4 py-2 text-xs text-fg-subtle sm:flex">
          <span className="flex items-center gap-3">
            <span>
              <kbd className="font-mono">↑</kbd> <kbd className="font-mono">↓</kbd> to move
            </span>
            <span className="flex items-center gap-1">
              <CornerDownLeft className="size-3" aria-hidden="true" /> to open
            </span>
          </span>
          <button
            type="button"
            onClick={seeAll}
            disabled={!trimmed}
            className="min-h-9 cursor-pointer px-2 font-semibold text-brand-text underline-offset-4 hover:underline disabled:cursor-default disabled:text-fg-subtle disabled:no-underline"
          >
            See all results
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
}

function ResultRow({
  item,
  icon: Icon,
  active,
  dataIndex,
  onPick,
}: {
  item: SearchResult;
  icon: LucideIcon;
  active: boolean;
  dataIndex: number;
  onPick: () => void;
}) {
  const round = item.type === "person";
  return (
    <button type="button" data-index={dataIndex} onClick={onPick} className={cn(ROW, active && "bg-surface-muted")}>
      {item.imageUrl && (item.type === "person" || item.type === "community" || item.type === "college") ? (
        <Avatar className={cn("size-10 shrink-0", !round && "rounded-md")}>
          <AvatarImage src={item.imageUrl} alt="" />
          <AvatarFallback className={cn("text-xs font-semibold", !round && "rounded-md")}>
            {item.title.slice(0, 1).toUpperCase()}
          </AvatarFallback>
        </Avatar>
      ) : (
        <span
          className={cn(
            "flex size-10 shrink-0 items-center justify-center bg-surface-muted text-fg-muted",
            round ? "rounded-full" : "rounded-md"
          )}
        >
          <Icon className="size-4" aria-hidden="true" />
        </span>
      )}
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm font-semibold text-fg">{item.title}</span>
        {item.subtitle && <span className="block truncate text-xs text-fg-muted">{item.subtitle}</span>}
      </span>
    </button>
  );
}

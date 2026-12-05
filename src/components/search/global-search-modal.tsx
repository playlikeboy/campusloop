"use client";

import { AiBadge } from "@/components/ui/ai-badge";
import { BookOpen, Calendar, Command, Loader2, Search, Users, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { trackSearch } from "@/lib/analytics/ga4";
import { haptics } from "@/lib/haptics";
import { cn, getAvatarUrl } from "@/lib/utils";
import { VerifiedBadge } from "@/components/ui/verified-badge";
import { isCollegeVerifiedUser } from "@/lib/user-verification";

interface GlobalSearchModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export function GlobalSearchModal({ isOpen, onClose }: GlobalSearchModalProps) {
  const router = useRouter();
  const inputRef = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState("");
  const [activeCategory, setActiveCategory] = useState<string>("ALL");
  const [loading, setLoading] = useState(false);
  const [results, setResults] = useState<any>(null);

  useEffect(() => {
    if (isOpen) {
      setQuery("");
      setResults(null);
      setTimeout(() => inputRef.current?.focus(), 50);
    }
  }, [isOpen]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && isOpen) {
        onClose();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, onClose]);

  useEffect(() => {
    const trimmed = query.trim();
    if (!trimmed) {
      setResults(null);
      setLoading(false);
      return;
    }

    setLoading(true);
    const timer = setTimeout(async () => {
      try {
        const typeParam = activeCategory === "ALL" ? "ALL" : activeCategory;
        const res = await fetch(`/api/search?q=${encodeURIComponent(trimmed)}&type=${typeParam}&limit=16`);
        if (res.ok) {
          const data = await res.json();
          setResults(data);
        }
      } catch (err) {
        console.error("Search query error:", err);
      } finally {
        setLoading(false);
      }
    }, 250);

    return () => clearTimeout(timer);
  }, [query, activeCategory]);

  if (!isOpen) return null;

  const navigateTo = (href: string) => {
    if (query.trim()) trackSearch(query.trim(), activeCategory.toLowerCase());
    onClose();
    router.push(href);
  };

  const users = results?.users || [];
  const communities = results?.communities || [];
  const events = results?.events || [];
  const academics = results?.academics || [];
  const articles = results?.articles || [];
  const colleges = results?.colleges || [];
  const posts = results?.posts || [];

  const hasAnyResults =
    users.length > 0 ||
    communities.length > 0 ||
    events.length > 0 ||
    academics.length > 0 ||
    articles.length > 0 ||
    colleges.length > 0 ||
    posts.length > 0;

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-overlay p-3 pt-[8vh] sm:p-6"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl overflow-hidden rounded-xl bg-surface-raised shadow-lg sticker-pop"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-label="Search CampusLoop"
      >
        {/* Search Input Bar */}
        <div className="relative flex items-center border-b border-border px-4 py-3.5">
          <Search className="size-5 shrink-0 text-muted-foreground mr-3" />
          <input
            ref={inputRef}
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search people, posts, colleges, notes…"
            aria-label="Search"
            className="w-full bg-transparent text-sm sm:text-base font-medium text-foreground placeholder:text-muted-foreground focus:outline-none"
          />
          {loading ? (
            <Loader2 className="size-4.5 animate-spin text-primary shrink-0" />
          ) : query ? (
            <button
              type="button"
              onClick={() => setQuery("")}
              className="text-muted-foreground hover:text-foreground p-1 cursor-pointer"
            >
              <X className="size-4" />
            </button>
          ) : (
            <kbd className="hidden sm:inline-flex items-center text-xs font-mono px-1.5 py-0.5 rounded bg-muted text-muted-foreground border border-border">
              ESC
            </kbd>
          )}
        </div>

        {/* Category Filter Pills */}
        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar border-b border-border px-4 py-2 bg-muted/20">
          {[
            { id: "ALL", label: "All" },
            { id: "PEOPLE", label: "Students" },
            { id: "COMMUNITIES", label: "Clubs" },
            { id: "EVENTS", label: "Events" },
            { id: "ACADEMICS", label: "Academics" },
            { id: "ARTICLES", label: "Articles" },
            { id: "COLLEGES", label: "Colleges" },
          ].map((cat) => (
            <button
              key={cat.id}
              type="button"
              onClick={() => {
                haptics.light();
                setActiveCategory(cat.id);
              }}
              className={cn(
                "rounded-full px-3 py-1 text-xs font-semibold transition-colors cursor-pointer shrink-0",
                activeCategory === cat.id
                  ? "bg-primary text-primary-foreground shadow-2xs font-bold"
                  : "bg-muted/40 text-muted-foreground hover:bg-muted hover:text-foreground"
              )}
            >
              {cat.label}
            </button>
          ))}
        </div>

        {/* Results Body */}
        <div className="max-h-[60vh] overflow-y-auto p-2 space-y-4">
          {!query.trim() ? (
            <div className="py-12 px-6 text-center">
              <Command className="mx-auto size-8 text-muted-foreground/60 mb-2" />
              <p className="text-sm font-semibold text-fg">Search CampusLoop</p>
              <p className="text-xs text-muted-foreground mt-1 max-w-sm mx-auto">
                Type a name, subject, club or event.
              </p>
              <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
                {["#Hackathon", "PYQs", "Cycles", "Coders Club", "Hostel 7"].map((hint) => (
                  <button
                    key={hint}
                    type="button"
                    onClick={() => setQuery(hint)}
                    className="inline-flex h-8 items-center rounded-full bg-surface-muted px-3 text-xs font-medium text-fg-muted hover:bg-surface-sunken hover:text-fg cursor-pointer transition-ui"
                  >
                    {hint}
                  </button>
                ))}
              </div>
            </div>
          ) : !hasAnyResults && !loading ? (
            <div className="py-12 px-6 text-center">
              <p className="text-sm font-semibold text-foreground">No matches for &ldquo;{query}&rdquo;</p>
              <p className="text-xs text-muted-foreground mt-1">
                Try searching for a student name, course title, club, or browse explore.
              </p>
              <button
                type="button"
                onClick={() => navigateTo(`/explore?q=${encodeURIComponent(query)}`)}
                className="mt-4 inline-flex items-center gap-1.5 rounded-xl bg-primary px-4 py-2 text-xs font-bold text-primary-foreground shadow-xs cursor-pointer hover:bg-primary/90"
              >
                Search Entire Campus Archive
              </button>
            </div>
          ) : (
            <>
              {/* Students / People */}
              {users.length > 0 && (
                <div className="space-y-1">
                  <p className="px-3 py-1 text-xs font-bold text-muted-foreground">
                    Students ({users.length})
                  </p>
                  {users.slice(0, 4).map((u: any) => (
                    <button
                      key={u.id}
                      type="button"
                      onClick={() => navigateTo(`/@${u.username}`)}
                      className="w-full flex items-center gap-3 rounded-xl p-2.5 hover:bg-muted/60 transition-colors text-left cursor-pointer"
                    >
                      <Avatar className="size-8 rounded-full border border-border shrink-0">
                        <AvatarImage src={getAvatarUrl(u.avatarUrl, u.username)} />
                        <AvatarFallback className="text-xs font-bold">
                          {u.displayName?.[0] || "U"}
                        </AvatarFallback>
                      </Avatar>
                      <div className="min-w-0 flex-1">
                        <p className="flex min-w-0 items-center gap-1 text-xs font-bold text-foreground">
                          <span className="truncate">{u.displayName}</span>
                          <AiBadge user={u} size="xs" />
                          {isCollegeVerifiedUser(u) && <VerifiedBadge size="xs" />}
                        </p>
                        <p className="text-xs text-muted-foreground truncate">@{u.username}</p>
                      </div>
                    </button>
                  ))}
                </div>
              )}

              {/* Communities / Clubs */}
              {communities.length > 0 && (
                <div className="space-y-1">
                  <p className="px-3 py-1 text-xs font-bold text-muted-foreground">
                    Clubs &amp; Communities ({communities.length})
                  </p>
                  {communities.slice(0, 4).map((c: any) => (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => navigateTo(`/communities/${c.id}`)}
                      className="w-full flex items-center gap-3 rounded-xl p-2.5 hover:bg-muted/60 transition-colors text-left cursor-pointer"
                    >
                      <div className="flex size-8 items-center justify-center rounded-xl bg-brand/10 text-brand-text shrink-0">
                        <Users className="size-4" />
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="text-xs font-bold text-foreground truncate">{c.name}</p>
                        <p className="text-xs text-muted-foreground truncate">
                          {c.description || "Campus Community"}
                        </p>
                      </div>
                    </button>
                  ))}
                </div>
              )}

              {/* Events */}
              {events.length > 0 && (
                <div className="space-y-1">
                  <p className="px-3 py-1 text-xs font-bold text-muted-foreground">
                    Events &amp; Fests ({events.length})
                  </p>
                  {events.slice(0, 3).map((e: any) => (
                    <button
                      key={e.id}
                      type="button"
                      onClick={() => navigateTo(`/events/${e.id}`)}
                      className="w-full flex items-center gap-3 rounded-xl p-2.5 hover:bg-muted/60 transition-colors text-left cursor-pointer"
                    >
                      <div className="flex size-8 items-center justify-center rounded-xl bg-success/10 text-success shrink-0">
                        <Calendar className="size-4" />
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="text-xs font-bold text-foreground truncate">{e.title}</p>
                        <p className="text-xs text-muted-foreground truncate">
                          {e.location || "Campus Venue"}
                        </p>
                      </div>
                    </button>
                  ))}
                </div>
              )}

              {/* Academics Resources */}
              {academics.length > 0 && (
                <div className="space-y-1">
                  <p className="px-3 py-1 text-xs font-bold text-muted-foreground">
                    Study material ({academics.length})
                  </p>
                  {academics.slice(0, 3).map((a: any) => (
                    <button
                      key={a.id}
                      type="button"
                      onClick={() => navigateTo(`/academics/study-material/${a.id || ""}`)}
                      className="w-full flex items-center gap-3 rounded-xl p-2.5 hover:bg-muted/60 transition-colors text-left cursor-pointer"
                    >
                      <div className="flex size-8 items-center justify-center rounded-xl bg-brand/10 text-brand-text shrink-0">
                        <BookOpen className="size-4" />
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="text-xs font-bold text-foreground truncate">{a.title}</p>
                        <p className="text-xs text-muted-foreground truncate">
                          {a.subject || a.courseCode || "Study material"}
                        </p>
                      </div>
                    </button>
                  ))}
                </div>
              )}
            </>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between border-t border-border bg-muted/20 px-4 py-2.5 text-xs text-muted-foreground">
          <span>Press Esc to close</span>
          <button
            type="button"
            onClick={() => navigateTo(`/explore?q=${encodeURIComponent(query)}`)}
            className="min-h-10 px-2 font-semibold text-brand-text hover:underline underline-offset-4 cursor-pointer"
          >
            See all results
          </button>
        </div>
      </div>
    </div>
  );
}

"use client";

import { Cake, Calendar, Globe, School, Search } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import useSWR from "swr";
import { BoardPage } from "@/features/shell/components/board-page";
import { Button } from "@/ui/button";
import { Chip } from "@/ui/chip";
import { EmptyState } from "@/ui/empty-state";
import { Input } from "@/ui/input";
import { SegmentedControl } from "@/ui/segmented-control";
import { Skeleton } from "@/ui/skeleton";
import { Sticker } from "@/ui/stickers";
import { fetcher } from "@/lib/browser/api";
import { BirthdayCard, type BirthdayStudent } from "./birthday-card";
import { BirthdayPrivacyCard } from "./birthday-privacy-card";

interface BirthdayResponse {
  today: BirthdayStudent[];
  upcoming: BirthdayStudent[];
  byMonth?: BirthdayStudent[];
  currentUserDob?: string | null;
  currentUserIsPrivate?: boolean;
}

type Scope = "CAMPUS" | "GLOBAL";

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

function matches(s: BirthdayStudent, q: string) {
  if (!q) return true;
  return s.displayName.toLowerCase().includes(q) || s.username.toLowerCase().includes(q);
}

function List({ people, isToday = false }: { people: BirthdayStudent[]; isToday?: boolean }) {
  return (
    <ul className="space-y-2">
      {people.map((s) => (
        <BirthdayCard key={s.id} student={s} isToday={isToday} />
      ))}
    </ul>
  );
}

/** Today's birthdays, the next few weeks, and a month filter. */
export function BirthdaysClient() {
  const [scope, setScope] = useState<Scope>("CAMPUS");
  const [month, setMonth] = useState("");
  const [query, setQuery] = useState("");
  const [isSaving, setIsSaving] = useState(false);

  const params = new URLSearchParams({ scope });
  if (month) params.set("month", month);
  const { data, error, isLoading, mutate } = useSWR<BirthdayResponse>(`/api/birthdays?${params}`, fetcher, {
    revalidateOnFocus: true,
  });

  async function togglePrivacy() {
    if (!data) return;
    setIsSaving(true);
    const next = !data.currentUserIsPrivate;
    mutate((prev) => (prev ? { ...prev, currentUserIsPrivate: next } : prev), false);
    try {
      const res = await fetch("/api/profile/me", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ isDobPrivate: next }),
      });
      if (!res.ok) throw new Error();
      toast.success(next ? "Your birthday is hidden" : "Your birthday is visible");
      mutate();
    } catch {
      mutate((prev) => (prev ? { ...prev, currentUserIsPrivate: !next } : prev), false);
      toast.error("Couldn't save that. Try again.");
    } finally {
      setIsSaving(false);
    }
  }

  const q = query.trim().toLowerCase();
  const today = (data?.today ?? []).filter((s) => matches(s, q));
  const upcoming = (data?.upcoming ?? []).filter((s) => matches(s, q));
  const byMonth = (data?.byMonth ?? []).filter((s) => matches(s, q));
  const monthName = month ? MONTHS[Number(month) - 1] : "";

  return (
    <BoardPage loose title="Birthdays" className="space-y-5">
      <SegmentedControl<Scope>
        aria-label="Whose birthdays"
        fullWidth
        className="sm:w-80"
        value={scope}
        onChange={setScope}
        options={[
          { value: "CAMPUS", label: "My college", icon: <School aria-hidden="true" className="size-4" /> },
          { value: "GLOBAL", label: "All colleges", icon: <Globe aria-hidden="true" className="size-4" /> },
        ]}
      />

      {data && (
        <BirthdayPrivacyCard
          dob={data.currentUserDob}
          isPrivate={data.currentUserIsPrivate}
          isSaving={isSaving}
          onToggle={togglePrivacy}
        />
      )}

      <div className="space-y-3">
        <div className="relative">
          <Search
            aria-hidden="true"
            className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-fg-subtle"
          />
          <Input
            type="search"
            aria-label="Search by name or username"
            placeholder="Search by name or @username"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            className="pl-9"
          />
        </div>
        <div className="no-scrollbar -mx-4 flex gap-2 overflow-x-auto px-4 sm:mx-0 sm:px-0" aria-label="Filter by month">
          <Chip size="sm" selected={!month} onSelectedChange={() => setMonth("")} className="shrink-0">
            Next 60 days
          </Chip>
          {MONTHS.map((label, i) => {
            const value = String(i + 1);
            return (
              <Chip
                key={value}
                size="sm"
                selected={month === value}
                onSelectedChange={() => setMonth(value)}
                className="shrink-0"
              >
                {label}
              </Chip>
            );
          })}
        </div>
      </div>

      {error ? (
        <EmptyState
          bordered
          icon={Cake}
          title="Couldn't load birthdays"
          description="Check your connection and try again."
          action={
            <Button variant="outline" onClick={() => mutate()}>
              Try again
            </Button>
          }
        />
      ) : isLoading ? (
        <div className="space-y-2" aria-busy="true">
          {["a", "b", "c", "d"].map((k) => (
            <Skeleton key={k} className="h-20 w-full rounded-lg" />
          ))}
        </div>
      ) : month ? (
        <section className="space-y-3">
          <h2 className="text-xl text-fg">Born in {monthName}</h2>
          {byMonth.length > 0 ? (
            <List people={byMonth} />
          ) : (
            <EmptyState bordered size="compact" icon={Calendar} title={q ? `No one matches "${query.trim()}"` : `No birthdays in ${monthName}`} />
          )}
        </section>
      ) : (
        <>
          <section className="space-y-3">
            {today.length > 0 ? (
              <Sticker pop className="inline-flex items-center gap-2 px-3.5 py-2">
                <Cake aria-hidden="true" className="size-5 shrink-0 text-brand-text" />
                <h2 className="sticker-caption text-lg">
                  {today.length === 1 ? "1 birthday today" : `${today.length} birthdays today`}
                </h2>
              </Sticker>
            ) : (
              <h2 className="text-xl text-fg">Today</h2>
            )}
            {today.length > 0 ? (
              <List people={today} isToday />
            ) : (
              <EmptyState
                bordered
                size="compact"
                icon={Cake}
                title={q ? `No one matching "${query.trim()}" today` : "No birthdays today"}
                description={scope === "CAMPUS" && !q ? "Try All colleges to see more people." : undefined}
              />
            )}
          </section>
          <section className="space-y-3">
            <h2 className="text-xl text-fg">Coming up</h2>
            {upcoming.length > 0 ? (
              <List people={upcoming} />
            ) : (
              <EmptyState bordered size="compact" icon={Calendar} title={q ? `No one matches "${query.trim()}"` : "No birthdays in the next 60 days"} />
            )}
          </section>
        </>
      )}
    </BoardPage>
  );
}

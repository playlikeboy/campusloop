"use client";

import { Award, Bookmark, BookOpen, ChevronRight } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { BOARD_INSET, BoardPage } from "@/components/shells/board-page";
import { Button } from "@/components/ui/button";
import { CaptionTabCount } from "@/components/ui/caption-tab";
import { EmptyState } from "@/components/ui/empty-state";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useMyLearning } from "@/hooks/use-courses";
import { cn } from "@/lib/utils";
import { CourseCard } from "./course-card";

type Tab = "learning" | "wishlist" | "certificates";

const browse = (
  <Button asChild>
    <Link href="/courses">Browse courses</Link>
  </Button>
);

function Grid({ children }: { children: React.ReactNode }) {
  return <ul className="grid gap-2 sm:grid-cols-2 sm:gap-4 lg:grid-cols-3">{children}</ul>;
}

export function MyLearningClient() {
  const { data, error, isLoading, mutate } = useMyLearning();
  const [tab, setTab] = useState<Tab>("learning");
  const learning = data?.learning ?? [];
  const inProgress = learning.filter((l) => !l.completedAt);
  const done = learning.filter((l) => l.completedAt);
  const wishlist = data?.wishlist ?? [];
  const certificates = data?.certificates ?? [];

  const tabs: { id: Tab; label: string; n: number }[] = [
    { id: "learning", label: "My courses", n: learning.length },
    { id: "wishlist", label: "Saved", n: wishlist.length },
    { id: "certificates", label: "Certificates", n: certificates.length },
  ];

  const progressGrid = (items: typeof learning) => (
    <Grid>
      {items.map((l) => (
        <li key={l.course.id}>
          <CourseCard
            rowOnPhone
            course={l.course}
            href={`/learn/${l.course.slug}`}
            progress={
              l.course.lecturesCount
                ? Math.min(100, Math.round((l.completedLectures / l.course.lecturesCount) * 100))
                : 0
            }
          />
        </li>
      ))}
    </Grid>
  );

  let body: React.ReactNode;
  if (error) {
    body = (
      <EmptyState
        bordered
        icon={BookOpen}
        title="Couldn't load your courses"
        description="Check your connection and try again."
        action={<Button onClick={() => mutate()}>Try again</Button>}
      />
    );
  } else if (isLoading) {
    body = (
      <Grid>
        {[0, 1, 2].map((i) => (
          <li key={i}>
            <Skeleton className="aspect-[4/3] rounded-lg" />
          </li>
        ))}
      </Grid>
    );
  }

  return (
    <BoardPage title="My learning" back={{ href: "/courses", label: "Back to all courses" }} className="max-w-5xl">
      <Tabs value={tab} onValueChange={(v) => setTab(v as Tab)} className="gap-3">
        <TabsList
          variant="line"
          aria-label="My learning sections"
          className={cn("no-scrollbar max-w-full overflow-x-auto", BOARD_INSET)}
        >
          {tabs.map((t) => (
            <TabsTrigger key={t.id} value={t.id}>
              {t.label}
              <CaptionTabCount>{t.n}</CaptionTabCount>
            </TabsTrigger>
          ))}
        </TabsList>

        {body ?? (
          <>
            <TabsContent value="learning">
              {learning.length === 0 ? (
                <EmptyState
                  bordered
                  icon={BookOpen}
                  title="No courses yet"
                  description="Every course is free. Pick one to start."
                  action={browse}
                />
              ) : (
                <div className="space-y-6">
                  {inProgress.length > 0 && (
                    <section aria-labelledby="in-progress">
                      <h2 id="in-progress" className={cn("mb-2 text-lg text-fg", BOARD_INSET)}>
                        In progress
                      </h2>
                      {progressGrid(inProgress)}
                    </section>
                  )}
                  {done.length > 0 && (
                    <section aria-labelledby="finished">
                      <h2 id="finished" className={cn("mb-2 text-lg text-fg", BOARD_INSET)}>
                        Finished
                      </h2>
                      {progressGrid(done)}
                    </section>
                  )}
                </div>
              )}
            </TabsContent>
            <TabsContent value="wishlist">
              {wishlist.length === 0 ? (
                <EmptyState
                  bordered
                  icon={Bookmark}
                  title="Nothing saved yet"
                  description="Tap Save on a course to keep it here."
                  action={browse}
                />
              ) : (
                <Grid>
                  {wishlist.map((c) => (
                    <li key={c.id}>
                      <CourseCard course={c} rowOnPhone />
                    </li>
                  ))}
                </Grid>
              )}
            </TabsContent>
            <TabsContent value="certificates">
              {certificates.length === 0 ? (
                <EmptyState
                  bordered
                  icon={Award}
                  title="No certificates yet"
                  description="Finish every lecture in a course to get one."
                  action={browse}
                />
              ) : (
                <ul className="divide-y divide-border overflow-hidden board-sheet">
                  {certificates.map((c) => (
                    <li key={c.id}>
                      <Link
                        href={`/certificates/${c.id}`}
                        className="flex min-h-16 items-center gap-4 px-4 transition-ui hover:bg-surface-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
                      >
                        <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-verified-subtle text-verified-text">
                          <Award className="size-5" aria-hidden />
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block truncate font-semibold text-fg">{c.courseTitle}</span>
                          <span className="text-xs text-fg-muted">
                            Issued{" "}
                            {new Date(c.issuedAt).toLocaleDateString("en-IN", {
                              day: "numeric",
                              month: "short",
                              year: "numeric",
                            })}
                          </span>
                        </span>
                        <ChevronRight className="size-4 text-fg-muted" aria-hidden />
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </TabsContent>
          </>
        )}
      </Tabs>
    </BoardPage>
  );
}

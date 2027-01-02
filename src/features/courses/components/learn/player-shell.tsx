"use client";

import { NotebookPen } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { CourseReviews } from "@/features/courses/components/course-reviews";
import { LearningWithYou } from "@/features/courses/components/learning-with-you";
import { Button } from "@/ui/button";
import { EmptyState } from "@/ui/empty-state";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/ui/tabs";
import { type CourseDetailResponse, courseAction } from "@/features/courses/hooks/use-courses";
import { usePresenceHeartbeat } from "@/features/session/hooks/use-online-presence";
import { trackCourseJoinClick, trackLectureComplete } from "@/lib/browser/ga4";
import { guestGate, joinHref, lectureHref, resumeLecture } from "@/lib/courses/door";
import { resumePoint } from "@/lib/video-player/logic";
import type { CertificateCheck } from "@/server/courses/certificate-rule";
import { type CourseMilestone, crossedMilestone } from "@/lib/courses/learn-social";
import { rememberLiveProgress } from "@/lib/courses/live-progress";
import { openStudyQuestion, shouldAskStudyDay, studyQuestion } from "@/features/courses/lib/study-prompt";
import { markMeaningfulAction } from "@/lib/browser/notification-prompt";
import { cn } from "@/lib/utils";
import { CurriculumSidebar } from "./curriculum-sidebar";
import { LectureOverview, ResourcesList } from "./lecture-info";
import { LectureMedia } from "./lecture-media";
import { LectureNavBar, LectureToolbar } from "./lecture-toolbar";
import { NotesPanel } from "./notes-panel";
import { PlayerHeader } from "./player-header";
import { QaPanel } from "./qa-panel";
import { ShareProgress } from "./share-progress";
import { ShortcutsHelp } from "./shortcuts-help";
import { StudyNext } from "./study-next";
import { usePlayerKeys } from "@/features/courses/hooks/learn/use-player-keys";
import { useWatchEvents } from "@/features/courses/hooks/learn/use-watch-events";
import type { VideoPlayerHandle } from "@/features/video-player/components/video-player";

type Tab = "content" | "overview" | "notes" | "qa" | "resources" | "reviews";

/**
 * The lecture page. Guests can watch the free lectures here too: nothing is
 * saved for them, and the next lecture that needs an account leads to sign-up.
 */
export function PlayerShell({
  data,
  lectureId,
  startAt,
  signedIn,
}: {
  data: CourseDetailResponse;
  lectureId: string;
  startAt: number;
  signedIn: boolean;
}) {
  const router = useRouter();
  const { course, sections, lectures, viewer } = data;
  const slug = course.slug;
  const index = lectures.findIndex((l) => l.id === lectureId);
  const lecture = lectures[index];
  const prev = lectures[index - 1];
  const next = lectures[index + 1];
  const gateHref = guestGate(slug, next, signedIn);
  const joinHere = signedIn ? null : joinHref(lectureHref(slug, lectureId));
  const trackWatch = useWatchEvents(slug, lectureId, signedIn);
  // This layout has no app shell, so watching has to report presence itself.
  usePresenceHeartbeat(signedIn);

  const [completed, setCompleted] = useState<Set<string>>(() => new Set(viewer.completedIds));
  const [sidebar, setSidebar] = useState(true);
  const [tab, setTab] = useState<Tab>("overview");
  const [certBusy, setCertBusy] = useState(false);
  const [showKeys, setShowKeys] = useState(false);
  /** The lecture just finished in this visit, for the share prompt. */
  const [justFinished, setJustFinished] = useState<{
    id: string;
    number: number;
    milestone: CourseMilestone | null;
    courseComplete: boolean;
  } | null>(null);
  /** The lecture number the open "When do you study next?" is about. It stays when the next lecture starts. */
  const [askStudyDay, setAskStudyDay] = useState<number | null>(() => (signedIn ? studyQuestion(slug) : null));
  const playerRef = useRef<VideoPlayerHandle | null>(null);
  const lastSaved = useRef(0);
  const isMobile = useRef(false);

  useEffect(() => {
    isMobile.current = window.matchMedia("(max-width: 1023px)").matches;
    if (isMobile.current) setTab("content");
    try {
      setSidebar(localStorage.getItem("cl_learn_sidebar") !== "0");
    } catch {}
  }, []);

  useEffect(() => {
    lastSaved.current = 0;
  }, [lectureId]);

  useEffect(() => {
    if (!signedIn) return;
    const resume = resumeLecture(lectures, completed, lectureId);
    rememberLiveProgress(slug, { lectureId: resume?.id ?? lectureId, doneCount: completed.size });
  }, [signedIn, slug, lectureId, lectures, completed]);

  const total = lectures.length;
  const lectureTitles = useMemo(() => Object.fromEntries(lectures.map((l) => [l.id, l.title])), [lectures]);

  const post = useCallback(
    (body: Record<string, unknown>) =>
      courseAction<{ completedIds: string[]; courseComplete: boolean; certificate?: CertificateCheck | null }>(
        `/api/courses/${slug}/progress`,
        body
      ),
    [slug]
  );

  const saveProgress = useCallback(
    (sec: number) => {
      trackWatch(sec);
      if (!signedIn || Math.abs(sec - lastSaved.current) < 10) return;
      lastSaved.current = sec;
      post({ lectureId, positionSec: sec }).catch(() => {});
    },
    [lectureId, post, signedIn, trackWatch]
  );

  const setDone = useCallback(
    async (id: string, done: boolean) => {
      if (completed.has(id) === done) return;
      setCompleted((s) => {
        const n = new Set(s);
        if (done) n.add(id);
        else n.delete(id);
        return n;
      });
      if (!signedIn) return; // Shown in this visit only.
      try {
        const r = await post({ lectureId: id, completed: done });
        setCompleted(new Set(r.completedIds));
        if (done) {
          trackLectureComplete(slug, id);
          const number = lectures.findIndex((l) => l.id === id) + 1;
          const milestone = r.courseComplete ? null : crossedMilestone(r.completedIds.length, lectures.length);
          setJustFinished({ id, number, milestone, courseComplete: r.courseComplete });
          if (!r.courseComplete && shouldAskStudyDay()) {
            openStudyQuestion(slug, number);
            setAskStudyDay(number);
          } else {
            // Lets the learn layout ask about streak reminders. Never together with the study day question.
            markMeaningfulAction();
          }
        }
        if (r.courseComplete && done) {
          if (!r.certificate || r.certificate.ready) toast.success("You finished the course. Your certificate is ready.");
          else toast(r.certificate.message);
        }
      } catch (e) {
        setCompleted((s) => new Set(done ? [...s].filter((lectureId) => lectureId !== id) : [...s, id]));
        toast.error(
          e instanceof Error ? e.message : "Couldn't save your progress. Check your connection and try again."
        );
      }
    },
    [completed, post, slug, lectures, signedIn]
  );

  const go = useCallback(
    (id?: string, t?: number) => id && router.replace(`/learn/${slug}/${id}${t ? `?t=${t}` : ""}`),
    [router, slug]
  );
  const goNext = useCallback(() => {
    if (!gateHref) return go(next?.id);
    trackCourseJoinClick(slug, "player_next");
    router.push(gateHref);
  }, [gateHref, go, next, router, slug]);

  async function certificate() {
    setCertBusy(true);
    try {
      const r = await courseAction<{ id: string }>(`/api/courses/${slug}/certificate`);
      router.push(`/certificates/${r.id}`);
    } catch (e) {
      toast.error(
        e instanceof Error ? e.message : "Couldn't create your certificate. Try again in a minute."
      );
      setCertBusy(false);
    }
  }

  const keyActions = useMemo(
    () => ({
      next: goNext,
      prev: () => go(prev?.id),
      toggleDone: () => lecture && setDone(lecture.id, !completed.has(lecture.id)),
      toggleSidebar: () => setSidebar((s) => !s),
      toggleHelp: () => setShowKeys((s) => !s),
    }),
    [go, goNext, prev, lecture, completed, setDone]
  );
  usePlayerKeys(keyActions);

  useEffect(() => {
    try {
      localStorage.setItem("cl_learn_sidebar", sidebar ? "1" : "0");
    } catch {}
  }, [sidebar]);

  if (!lecture) return null;

  const finishedHere = justFinished && (justFinished.id === lecture.id || justFinished.courseComplete) ? justFinished : null;
  // One row at a time. A milestone goes before the study day question, which shows once it is closed.
  const askNow = askStudyDay !== null && !finishedHere?.milestone;
  const nextLabel = gateHref ? `Join free for lecture ${index + 2}` : undefined;
  const stickyMedia = lecture.kind !== "ARTICLE" && lecture.kind !== "LINK";

  const tabs: { id: Tab; label: string; mobileOnly?: boolean }[] = [
    { id: "content", label: "Lectures", mobileOnly: true },
    { id: "overview", label: "Overview" },
    { id: "notes", label: "Notes" },
    { id: "qa", label: "Q&A" },
    { id: "resources", label: "Files" },
    { id: "reviews", label: "Reviews" },
  ];

  return (
    <div className="flex h-dvh min-h-0 flex-col overflow-hidden bg-bg text-fg">
      <PlayerHeader
        slug={slug}
        title={course.title}
        done={completed.size}
        total={total}
        sidebar={sidebar}
        certBusy={certBusy}
        joinHref={joinHere}
        onJoin={() => trackCourseJoinClick(slug, "player_header")}
        onCertificate={certificate}
        onToggleKeys={() => setShowKeys((s) => !s)}
        onToggleSidebar={() => setSidebar((s) => !s)}
      />
      {showKeys && <ShortcutsHelp />}

      <div className="flex min-h-0 flex-1 overflow-hidden">
        <main className="min-h-0 min-w-0 flex-1 overflow-y-auto overscroll-y-contain" style={{ WebkitOverflowScrolling: "touch", touchAction: "pan-y" }}>
          {/* Phones: the video stays pinned at the top while the lecture list scrolls under it. */}
          <div className={stickyMedia ? "z-20 max-lg:sticky max-lg:top-0" : undefined}>
            <LectureMedia
              key={lecture.id}
              lecture={lecture}
              startAt={startAt}
              savedAt={resumePoint(viewer.positions[lecture.id], lecture.durationSec)}
              playerRef={playerRef}
              nextTitle={next?.title}
              gateHref={gateHref}
              onGate={() => trackCourseJoinClick(slug, "player_gate")}
              onProgress={saveProgress}
              onComplete={() => setDone(lecture.id, true)}
              onNext={goNext}
            />
          </div>
          <LectureToolbar
            title={lecture.title}
            position={index + 1}
            total={total}
            hasPrev={Boolean(prev)}
            hasNext={Boolean(next)}
            done={completed.has(lecture.id)}
            nextLabel={nextLabel}
            onPrev={() => go(prev?.id)}
            onNext={goNext}
            onDone={(d) => setDone(lecture.id, d)}
          />
          {askNow && (
            <StudyNext
              slug={slug}
              lectureNumber={askStudyDay}
              onClose={() => {
                setAskStudyDay(null);
                setJustFinished(null);
              }}
            />
          )}
          {!askNow && finishedHere && (
            <ShareProgress
              slug={slug}
              courseTitle={course.title}
              lectureNumber={finishedHere.number}
              milestone={finishedHere.milestone}
              courseComplete={finishedHere.courseComplete}
              onClose={() => setJustFinished(null)}
            />
          )}

          <Tabs
            value={tab}
            onValueChange={(v) => setTab(v as Tab)}
            className="mx-auto max-w-4xl gap-0 px-4 pb-16"
          >
            <div
              className={cn(
                "no-scrollbar sticky top-0 z-10 -mx-4 overflow-x-auto bg-bg px-4",
                stickyMedia && "max-lg:top-[calc(100vw*9/16)]"
              )}
            >
              <TabsList variant="line" aria-label="Lecture details" className="min-w-full">
                {tabs.map((t) => (
                  <TabsTrigger
                    key={t.id}
                    value={t.id}
                    className={t.mobileOnly ? "min-h-11 lg:hidden" : "min-h-11"}
                  >
                    {t.label}
                  </TabsTrigger>
                ))}
              </TabsList>
            </div>
            {/* Q&A has its own study group link. */}
            {tab !== "qa" && <LearningWithYou slug={slug} compact className="mt-3 lg:mt-5" />}
            <div className="pt-3 lg:pt-5">
              <TabsContent value="content" className="-mx-4 lg:hidden">
                <CurriculumSidebar
                  slug={slug}
                  sections={sections}
                  currentId={lecture.id}
                  completed={completed}
                  onToggleComplete={setDone}
                  scrollable={false}
                />
              </TabsContent>
              <TabsContent value="overview">
                <LectureOverview data={data} lecture={lecture} index={index} />
              </TabsContent>
              <TabsContent value="notes">
                {joinHere ? (
                  <EmptyState
                    size="compact"
                    icon={NotebookPen}
                    title="Notes need an account"
                    description="Join for free and each note is saved with its moment in the video."
                    action={
                      <Button asChild>
                        <Link href={joinHere} onClick={() => trackCourseJoinClick(slug, "player_tab")}>
                          Join for free
                        </Link>
                      </Button>
                    }
                  />
                ) : (
                  <NotesPanel
                    slug={slug}
                    lectureId={lecture.id}
                    lectureTitles={lectureTitles}
                    currentTime={() => playerRef.current?.currentTime() ?? 0}
                    onSeek={(id, sec) => (id === lecture.id ? playerRef.current?.seek(sec) : go(id, sec))}
                  />
                )}
              </TabsContent>
              <TabsContent value="qa">
                <QaPanel slug={slug} lectureId={lecture.id} />
              </TabsContent>
              <TabsContent value="resources">
                <ResourcesList lecture={lecture} course={course} />
              </TabsContent>
              <TabsContent value="reviews">
                <CourseReviews slug={slug} compact enrolled={viewer.enrolled} myReview={viewer.myReview} />
              </TabsContent>
            </div>
          </Tabs>
        </main>

        {sidebar && (
          <aside
            className="hidden w-[360px] shrink-0 border-l border-border lg:block"
            aria-label="Course content"
          >
            <CurriculumSidebar
              slug={slug}
              sections={sections}
              currentId={lecture.id}
              completed={completed}
              onToggleComplete={setDone}
              onClose={() => setSidebar(false)}
            />
          </aside>
        )}
      </div>
      <LectureNavBar
        hasPrev={Boolean(prev)}
        hasNext={Boolean(next)}
        nextLabel={nextLabel}
        onPrev={() => go(prev?.id)}
        onNext={goNext}
      />
    </div>
  );
}

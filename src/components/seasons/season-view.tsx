import { CalendarClock, Check, ChevronRight } from "lucide-react";
import Link from "next/link";
import { PlayHeader, PlaySection } from "@/components/play/play-ui";
import { buttonVariants } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import type { SeasonChallenge, SeasonDefinition } from "@/constants/seasons";
import { LocalDate } from "@/components/common/local-date";
import { istDate } from "@/lib/ist-date";
import { type ChallengeProgress, daysLeftLabel, istDayStart, seasonProgress, seasonStatus } from "@/lib/seasons";
import { cn } from "@/lib/utils";
import { SeasonCompleteEmblem } from "./emblems";

const day = (date: string) => istDate(istDayStart(date)) ?? date;
/** Season dates are India calendar days: shown in the viewer's locale, same day everywhere. */
const LocalDay = ({ date }: { date: string }) => <LocalDate value={istDayStart(date)} event fallback={date} />;

function Bar({ ratio, label, tone = "brand" }: { ratio: number; label: string; tone?: "brand" | "done" | "field" }) {
  const percent = Math.round(Math.min(1, Math.max(0, ratio)) * 100);
  return (
    <div
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={percent}
      className={cn("h-2 overflow-hidden rounded-full", tone === "field" ? "bg-season-field-fg/20" : "bg-surface-sunken")}
    >
      <div
        className={cn(
          "h-full rounded-full",
          tone === "field" ? "bg-season-glow" : tone === "done" ? "bg-success" : "bg-brand"
        )}
        style={{ width: `${percent}%` }}
      />
    </div>
  );
}

function ChallengeRow({ challenge, progress }: { challenge: SeasonChallenge; progress?: ChallengeProgress }) {
  const done = progress?.done ?? false;
  return (
    <li>
      <Link
        href={challenge.href}
        className="group flex min-h-18 items-center gap-3 px-4 py-3 outline-none transition-ui hover:bg-surface-muted focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
      >
        <span
          className={cn(
            "flex size-11 shrink-0 items-center justify-center rounded-md text-sm font-bold tabular-nums",
            done ? "bg-success-subtle text-success" : "bg-brand-subtle text-brand-text"
          )}
        >
          {done ? <Check aria-hidden="true" className="size-5" /> : <span aria-hidden="true">{challenge.target}</span>}
        </span>
        <span className="min-w-0 flex-1 space-y-1.5">
          <span className="flex items-baseline justify-between gap-3">
            <span className="text-lg leading-snug font-bold text-fg">{challenge.title}</span>
            {progress && (
              <span className="shrink-0 text-sm font-semibold tabular-nums text-fg-muted">
                {done ? "Done" : `${progress.count} / ${progress.target}`}
              </span>
            )}
          </span>
          <span className="block text-sm text-fg-muted">{challenge.description}</span>
          {progress && (
            <Bar
              ratio={progress.ratio}
              tone={done ? "done" : "brand"}
              label={`${challenge.title}: ${progress.count} of ${progress.target}`}
            />
          )}
        </span>
        <ChevronRight aria-hidden="true" className="size-5 shrink-0 text-fg-subtle group-hover:text-fg" />
      </Link>
    </li>
  );
}

function NextSeason({ season }: { season: SeasonDefinition }) {
  const Emblem = season.emblem;
  return (
    <PlaySection title="Next season" id="season-next">
      <div className="flex items-center gap-3 rounded-lg border border-border bg-surface p-4">
        <span className="flex size-11 shrink-0 items-center justify-center rounded-md bg-surface-muted text-fg-muted">
          <Emblem className="size-6" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-lg leading-snug font-bold text-fg">{season.name}</p>
          <p className="text-sm text-fg-muted">{season.copy.teaser}</p>
        </div>
        <p className="shrink-0 text-right text-sm font-semibold text-fg-muted">
          Starts
          <br />
          <span className="text-fg"><LocalDay date={season.startsAt} /></span>
        </p>
      </div>
    </PlaySection>
  );
}

export interface SeasonViewProps {
  season: SeasonDefinition | null;
  next: SeasonDefinition | null;
  /** Per-challenge progress for a signed-in student; null for visitors. */
  progress: ChallengeProgress[] | null;
  now: number;
  signInHref: string;
}

/** /play/season: hero, challenges with live progress, and the next season. Server component. */
export function SeasonView({ season, next, progress, now, signInHref }: SeasonViewProps) {
  if (!season) {
    return (
      <div className="mx-auto w-full max-w-2xl space-y-8 pb-10">
        <PlayHeader title="Seasons" description="Every few weeks CampusLoop gets a new look and a new set of challenges." />
        <EmptyState
          icon={CalendarClock}
          title="No season is running right now"
          description={next ? `${next.name} starts on ${day(next.startsAt)}.` : "The next one will show up here."}
          bordered
        />
        {next && <NextSeason season={next} />}
      </div>
    );
  }

  const Emblem = season.emblem;
  const total = season.challenges.length;
  const doneCount = progress?.filter((p) => p.done).length ?? 0;
  const allDone = Boolean(progress) && doneCount === total;
  const nothingYet = Boolean(progress) && progress?.every((p) => p.count === 0);
  const byId = new Map(progress?.map((p) => [p.id, p]));
  const status = seasonStatus(season, now);
  const timing =
    status === "upcoming" ? (
      <>
        Starts <LocalDay date={season.startsAt} />
      </>
    ) : (
      daysLeftLabel(season, now)
    );

  return (
    <div className="mx-auto w-full max-w-2xl space-y-8 pb-10">
      <PlayHeader title={season.name} description={season.tagline} />

      <section aria-label="This season" className="space-y-4 rounded-xl bg-season-field p-5 text-season-field-fg sm:p-6">
        <div className="flex items-center gap-4">
          <span className="flex size-16 shrink-0 items-center justify-center rounded-lg bg-season-field-fg/10">
            <Emblem className="size-10" />
          </span>
          <div className="min-w-0 flex-1 space-y-1">
            <p className="text-sm font-semibold text-season-field-muted">
              <LocalDay date={season.startsAt} /> to <LocalDay date={season.endsAt} />
            </p>
            <p className="sticker-caption text-3xl text-season-glow">{timing}</p>
          </div>
        </div>

        {progress ? (
          <div className="space-y-2">
            <div className="flex items-baseline justify-between gap-3 text-sm font-semibold">
              <span>Challenges done</span>
              <span className="tabular-nums">
                {doneCount} of {total}
              </span>
            </div>
            <Bar ratio={total ? doneCount / total : 0} tone="field" label={`${doneCount} of ${total} challenges done`} />
          </div>
        ) : (
          <div className="space-y-3">
            <div className="space-y-2">
              <div className="flex items-baseline justify-between gap-3 text-sm font-semibold">
                <span>Season so far</span>
                <span className="tabular-nums">{total} challenges</span>
              </div>
              <Bar ratio={seasonProgress(season, now)} tone="field" label="How far through the season we are" />
            </div>
            <Link
              href={signInHref}
              className={cn(buttonVariants({ variant: "secondary" }), "bg-season-field-fg text-season-field hover:bg-season-field-muted")}
            >
              Sign in to track your progress
            </Link>
          </div>
        )}
      </section>

      {allDone && (
        <section
          aria-label="Season complete"
          className="sticker-pop flex items-center gap-4 rounded-sticker border border-sticker-border bg-sticker p-4 text-sticker-fg"
        >
          <SeasonCompleteEmblem className="size-14 shrink-0" />
          <div className="min-w-0">
            <h2 className="sticker-caption text-2xl">{season.copy.completeTitle}</h2>
            <p className="mt-1 text-base text-fg-muted">{season.copy.completeText}</p>
          </div>
        </section>
      )}

      <PlaySection title="Challenges" id="season-challenges">
        <p className="text-sm text-fg-muted">{nothingYet ? season.copy.emptyState : season.copy.challengesIntro}</p>
        <ul className="divide-y divide-border overflow-hidden rounded-lg border border-border bg-surface">
          {season.challenges.map((c) => (
            <ChallengeRow key={c.id} challenge={c} progress={byId.get(c.id)} />
          ))}
        </ul>
      </PlaySection>

      {next && <NextSeason season={next} />}
    </div>
  );
}

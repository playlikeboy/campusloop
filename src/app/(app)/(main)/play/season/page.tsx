import type { Metadata } from "next";
import { SeasonView } from "@/features/seasons/components/season-view";
import { PLAY_ROUTES } from "@/config/play";
import { SEASON_ROUTE } from "@/config/seasons";
import { challengeProgress, getNextSeason, getSeasonById } from "@/lib/seasons";
import { getSeasonCounts } from "@/server/seasons/progress";
import { getServerSeason } from "@/server/seasons/server";
import { breadcrumbJsonLd, buildMetadata } from "@/lib/seo";
import { fitDescription } from "@/lib/seo/describe";
import { JsonLd } from "@/lib/seo/json-ld-script";
import { getCachedAuthUser, getCachedBareProfile } from "@/server/platform/server-cache";

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const { season } = await getServerSeason();
  return buildMetadata({
    title: season ? `${season.name}: season challenges` : "Seasons and challenges",
    description: fitDescription(
      season
        ? `${season.tagline} ${season.challenges.length} challenges for students on CampusLoop.`
        : "Every few weeks CampusLoop gets a new look and a new set of challenges for students.",
      ["See what is on and how far you are"]
    ),
    path: SEASON_ROUTE,
  });
}

export default async function SeasonPage({ searchParams }: Props) {
  const [params, live, user] = await Promise.all([searchParams, getServerSeason(), getCachedAuthUser()]);
  const profile = user ? await getCachedBareProfile(user.id) : null;
  const now = live.now;

  // Preview: ?season=<id> (or "off") works in development and for admins only.
  const isDev = process.env.NODE_ENV === "development";
  const wanted = typeof params.season === "string" ? params.season : null;
  let season = live.season;
  if (wanted && (isDev || profile?.role === "ADMIN")) {
    season = wanted === "off" ? null : (getSeasonById(wanted) ?? live.season);
  }

  let progress = null;
  if (season && profile?.onboardingCompleted) {
    progress = challengeProgress(season, await getSeasonCounts(profile.id, season));
  }
  // Development only: look at the finished state without touching data.
  if (isDev && season && params.progress === "complete") {
    progress = season.challenges.map((c) => ({ id: c.id, count: c.target, target: c.target, done: true, ratio: 1 }));
  }

  return (
    <>
      <JsonLd
        data={breadcrumbJsonLd([
          { name: "Play", path: PLAY_ROUTES.hub },
          { name: season ? season.name : "Seasons", path: SEASON_ROUTE },
        ])}
      />
      <SeasonView
        season={season}
        next={getNextSeason(now, season?.id)}
        progress={progress}
        now={now}
        signInHref={`/sign-in?returnTo=${SEASON_ROUTE}`}
      />
    </>
  );
}

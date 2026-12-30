import type { Metadata } from "next";
import { SEASONS } from "@/config/seasons";
import { istDate } from "@/lib/dates/ist-date";
import { getActiveSeason, istDayStart, seasonLengthDays, seasonStatus } from "@/lib/seasons";
import { getServerSeason, getSeasonSetting } from "@/server/seasons/server";
import { privateMetadata } from "@/lib/seo";
import { AdminPageHeader } from "@/features/admin/components/admin-page-header";
import { resolveAdminSession } from "@/server/admin/guard";
import { type SeasonRow, SeasonsClient } from "@/features/admin/components/seasons/seasons-client";

export const metadata: Metadata = privateMetadata("Seasons");

export const dynamic = "force-dynamic";

const day = (date: string) => istDate(istDayStart(date), { year: true }) ?? date;

export default async function AdminSeasonsPage() {
  await resolveAdminSession();
  // Read fresh on this page so the admin sees what was last saved.
  const setting = await getSeasonSetting({ fresh: true });
  const { now } = await getServerSeason();
  const byDate = getActiveSeason(now, "auto");

  const rows: SeasonRow[] = SEASONS.map((s) => ({
    id: s.id,
    name: s.name,
    tagline: s.tagline,
    dates: `${day(s.startsAt)} to ${day(s.endsAt)}`,
    days: seasonLengthDays(s),
    status: seasonStatus(s, now),
    decoration: s.decoration,
    challenges: s.challenges.length,
    swatches: [
      { label: "Light action", value: s.theme.light["--brand"] },
      { label: "Dark action", value: s.theme.dark["--brand"] },
      { label: "Accent", value: s.theme.light["--season-accent"] },
      { label: "Glow", value: s.theme.light["--season-glow"] },
      { label: "Field", value: s.theme.light["--season-field"] },
    ].filter((x): x is { label: string; value: string } => Boolean(x.value)),
  }));

  return (
    <div className="space-y-6">
      <AdminPageHeader
        title="Seasons"
        description="Each season changes the app's colours, adds a light decoration and a set of challenges. Seasons are defined in src/config/seasons.ts."
      />
      <SeasonsClient initial={setting} rows={rows} byDateId={byDate?.id ?? null} />
    </div>
  );
}

import { NextResponse } from "next/server";
import { getSeasonSetting } from "@/server/seasons/server";

export const dynamic = "force-dynamic";

/**
 * The admin "active season" setting ("auto", "off" or a season id) for the browser.
 * The root layout cannot read the database (it wraps static pages), so SeasonProvider
 * fetches this and stores it for the boot script. Public and safe: it holds no user data.
 */
export async function GET() {
  const setting = await getSeasonSetting();
  return NextResponse.json({ setting }, { headers: { "Cache-Control": "public, max-age=300, s-maxage=60" } });
}

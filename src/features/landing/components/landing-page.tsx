import type { PublicStats } from "@/server/platform/public-stats";
import { LandingDay } from "./landing-day";
import { LandingHero } from "./landing-hero";
import { LandingClose, LandingFaq, LandingSafety } from "./landing-trust";
import { LandingWorld } from "./landing-world";

/**
 * Home page for visitors. A pile of stickers to play with, then one college day
 * from the first class to past midnight, each hour a thing people do here. After
 * that: where the colleges are, how it stays safe, questions, and the door.
 */
export function LandingPage({ stats }: { stats: PublicStats }) {
  return (
    <div className="bg-bg text-fg">
      <LandingHero stats={stats} />
      <LandingDay />
      <LandingWorld stats={stats} />
      <LandingSafety />
      <LandingFaq />
      <LandingClose stats={stats} />
    </div>
  );
}

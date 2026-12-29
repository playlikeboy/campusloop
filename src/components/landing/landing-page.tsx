import type { Course } from "@/db/schema";
import type { PublicStats } from "@/lib/public-stats";
import { LandingCourses } from "./landing-courses";
import { LandingFeatures } from "./landing-features";
import { LandingHero, LandingTape } from "./landing-hero";
import { LandingClose, LandingFaq, LandingSafety } from "./landing-trust";
import { LandingWorld } from "./landing-world";
import { LaunchVideo } from "./launch-video";

/** Home page for visitors: story hero, the tape, courses to start now, the launch video of what lives here, what you can do, where the colleges are, safety, questions, and a last call to join. */
export function LandingPage({ courses, stats }: { courses: Course[]; stats: PublicStats }) {
  return (
    <div className="bg-bg text-fg">
      <LandingHero stats={stats} />
      <LandingTape />
      <LandingCourses courses={courses} />
      <LaunchVideo />
      <LandingFeatures courses={courses} stats={stats} />
      <LandingWorld stats={stats} />
      <LandingSafety />
      <LandingFaq />
      <LandingClose stats={stats} />
    </div>
  );
}

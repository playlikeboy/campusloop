"use client";

import { useEffect } from "react";
import { trackCourseView } from "@/lib/analytics/ga4";

/** Counts one view per course per browser session; the server dedupes per day. */
export function CourseViewBeacon({ slug, signedIn }: { slug: string; signedIn: boolean }) {
  useEffect(() => {
    const key = `cl_course_viewed:${slug}`;
    try {
      if (sessionStorage.getItem(key)) return;
      sessionStorage.setItem(key, "1");
    } catch {}
    trackCourseView(slug, signedIn);
    fetch(`/api/courses/${slug}/view`, { method: "POST", keepalive: true }).catch(() => {});
  }, [slug, signedIn]);
  return null;
}

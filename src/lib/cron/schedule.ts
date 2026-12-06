/**
 * The Cloudflare cron trigger fires every 5 minutes (custom-worker.ts). This
 * decides which /api/cron/* routes are due at a given UTC time, matching the
 * old GitHub Actions schedules.
 */
export function dueCronPaths(at: Date): string[] {
  const minute = at.getUTCMinutes();
  const hour = at.getUTCHours();
  const paths = ["/api/cron/email-campaigns"];
  if (minute % 10 === 0) paths.push("/api/cron/ai-buddy");
  if (minute % 15 === 0) paths.push("/api/cron/telegram?task=tick");
  if (minute % 30 === 0) paths.push("/api/cron/engagement", "/api/cron/nudges");
  // Plus / Pro expiry reminders and monthly streak freezes, hourly.
  if (minute === 20) paths.push("/api/cron/plans");
  if (hour === 3 && minute === 30) paths.push("/api/cron/telegram?task=digest");
  return paths;
}


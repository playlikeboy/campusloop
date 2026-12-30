import "server-only";

import { sweepFirstPosts } from "./first-posts";
import { sweepPersonaPosts } from "./persona-posts";
import { hasModelAccess } from "./providers";
import { getBuddySettings } from "./store";
import { sweepThreadReplies } from "./threads";
import { sweepWelcomes } from "./welcome";

/**
 * Everything the AI personas do on a timer, called every 10 minutes by
 * .github/workflows/ai-buddy-cron.yml. Each sweep is independent: one failing
 * doesn't stop the others. With no model key or "pause all" on, it does nothing.
 */
export async function runAiBuddyCron({ now = new Date(), dryRun = false } = {}) {
  const settings = await getBuddySettings({ fresh: true });
  if (settings.paused) return { ok: true, paused: true };
  if (!hasModelAccess()) return { ok: true, noKey: true };

  const run = async <T,>(name: string, fn: () => Promise<T>) => {
    try {
      return await fn();
    } catch (error) {
      console.error(`[ai-buddy] ${name} failed:`, error);
      return { error: String((error as Error)?.message ?? error) };
    }
  };

  const welcomes = await run("welcomes", () => sweepWelcomes({ now, dryRun }));
  const firstPosts = await run("first posts", () => sweepFirstPosts({ now, dryRun }));
  const personaPosts = await run("persona posts", () => sweepPersonaPosts({ now, dryRun }));
  const threads = await run("thread replies", () => sweepThreadReplies({ now, dryRun }));
  return { ok: true, welcomes, firstPosts, personaPosts, threads };
}

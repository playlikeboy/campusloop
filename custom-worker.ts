/**
 * Worker entry: the OpenNext app plus a Cloudflare cron trigger.
 *
 * GitHub Actions schedules were throttled to a few runs a day, which stalled
 * welcome messages, nudges and email batches. Cloudflare fires `scheduled`
 * every 5 minutes (see "triggers" in wrangler.jsonc), and this handler calls
 * the same /api/cron/* routes the GitHub workflows used, inside the worker,
 * with the same Bearer CRON_SECRET. The GitHub workflows stay for manual runs.
 */
// The file only exists after a build, so @ts-expect-error would fail once it is there.
// eslint-disable-next-line @typescript-eslint/ban-ts-comment
// @ts-ignore: built by `opennextjs-cloudflare build` before deploy.
import { default as handler } from "./.open-next/worker.js";
import { dueCronPaths } from "./src/lib/cron/schedule";

type Env = { CRON_SECRET?: string } & Record<string, unknown>;
type Ctx = { waitUntil(promise: Promise<unknown>): void };

export default {
  fetch: handler.fetch,

  async scheduled(event: { scheduledTime: number }, env: Env, ctx: Ctx) {
    const secret = env.CRON_SECRET;
    if (!secret) {
      console.error("[cron] CRON_SECRET is not set; skipping scheduled run");
      return;
    }
    const runs = dueCronPaths(new Date(event.scheduledTime)).map(async (path) => {
      try {
        const res = await handler.fetch(
          new Request(`https://campusloop.space${path}`, {
            method: "POST",
            headers: { Authorization: `Bearer ${secret}` },
          }),
          env,
          ctx
        );
        const body = await res.text();
        console.info(`[cron] ${path} -> ${res.status} ${body.slice(0, 300)}`);
      } catch (error) {
        console.error(`[cron] ${path} failed:`, error);
      }
    });
    ctx.waitUntil(Promise.all(runs));
  },
};

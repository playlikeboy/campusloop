import { defineCloudflareConfig } from "@opennextjs/cloudflare";
import kvIncrementalCache from "@opennextjs/cloudflare/overrides/incremental-cache/kv-incremental-cache";
import { withRegionalCache } from "@opennextjs/cloudflare/overrides/incremental-cache/regional-cache";
import memoryQueue from "@opennextjs/cloudflare/overrides/queue/memory-queue";
import d1NextTagCache from "@opennextjs/cloudflare/overrides/tag-cache/d1-next-tag-cache";

// See https://opennext.js.org/cloudflare/caching
// - Incremental cache: KV (`NEXT_INC_CACHE_KV`), fronted by the per-colo Cache API.
//   (Was R2; R2 is disabled on the account for now. Switch back once it is on.)
// - Tag cache: D1 (`NEXT_TAG_CACHE_D1`) so revalidateTag/revalidatePath work.
//   The `revalidations` table is created by `opennextjs-cloudflare populateCache remote` in CI.
// - Queue: in-memory (uses the WORKER_SELF_REFERENCE service binding), no Durable Objects.
export default defineCloudflareConfig({
	incrementalCache: withRegionalCache(kvIncrementalCache, { mode: "long-lived" }),
	tagCache: d1NextTagCache,
	queue: memoryQueue,
});

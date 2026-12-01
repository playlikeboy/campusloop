#!/usr/bin/env bun
/**
 * Scheduled entry point (GitHub Actions: .github/workflows/bluesky-promote.yml).
 *   bun mcp/bluesky/src/promote.ts            run for real
 *   bun mcp/bluesky/src/promote.ts --dry-run  show what it would do
 *   bun mcp/bluesky/src/promote.ts --kind=events
 */
import { type Kind, promote } from "./promote-core";

const dryRun = process.argv.includes("--dry-run") || process.env.DRY_RUN === "1";
const kindArg = process.argv.find((a) => a.startsWith("--kind="))?.slice(7) as Kind | undefined;

try {
  const result = await promote({ dryRun, kind: kindArg });
  console.log(JSON.stringify(result, null, 2));
} catch (error) {
  console.error("Bluesky promoter failed:", error instanceof Error ? error.message : error);
  process.exit(1);
}

/**
 * Runs every check the way CI does, all at the same time, and prints only what failed.
 *   bun run check
 */
import { spawn } from "node:child_process";

const VITEST = ["node_modules/vitest/vitest.mjs", "run", "--reporter=dot"];
const SHARDS = 3;

const checks = [
  ["lint", "node_modules/.bin/oxlint", ["src", "scripts", "custom-worker.ts", "--quiet"]],
  ["types", "node_modules/.bin/tsc", ["--noEmit"]],
  ["design", "bun", ["run", "scripts/check-design.ts", "--strict"]],
  ["structure", "bun", ["run", "scripts/check-structure.ts"]],
  ...Array.from({ length: SHARDS }, (_, i) => [
    `tests ${i + 1}/${SHARDS}`,
    process.execPath,
    ["--experimental-require-module", ...VITEST, `--shard=${i + 1}/${SHARDS}`],
  ]),
];

function run([name, command, args]) {
  return new Promise((resolve) => {
    const started = Date.now();
    const child = spawn(command, args, { env: { ...process.env, NODE_OPTIONS: "--experimental-require-module" } });
    let output = "";
    const collect = (chunk) => {
      output += chunk;
    };
    child.stdout.on("data", collect);
    child.stderr.on("data", collect);
    const finish = (code) => resolve({ name, code, output, seconds: ((Date.now() - started) / 1000).toFixed(1) });
    child.on("error", (error) => {
      output += String(error);
      finish(1);
    });
    child.on("close", finish);
  });
}

const results = await Promise.all(checks.map(run));
for (const { name, code, seconds } of results) console.info(`${code === 0 ? "ok    " : "FAILED"}  ${name.padEnd(12)} ${seconds}s`);
const failed = results.filter((result) => result.code !== 0);
for (const { name, output } of failed) console.error(`\n--- ${name} ---\n${output.trim().split("\n").slice(-60).join("\n")}`);
process.exit(failed.length > 0 ? 1 : 0);

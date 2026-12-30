/**
 * Checks what a linter cannot see: which folder imports which, how long files are,
 * where routes keep their code, and which write routes call a guard.
 * Findings are compared with scripts/structure-baseline.json. A count may fall and never rise.
 *
 *   bun run check:structure              fails when something got worse
 *   bun run check:structure --list NAME  prints the findings of one check
 *   bun run check:structure --update     writes the lower counts into the baseline
 */
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, relative } from "node:path";
import { countByCheck, featurePairs, runChecks, type SourceFile } from "./structure/checks";

type Baseline = { counts: Record<string, number>; featurePairs: string[]; longFiles: Record<string, number> };

const ROOT = process.cwd();
const BASELINE = join(ROOT, "scripts/structure-baseline.json");
const args = process.argv.slice(2);

function readTree(dir: string): SourceFile[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return readTree(path);
    if (!/\.tsx?$/.test(entry.name)) return [];
    return [{ path: relative(ROOT, path), text: readFileSync(path, "utf8") }];
  });
}

const files = readTree(join(ROOT, "src"));
const findings = runChecks(files);

const listed = args[args.indexOf("--list") + 1];
if (args.includes("--list")) {
  const rows = findings.filter((f) => f.check === listed).map((f) => f.where);
  console.info(rows.sort().join("\n"));
  console.info(`${rows.length} × ${listed}`);
  process.exit(0);
}

const lineCount = new Map(files.map((f) => [f.path, f.text.split("\n").length]));
const now: Baseline = {
  counts: countByCheck(findings),
  featurePairs: featurePairs(findings),
  longFiles: Object.fromEntries(
    findings
      .filter((f) => f.check === "long-file")
      .map((f) => [f.where, lineCount.get(f.where) ?? 0] as const)
      .sort(([a], [b]) => a.localeCompare(b))
  ),
};

const before = JSON.parse(readFileSync(BASELINE, "utf8")) as Baseline;
const worse = [
  ...Object.entries(now.counts)
    .filter(([name, count]) => count > (before.counts[name] ?? 0))
    .map(([name, count]) => `${name}: ${before.counts[name] ?? 0} allowed, ${count} found. See: bun run check:structure --list ${name}`),
  ...now.featurePairs
    .filter((pair) => !before.featurePairs.includes(pair))
    .map((pair) => `New import between two features: ${pair.replace(">", " imports ")}. Move the shared part to lib, ui or a base feature.`),
  ...Object.entries(now.longFiles)
    .filter(([path, lines]) => lines > (before.longFiles[path] ?? 0))
    .map(([path, lines]) => `${path} has ${lines} lines (${before.longFiles[path] ?? 400} allowed). Split it by what it does.`),
];

if (args.includes("--update")) {
  if (worse.length > 0 && !args.includes("--allow-rise")) {
    console.error(`The baseline only goes down:\n${worse.map((w) => `  ${w}`).join("\n")}`);
    process.exit(1);
  }
  writeFileSync(BASELINE, `${JSON.stringify(now, null, 2)}\n`);
  console.info("Baseline written.");
  process.exit(0);
}

const total = findings.length;
if (worse.length > 0) {
  console.error(`check:structure failed:\n${worse.map((w) => `  ${w}`).join("\n")}`);
  process.exit(1);
}
console.info(`check:structure passed. ${total} known findings left, in ${Object.keys(now.counts).length} checks.`);

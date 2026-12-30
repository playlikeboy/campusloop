import { posix } from "node:path";

/**
 * The structure checks as pure functions: files in, findings out.
 * `scripts/check-structure.ts` reads the disk and compares with the baseline.
 * The rules are described in docs/STRUCTURE.md.
 */

export type SourceFile = { path: string; text: string };
export type Finding = { check: string; where: string };

/** Any feature may import these. Everything else needs `lib`, `ui` or one of these. */
export const BASE_FEATURES = new Set(["session", "auth", "media", "sharing", "trust"]);

export const MAX_FILE_LINES = 400;

/** Data, schema and generated files may be long. */
const LONG_FILE_EXEMPT = [/^src\/server\/db\/schema\//, /^src\/server\/data\//, /^src\/lib\/guide\/entries\//, /\.test\.tsx?$/];

const ROUTE_FILE =
  /^(page|layout|template|route|loading|error|global-error|not-found|default|sitemap|robots|manifest|opengraph-image|twitter-image|icon|apple-icon|forbidden|unauthorized)\.(ts|tsx)$/;

const WRITE_HANDLER = /export\s+(?:async\s+)?(?:function|const)\s+(POST|PUT|PATCH|DELETE)\b/;

/** A write route calls one of these, or is on the public list below. */
const GUARD =
  /\b(requireProfile|requirePlayer|requireCapability|requireAdminApi|requireAdmin\w*|requireAdult|getCachedAuthUser|getUser|getViewer\w*|authenticate\w*|authorize\w*|verify\w*Signature|timingSafeCompare|secretMatches|userInfo|verifyHuman|verifyWebhook\w*|CRON_SECRET|isCron\w*|requireCron\w*|requirePermission\w*|resolve\w*Session|getSession\w*)\b/;

/** Write routes that work for everyone on purpose. Each checks its own input and limit. */
export const PUBLIC_WRITE_ROUTES = new Set<string>([
  "src/app/api/articles/[slug]/view/route.ts",
  "src/app/api/auth/logout/route.ts",
  "src/app/api/auth/validate-domain/route.ts",
  "src/app/api/courses/[slug]/view/route.ts",
  "src/app/api/email/unsubscribe/route.ts",
  "src/app/api/referrals/track/route.ts",
  "src/app/api/unsplash/track-download/route.ts",
  "src/app/logout/route.ts",
]);

const IMPORT =
  /(?:^|\n)\s*(?:import|export)\s+(type\s+)?([^;'"]*?)\s*from\s*["']([^"']+)["']|import\(\s*["']([^"']+)["']\s*\)|(?:^|\n)import\s+["']([^"']+)["']/g;

export type ImportEdge = { from: string; to: string; typeOnly: boolean };

/** Every import of a file that points into `src`, as a path without its extension. */
export function importEdges(file: SourceFile): ImportEdge[] {
  const edges: ImportEdge[] = [];
  for (const match of file.text.matchAll(IMPORT)) {
    const spec = match[3] ?? match[4] ?? match[5];
    if (!spec) continue;
    const names = match[2]?.trim() ?? "";
    const typeOnly = Boolean(match[1]) || /^\{(?:\s*type\s+[\w$]+(?:\s+as\s+[\w$]+)?\s*,?)+\s*\}$/.test(names);
    const to = resolveInSrc(file.path, spec);
    if (to) edges.push({ from: file.path, to, typeOnly });
  }
  return edges;
}

function resolveInSrc(from: string, spec: string): string | null {
  if (spec.startsWith("@/")) return `src/${spec.slice(2)}`;
  if (!spec.startsWith(".")) return null;
  const path = posix.normalize(posix.join(posix.dirname(from), spec));
  return path.startsWith("src/") ? path : null;
}

/** The check an import breaks, or null when it is allowed. */
export function boundaryCheck(edge: ImportEdge, isServerAction: (path: string) => boolean): string | null {
  const [, area, name] = edge.from.split("/");
  const [, target, targetName] = edge.to.split("/");
  if (!target || !["app", "features", "ui", "server", "lib", "config"].includes(target)) return null;

  if (area === "app") return target === "server" && targetName === "db" && !edge.typeOnly ? "app-imports-database" : null;
  if (area === "features") {
    if (target === "app") return "feature-imports-route";
    if (target === "server") return edge.typeOnly || isServerAction(edge.to) ? null : "feature-imports-server-code";
    if (target === "features" && targetName !== name && !BASE_FEATURES.has(targetName)) return "feature-imports-feature";
    return null;
  }
  const allowed: Record<string, string[]> = {
    ui: ["ui", "lib", "config"],
    server: ["server", "lib", "config"],
    lib: ["lib", "config"],
    config: ["config"],
  };
  if (!allowed[area] || allowed[area].includes(target)) return null;
  if (target === "server" && edge.typeOnly && area !== "ui") return null;
  return `${area}-imports-${target}`;
}

const isTest = (path: string): boolean => /\.test\.tsx?$/.test(path) || path.startsWith("src/test/");
const isServerActionText = (text: string): boolean => /^\s*(?:\/\*[\s\S]*?\*\/\s*|\/\/.*\n\s*)*["']use server["']/.test(text);
const isClientText = (text: string): boolean => /^\s*(?:\/\*[\s\S]*?\*\/\s*|\/\/.*\n\s*)*["']use client["']/.test(text);
/** Line comments and block comments out, so a word in a comment is not a finding. */
const code = (text: string): string => text.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|\s)\/\/.*$/gm, "$1");

/** Runs every check over the source tree. */
export function runChecks(files: readonly SourceFile[]): Finding[] {
  const byPath = new Map(files.map((f) => [f.path.replace(/\.tsx?$/, "").replace(/\/index$/, ""), f]));
  const isServerAction = (path: string): boolean => {
    const target = byPath.get(path);
    return target ? isServerActionText(target.text) : false;
  };
  const findings: Finding[] = [];
  const add = (check: string, where: string): void => void findings.push({ check, where });

  for (const file of files) {
    const { path, text } = file;
    const base = posix.basename(path);
    if (!/^[a-z0-9.@_[\]-]+$/.test(base)) add("file-name", path);
    if (isTest(path)) continue;

    for (const edge of importEdges(file)) {
      const check = boundaryCheck(edge, isServerAction);
      if (check) add(check, `${path} -> ${edge.to}`);
    }

    const body = code(text);
    const inApp = path.startsWith("src/app/");
    const lines = text.split("\n").length;
    if (lines > MAX_FILE_LINES && !LONG_FILE_EXEMPT.some((re) => re.test(path))) add("long-file", path);
    if (inApp && !ROUTE_FILE.test(base) && /\.tsx?$/.test(base)) add("app-holds-code", path);
    if (inApp && /^(page|layout)\.tsx$/.test(base) && isClientText(text)) add("client-page", path);
    if (/(^|\n)export \* from/.test(body) && !path.startsWith("src/server/db/schema/")) add("folder-re-export", path);
    if (path.endsWith(".tsx") && /\bfetch\(/.test(body) && !inApp) add("component-calls-fetch", path);
    if (/\b(?:window\.)?(?:alert|confirm|prompt)\(\s*[`"'A-Za-z]/.test(body) && path.endsWith(".tsx")) add("browser-dialog", path);
    if (/dangerouslySetInnerHTML/.test(body)) add("raw-html", path);
    if (/process\.env\.(?!NODE_ENV|NEXT_PUBLIC_)/.test(body) && !path.startsWith("src/server/platform/")) add("env-outside-platform", path);
    if (base === "route.ts" && WRITE_HANDLER.test(body) && !GUARD.test(body) && !PUBLIC_WRITE_ROUTES.has(path)) add("write-route-without-guard", path);
  }
  return findings;
}

/** Findings per check, sorted by name. */
export function countByCheck(findings: readonly Finding[]): Record<string, number> {
  const names = [...new Set(findings.map((f) => f.check))].sort();
  return Object.fromEntries(names.map((name) => [name, findings.filter((f) => f.check === name).length]));
}

/** Pairs of features that import each other today, such as `events>shell`. */
export function featurePairs(findings: readonly Finding[]): string[] {
  const pairs = findings
    .filter((f) => f.check === "feature-imports-feature")
    .map((f) => {
      const [from, to] = f.where.split(" -> ");
      return `${from.split("/")[2]}>${to.split("/")[2]}`;
    });
  return [...new Set(pairs)].sort();
}

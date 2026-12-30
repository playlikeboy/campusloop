import { execFile as execFileWithCallback } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { createServer, type RequestListener, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { gzipSync } from "node:zlib";
import { pathToRegexp } from "next/dist/compiled/path-to-regexp";
import { afterAll, afterEach, describe, expect, it } from "vitest";
import nextConfig from "../../next.config";
import { compareSnapshots, readAllowList } from "./seo-snapshot/compare.mjs";
import { createReader } from "./seo-snapshot/fetch.mjs";
import { countWords, decodeEntities, readContent, readPage } from "./seo-snapshot/html.mjs";
import { OLD_ADDRESSES } from "./seo-snapshot/pages.mjs";
import { formatReport, formatSummary } from "./seo-snapshot/report.mjs";
import { isBlocked, robotsRules } from "./seo-snapshot/robots.mjs";
import { listedIn, parseLocs, pickPages, routeShape } from "./seo-snapshot/sample.mjs";

const execFile = promisify(execFileWithCallback);
const PAGE_URL = "https://campusloop.space/college/example";
const read = (html: string) => readPage(html, PAGE_URL);

describe("readPage", () => {
  it("reads what a search engine reads", () => {
    const page = read(`<!DOCTYPE html><html><head>
      <title>Example College (Ranchi) &#xB7; CampusLoop</title>
      <meta name="description" content="Notes &amp; posts from Example&#x27;s students"/>
      <meta name="robots" content="index, follow"/><meta name="googlebot" content="max-snippet:-1"/>
      <link rel="canonical" href="https://campusloop.space/college/example"/>
      <meta property="og:title" content="Example College"/><meta property="og:url" content="${PAGE_URL}"/>
      <meta property="og:image" content="https://campusloop.space/og?title=A&amp;kicker=College"/>
      <script type="application/ld+json">{"@graph":[{"@type":"CollegeOrUniversity","address":{"@type":"PostalAddress"}}]}</script>
    </head><body><h1>Example <span>College</span></h1><p>Three more words</p><a href="/colleges">All</a></body></html>`);
    expect(page).toEqual({
      title: "Example College (Ranchi) · CampusLoop",
      description: "Notes & posts from Example's students",
      canonical: "https://campusloop.space/college/example",
      robots: "index, follow | max-snippet:-1",
      h1: ["Example College"],
      ogTitle: "Example College",
      ogImage: "https://campusloop.space/og?title=A&kicker=College",
      ogUrl: PAGE_URL,
      jsonLd: ["CollegeOrUniversity", "PostalAddress"],
      links: 1,
      words: 6,
    });
  });

  it("does not take code, drawings or comments for content", () => {
    const page = read(`<svg><title>Logo</title><g><svg/></g></svg><!-- <h1>Old</h1> -->
      <script>self.__next_f.push(["<title>Ghost</title><h1>Ghost</h1><a href='/ghost'>x</a>"])</script>
      <template><h1>Later</h1></template><noscript><h1>No script</h1></noscript><style>h1 > a { color: red }</style>
      <select><option>India</option></select><title>Real</title><h1>Real heading</h1>`);
    expect(page).toMatchObject({ title: "Real", h1: ["Real heading"], links: 0, words: 2 });
  });

  it("reads content that React streams in later", () => {
    const page = read(`<h1>Articles</h1><template id="B:0"></template><div hidden id="S:0"><h1>c/<!-- -->memes</h1></div>`);
    expect(page.h1).toEqual(["Articles", "c/memes"]);
  });

  it("copes with odd quoting, order and case", () => {
    const page = read(`<META content='A > B "quoted"' NAME=description><LINK href=/about rel="canonical"><H1 class="a>b">Hi<br>there</H1>`);
    expect(page).toMatchObject({ description: 'A > B "quoted"', canonical: "/about", h1: ["Hi there"] });
  });

  it("says null or nothing for what is not there", () => {
    expect(read("<p>Hello</p>")).toMatchObject({ title: null, description: null, canonical: null, robots: null, h1: [], jsonLd: [], ogImage: null });
  });

  it("collects types from every depth and skips JSON it cannot read", () => {
    const block = (json: string) => `<script type="application/ld+json">${json}</script>`;
    const list = `[{"@type":["Course","Product"]},{"@type":"FAQPage","mainEntity":[{"@type":"Question"}]}]`;
    expect(read(block(list) + block("{broken") + block(`{"@type":"Course"}`)).jsonLd).toEqual(["Course", "FAQPage", "Product", "Question"]);
  });

  it("counts each internal address once", () => {
    const hrefs = ["/a", "/a#top", "https://campusloop.space/a", "b?x=1&amp;y=2", "https://example.com/a", "mailto:a@example.com", "#top", "http://["];
    // "/a", "/college/b?x=1&y=2" and, for "#top", the page itself.
    expect(read(hrefs.map((href) => `<a href="${href}">x</a>`).join("")).links).toBe(3);
  });
});

describe("text", () => {
  it("decodes entities once and leaves unknown ones alone", () => {
    expect(decodeEntities("&lt;b&gt; &amp;lt; &#8377;5 &#x20AC; &hellip; &nope; &#0; AT&T")).toBe("<b> &lt; ₹5 € … &nope; &#0; AT&T");
  });

  it("counts words, not separators", () => {
    expect(countWords("1,234 notes · free हिन्दी — C++ |")).toBe(5);
  });

  it("reads tags in XML and takes plain text as it is", () => {
    const text = "<loc>https://campusloop.space/a</loc><loc>https://campusloop.space/b</loc> Put <script> in the page";
    expect(readContent("application/rss+xml", text, PAGE_URL)).toEqual({ words: 3 });
    expect(readContent("text/plain", text, PAGE_URL)).toEqual({ words: 6 });
    expect(readContent("text/html", "<h1>Hi</h1>", PAGE_URL)).toMatchObject({ h1: ["Hi"], words: 1 });
  });
});

describe("robots.txt", () => {
  const rules = robotsRules(`User-agent: *\nContent-Signal: search=yes\nAllow: /\n
    User-agent: GPTBot\nUser-agent: CCBot\nDisallow: /\n
    User-Agent: *\nDisallow: /feeds # private\nDisallow: /courses?*\nDisallow: /*.json$\nAllow: /feeds/public\nDisallow:`);

  it("joins the groups for every crawler and lets the longest rule decide", () => {
    const paths = ["/", "/feeds", "/feeds/public", "/courses", "/courses?page=2", "/a.json", "/a.json?x"];
    expect(paths.filter((path) => isBlocked(rules, path))).toEqual(["/feeds", "/courses?page=2", "/a.json"]);
  });

  it("sees a site that shuts everyone out", () => {
    expect(isBlocked(robotsRules("User-agent: *\nDisallow: /"), "/about")).toBe(true);
    expect(isBlocked([], "/about")).toBe(false);
  });
});

describe("the sample", () => {
  const many = (prefix: string, count: number) => Array.from({ length: count }, (_, i) => `${prefix}/${i}`);
  const sitemaps = [
    { name: "static", paths: ["/", "/about", ...many("/guide", 45)] },
    { name: "academics", paths: ["/about", ...many("/courses/category", 28), ...many("/courses", 700), ...many("/notes", 900)] },
  ];
  const count = (paths: string[], shape: string) => paths.filter((path) => routeShape(path) === shape).length;

  it("turns sitemap addresses into paths", () => {
    const xml = `<url><loc> https://campusloop.space/colleges?state=A&amp;country=US </loc><image:loc>https://x.y/a.png</image:loc></url><url><loc>https://campusloop.space</loc></url>`;
    expect(parseLocs(xml)).toEqual(["/colleges?state=A&country=US", "/"]);
  });

  it("knows which pages are of one kind", () => {
    const post = "/post/ccd4919d-baa8-4907-9de9-985cc571b61d";
    const paths = [`${post}/comment/${post.slice(6)}`, post, "/articles/category/jobs", "/about", "/", "/colleges?state=A"];
    expect(paths.map(routeShape)).toEqual(["/post/*/comment/*", "/post/*", "/articles/category/*", "/about", "/", "/colleges?*"]);
  });

  it("takes small groups whole and shares the rest between the large ones", () => {
    const pages = pickPages(sitemaps, 300);
    expect(new Set(pages).size).toBe(pages.length);
    expect(pages.length).toBeGreaterThan(290);
    expect(pages.length).toBeLessThanOrEqual(300);
    expect([count(pages, "/guide/*"), count(pages, "/courses/category/*")]).toEqual([45, 28]);
    expect(count(pages, "/courses/*")).toBe(count(pages, "/notes/*"));
    expect(listedIn(sitemaps).get("/about")).toBe("static");
  });

  it("picks the same pages again after a sitemap grew and changed its order", () => {
    const [fixed, { name, paths }] = sitemaps;
    const grown = [fixed, { name, paths: [...many("/notes/new", 9), ...paths].reverse() }];
    const after = new Set(pickPages(grown, 300));
    expect(pickPages(sitemaps, 300).filter((path) => !after.has(path)).length).toBeLessThanOrEqual(9);
    expect(new Set(pickPages([fixed, { name, paths: [...paths].reverse() }], 300))).toEqual(new Set(pickPages(sitemaps, 300)));
  });

  it("keeps some of every kind when the limit is small", () => {
    const pages = pickPages(sitemaps, 20);
    expect(pages.length).toBeLessThanOrEqual(20);
    for (const shape of ["/", "/about", "/guide/*", "/courses/category/*", "/courses/*", "/notes/*"]) expect(count(pages, shape)).toBeGreaterThan(0);
  });

  it("has an example for every permanent redirect of next.config.ts", async () => {
    const redirects = (await nextConfig.redirects?.()) ?? [];
    const permanent = redirects.filter((redirect) => "permanent" in redirect && redirect.permanent).map((redirect) => redirect.source);
    expect(permanent.length).toBeGreaterThan(5);
    expect(permanent.filter((source) => !OLD_ADDRESSES.some((path) => pathToRegexp(source).test(path)))).toEqual([]);
  });
});

type Facts = Record<string, unknown>;
const page = (url: string, facts: Facts = {}) => ({
  url,
  status: 200,
  hops: [],
  endStatus: 200,
  type: "text/html",
  title: `${url} · CampusLoop`,
  description: "About it",
  canonical: `https://campusloop.space${url}`,
  robots: "index, follow",
  h1: ["Heading"],
  jsonLd: ["FAQPage", "Organization"],
  words: 100,
  ...facts,
});
const moved = (status: number, to: string, facts: Facts = {}) => ({ status, hops: [{ status, to }], canonical: `https://campusloop.space${to}`, ...facts });
const snapshot = (...pages: Facts[]) => ({ base: "https://campusloop.space", takenAt: "2026-12-31T00:00:00.000Z", pages });
const compare = (before: Facts, after: Facts, allow?: string) =>
  compareSnapshots(snapshot(page("/a", before)), snapshot(page("/a", after)), allow ? readAllowList(allow) : []);
const problems = (before: Facts, after: Facts) => compare(before, after).problems.map((problem) => problem.what);

describe("compareSnapshots", () => {
  it("accepts the same page, a permanent move and a repaired page", () => {
    expect(problems({}, {})).toEqual([]);
    expect(problems({}, moved(308, "/b"))).toEqual([]);
    expect(problems(moved(307, "/b"), moved(308, "/b"))).toEqual([]);
    expect(problems({ status: 404, endStatus: 404 }, {})).toEqual([]);
  });

  it("reports a page that stopped answering 200", () => {
    expect(problems({}, { status: 404, endStatus: 404, title: null })).toEqual(["status: 200, now 404"]);
    expect(problems({}, moved(307, "/sign-in"))).toEqual(["status: 200, now 307 to /sign-in, 200"]);
    expect(problems({}, moved(308, "/b", { endStatus: 404 }))).toEqual(["status: 200, now 308 to /b, 404"]);
    expect(problems(moved(308, "/b"), { status: 404, endStatus: 404 })).toEqual(["status: 308 to /b, 200, now 404"]);
    expect(problems(moved(308, "/b"), moved(307, "/b"))).toHaveLength(1);
  });

  it("reports what disappeared", () => {
    expect(problems({}, { title: null, canonical: null, h1: [], jsonLd: ["Organization"] })).toEqual([
      'title: gone, was "/a · CampusLoop"',
      "canonical: gone, was https://campusloop.space/a",
      'h1: gone, was "Heading"',
      "json-ld: FAQPage gone",
    ]);
  });

  it("reports pages that enter or leave the index", () => {
    expect(problems({}, { robots: "noindex, follow" })).toEqual(["robots: indexable, now noindex"]);
    expect(problems({ robots: "index | noindex" }, {})).toEqual(["robots: noindex, now indexable"]);
    expect(problems({}, { xRobots: "googlebot: none" })).toEqual(["robots: indexable, now noindex"]);
    expect(problems({}, { blocked: true })).toEqual(["robots: indexable, now blocked by robots.txt"]);
    expect(problems({}, { robots: "index, max-image-preview:none" })).toEqual([]);
  });

  it("reports another canonical, also when a moved page still names its old address", () => {
    expect(problems({}, { canonical: "https://campusloop.space/b" })).toHaveLength(1);
    expect(problems({ canonical: "https://campusloop.space" }, { canonical: "https://campusloop.space/" })).toEqual([]);
    expect(problems({}, moved(308, "/b", { canonical: "https://campusloop.space/a" }))).toEqual([
      "canonical: https://campusloop.space/a, but the page moved to /b",
    ]);
  });

  it("reports a page that lost more than 40 percent of its words or its file type", () => {
    expect(problems({}, { words: 60 })).toEqual([]);
    expect(problems({}, { words: 59 })).toEqual(["words: 100, now 59"]);
    expect(problems({ type: "text/plain" }, {})).toEqual(["type: text/plain, now text/html"]);
  });

  it("lists new wording as a change, not as a problem", () => {
    const result = compare({ ogImage: "/og.png", links: 50 }, { title: "New", description: null, h1: ["Head ing"], ogImage: null, links: 9 });
    expect(result.problems).toEqual([]);
    expect(result.changes.map(({ field, was, now }) => [field, was, now])).toEqual([
      ["title", "/a · CampusLoop", "New"],
      ["description", "About it", "(none)"],
      ["share tags", "og:image", "(none)"],
      ["internal links", "50", "9"],
    ]);
    expect(compare({}, moved(308, "/b")).changes).toMatchObject([{ field: "address", was: "/a", now: "/b" }]);
  });

  it("takes expected changes out and names rules that match nothing", () => {
    const rules = `[{"url":"/a*","what":"json-ld: FAQPage*","reason":"No longer shown"},{"url":"/old/*","reason":"Gone"}]`;
    const result = compare({}, { jsonLd: [], words: 10 }, rules);
    expect(result.problems.map((problem) => problem.what)).toEqual(["json-ld: Organization gone", "words: 100, now 10"]);
    expect(result.allowed).toHaveLength(1);
    expect(result.unusedRules.map((rule) => rule.url)).toEqual(["/old/*"]);
    expect(() => readAllowList(`[{"url":"/a"}]`)).toThrow("reason");
  });

  it("does not call a page broken when the network failed, unless too many are unknown", () => {
    const pages = Array.from({ length: 40 }, (_, i) => page(`/${i}`));
    const without = (count: number) => compareSnapshots(snapshot(...pages), snapshot(...pages.slice(count), { url: "/0", error: "no answer" }));
    expect(without(2)).toMatchObject({ compared: 38, problems: [], isIncomplete: false });
    expect(without(3)).toMatchObject({ compared: 37, problems: [], isIncomplete: true });
  });
});

describe("formatReport", () => {
  it("groups pages of one kind and says how many more there are", () => {
    const urls = Array.from({ length: 9 }, (_, i) => `/guide/${i}`);
    const before = snapshot(...urls.map((url) => page(url)));
    const after = snapshot(...urls.map((url) => page(url, { h1: [], title: "New" })));
    const report = formatReport(before, after, compareSnapshots(before, after));
    expect(report).toContain("h1: 9 x /guide/*");
    expect(report).toContain('/guide/0: gone, was "Heading"');
    expect(report).toContain("and 4 more");
    expect(report).toContain("title: 9 x /guide/*");
    expect(report).toContain("9 pages compared, 9 got worse");
  });
});

describe("formatSummary", () => {
  it("names the pages that lead nowhere today", () => {
    const pages = [page("/a"), page("/old", moved(308, "/a")), page("/gone", { status: 404, endStatus: 404 }), { url: "/slow", error: "no answer in time" }];
    expect(formatSummary(snapshot(...pages), 9).split("\n")).toEqual([
      "4 pages of https://campusloop.space in 9 s: 1 answer 200, 1 redirect to a page that does, 2 lead nowhere.",
      "  /gone: 404",
      "  /slow: no answer in time",
    ]);
  });
});

describe("against a server", () => {
  let server: Server | undefined;
  const folder = mkdtempSync(join(tmpdir(), "seo-snapshot-"));
  afterEach(() => server?.close());
  afterAll(() => rmSync(folder, { recursive: true }));

  async function serve(listener: RequestListener) {
    server = createServer(listener);
    await new Promise<void>((resolve) => server?.listen(0, "127.0.0.1", resolve));
    return `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  }

  it("keeps every step of a redirect and unpacks the page", async () => {
    const steps: Record<string, string> = { "/old": "/older?x=1", "/older?x=1": "/new" };
    const base = await serve((request, response) => {
      const to = steps[request.url ?? ""];
      if (to) response.writeHead(to === "/new" ? 307 : 308, { location: to }).end();
      else response.writeHead(200, { "content-encoding": "gzip" }).end(gzipSync(`<h1>${request.headers["user-agent"]}</h1>`));
    });
    const reader = createReader({ base, concurrency: 2 });
    const { hops, answer } = await reader.visit("/old");
    reader.close();
    expect(hops).toEqual([
      { status: 308, to: "/older?x=1" },
      { status: 307, to: "/new" },
    ]);
    expect(answer).toMatchObject({ status: 200, body: "<h1>CampusLoop-SEO-check</h1>" });
  });

  it("follows a secure page to an address that is not secure", async () => {
    const base = await serve((_, response) => response.writeHead(200).end("ok"));
    const reader = createReader({ base: "https://campusloop.space", concurrency: 1, pauseMs: 1 });
    expect((await reader.visit(`${base}/a`)).answer.status).toBe(200);
    reader.close();
  });

  it("asks again after a broken line or a busy server, twice at most", async () => {
    const asked: Record<string, number> = {};
    const base = await serve((request, response) => {
      const url = request.url ?? "";
      asked[url] = (asked[url] ?? 0) + 1;
      if (url === "/dead" || (url === "/shaky" && asked[url] === 1)) response.destroy();
      else response.writeHead(url === "/busy" || asked[url] === 2 ? 503 : 200).end("ok");
    });
    const reader = createReader({ base, concurrency: 2, pauseMs: 1 });
    expect((await reader.visit("/shaky")).answer.status).toBe(200);
    expect((await reader.visit("/busy")).answer.status).toBe(503);
    await expect(reader.visit("/dead")).rejects.toThrow("ECONNRESET");
    reader.close();
    expect(asked).toEqual({ "/shaky": 3, "/busy": 3, "/dead": 3 });
  });

  it("takes two snapshots from the command line and fails when a page got worse", { timeout: 30_000 }, async () => {
    let isReleased = false;
    const locs = (...paths: string[]) => paths.map((path) => `<loc>https://campusloop.space${path}</loc>`).join("");
    const base = await serve((request, response) => {
      const files: Record<string, string> = {
        "/robots.txt": "User-agent: *\nDisallow: /feeds",
        "/sitemap.xml": `<sitemapindex>${locs("/sitemaps/static.xml")}</sitemapindex>`,
        "/sitemaps/static.xml": `<urlset>${isReleased ? locs("/about") : locs("/about", "/guide/one", "/guide/two")}</urlset>`,
      };
      const file = files[request.url ?? ""];
      if (file) response.writeHead(200, { "content-type": "application/xml" }).end(file);
      else if (isReleased && request.url === "/guide/two") response.writeHead(404).end();
      else response.writeHead(200, { "content-type": "text/html; charset=utf-8" }).end(`<title>${request.url}</title><h1>Hi</h1>`);
    });
    const run = (...args: string[]) => execFile(process.execPath, ["scripts/qa/seo-snapshot.mjs", ...args]);
    const failure = (...args: string[]) => run(...args).then(() => null, (error: Error & { code: number }) => error);
    const [before, after] = [join(folder, "deep/before.json"), join(folder, "after.json")];

    expect((await run("take", "--base", `${base}/`, "--out", before)).stdout).toContain("0 lead nowhere");
    const taken = JSON.parse(readFileSync(before, "utf8")).pages;
    expect(taken.find((entry: Facts) => entry.url === "/feeds")).toMatchObject({ blocked: true, title: "/feeds", sitemap: null });
    expect(taken.find((entry: Facts) => entry.url === "/guide/two")).toMatchObject({ blocked: false, sitemap: "/sitemaps/static.xml" });

    isReleased = true;
    const [same] = await Promise.all([run("compare", before, before), run("take", "--base", base, "--out", after, "--urls", before)]);
    expect(same.stdout).toContain("0 got worse");
    const [verdict, misuse] = await Promise.all([failure("compare", before, after), failure("compare", before)]);
    expect(verdict).toMatchObject({ code: 1, stdout: expect.stringContaining("/guide/two: 200, now 404, and no sitemap lists it any more") });
    expect(misuse).toMatchObject({ code: 2, stderr: expect.stringContaining("Usage") });
  });
});

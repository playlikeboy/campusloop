/**
 * Opens pages of a running build in Chromium at phone and desktop size and reports
 * what is broken: sideways scroll, page errors, controls without a name, tiny tap
 * targets, broken images, low contrast. Saves one screenshot per page and size.
 *
 *   bun run build && bunx next start -H 127.0.0.1 -p 3111
 *   node scripts/qa/page-audit.mjs http://127.0.0.1:3111 light / /courses /sign-up
 *
 * Needs Playwright: `bunx playwright install chromium`. Set CHROME_PATH to use another
 * Chromium and PLAYWRIGHT_PATH to point at a playwright-core outside this repo.
 * Exit code 1 when a page scrolls sideways, throws or does not load.
 */
import { mkdirSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";

const [base, scheme, ...paths] = process.argv.slice(2);
if (!base || !["light", "dark"].includes(scheme) || paths.length === 0) {
  console.error("Usage: node scripts/qa/page-audit.mjs <base url> <light|dark> <path...>");
  process.exit(1);
}

const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT_PATH ?? "playwright-core");
const outDir = process.env.AUDIT_DIR ?? join(tmpdir(), "campusloop-audit");
mkdirSync(outDir, { recursive: true });

const WORKERS = 3;
const SIZES = [
  { name: "phone", width: 390, height: 844, isMobile: true },
  { name: "desktop", width: 1440, height: 900, isMobile: false },
];

/** Runs inside the page, so it can only use browser globals. */
function probe() {
  const viewport = document.documentElement.clientWidth;
  const visible = (el) => {
    const box = el.getBoundingClientRect();
    const style = getComputedStyle(el);
    return box.width > 1 && box.height > 1 && style.visibility !== "hidden" && style.opacity !== "0";
  };
  const label = (el) =>
    `${el.tagName.toLowerCase()} "${(el.getAttribute("aria-label") || el.innerText || "").trim().slice(0, 30)}"`;
  const parse = (color) => {
    const match = color.match(/^rgba?\(([^)]+)\)/);
    if (!match) return null;
    const parts = match[1].split(/[ ,/]+/).map(Number);
    return { rgb: parts.slice(0, 3), alpha: parts[3] ?? 1 };
  };
  const luminance = (rgb) => {
    const [r, g, b] = rgb.map((v) => (v / 255 <= 0.03928 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  /** The solid colour behind an element, or null when it cannot be known (image, gradient, transparency). */
  const backdrop = (start) => {
    for (let el = start; el; el = el.parentElement) {
      const style = getComputedStyle(el);
      const color = parse(style.backgroundColor);
      if (style.backgroundImage !== "none" || !color) return null;
      if (color.alpha === 1) return color.rgb;
      if (color.alpha > 0) return null;
    }
    return null;
  };
  const contrastProblem = (el) => {
    const hasText = [...el.childNodes].some((node) => node.nodeType === 3 && node.textContent.trim());
    if (!hasText || !visible(el) || el.closest("[disabled],[aria-hidden=true],[aria-disabled=true]")) return null;
    const style = getComputedStyle(el);
    const text = parse(style.color);
    const behind = backdrop(el);
    if (!text || !behind || text.alpha < 1) return null;
    const [light, dark] = [luminance(text.rgb), luminance(behind)].sort((a, b) => b - a);
    const ratio = (light + 0.05) / (dark + 0.05);
    const size = parseFloat(style.fontSize);
    const isLarge = size >= 24 || (size >= 18.6 && Number(style.fontWeight) >= 700);
    return ratio < (isLarge ? 3 : 4.5) ? `${label(el)} ${ratio.toFixed(2)}` : null;
  };

  const named = "img[alt]:not([alt='']),svg title,.sr-only";
  const controls = [...document.querySelectorAll("a[href],button,input,select,[role=button]")].filter(visible);
  const sideways = document.documentElement.scrollWidth - viewport;
  const findings = {
    sideways: sideways > 0 ? [`${sideways}px wider than the screen`] : [],
    unnamed: controls
      .filter(
        (el) =>
          !el.closest("[aria-hidden=true]") &&
          !el.getAttribute("aria-label") &&
          !el.getAttribute("aria-labelledby") &&
          !el.innerText?.trim() &&
          !el.title &&
          !el.labels?.length &&
          !el.querySelector(named),
      )
      .map((el) => el.outerHTML.slice(0, 110)),
    tiny: controls
      .filter((el) => el.tagName !== "INPUT" && getComputedStyle(el).display !== "inline")
      .filter((el) => el.getBoundingClientRect().height < 24)
      .map(label),
    brokenImages: [...document.images].filter((img) => img.complete && !img.naturalWidth && img.src).map((img) => img.src),
    lowContrast: [...document.querySelectorAll("p,span,a,button,h1,h2,h3,li,label")].map(contrastProblem).filter(Boolean),
    headings: document.querySelectorAll("h1").length === 1 ? [] : [`${document.querySelectorAll("h1").length} h1 elements`],
  };
  return Object.fromEntries(
    Object.entries(findings)
      .map(([key, list]) => [key, [...new Set(list)].slice(0, 5)])
      .filter(([, list]) => list.length > 0),
  );
}

async function audit(browser, path, size) {
  const context = await browser.newContext({
    viewport: { width: size.width, height: size.height },
    isMobile: size.isMobile,
    hasTouch: size.isMobile,
    colorScheme: scheme,
    reducedMotion: "reduce",
  });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message.slice(0, 200)));
  try {
    const response = await page.goto(new URL(path, base).href, { waitUntil: "domcontentloaded", timeout: 30_000 });
    const loading = () => !document.querySelector("[data-slot=skeleton],.animate-pulse");
    const settled = await page.waitForFunction(loading, null, { timeout: 20_000 }).then(
      () => true,
      () => false,
    );
    await page.waitForTimeout(900);
    const slug = path.replace(/[^a-z0-9]+/gi, "-").replace(/^-|-$/g, "") || "home";
    await page.screenshot({ path: join(outDir, `${slug}-${scheme}-${size.name}.png`) });
    const status = response?.status() ?? 0;
    const findings = await page.evaluate(probe);
    const isBroken = status >= 400 || errors.length > 0 || Boolean(findings.sideways);
    const report = { ...findings, ...(errors.length && { errors }), ...(!settled && { loading: "still showing placeholders after 20 s" }) };
    return { isBroken, line: `${isBroken ? "FAIL" : "ok  "} ${status} ${size.name} ${path} ${JSON.stringify(report)}` };
  } catch (error) {
    return { isBroken: true, line: `FAIL ${size.name} ${path} ${error.message.split("\n")[0]}` };
  } finally {
    await context.close();
  }
}

const browser = await chromium.launch({
  executablePath: process.env.CHROME_PATH,
  args: process.env.CHROME_ARGS?.split(" ") ?? [],
});
const jobs = paths.flatMap((path) => SIZES.map((size) => ({ path, size })));
const queue = jobs.values();
let broken = 0;
await Promise.all(
  Array.from({ length: WORKERS }, async () => {
    for (const { path, size } of queue) {
      const result = await audit(browser, path, size);
      if (result.isBroken) broken += 1;
      console.log(result.line);
    }
  }),
);
await browser.close();
console.log(`${jobs.length - broken} of ${jobs.length} fine. Screenshots: ${outDir}`);
process.exitCode = broken > 0 ? 1 : 0;

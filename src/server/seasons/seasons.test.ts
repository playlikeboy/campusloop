import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  SEASON_DECORATIONS,
  SEASON_METRICS,
  SEASON_TOKENS,
  SEASONS,
  type SeasonDefinition,
} from "@/config/seasons";
import { checkThemeContrast, contrastRatio, parseColor, resolveColor, type TokenMap } from "./contrast";
import { buildSeasonBootScript, buildSeasonCss } from "@/lib/seasons/css";
import {
  challengeProgress,
  daysLeft,
  daysLeftLabel,
  getActiveSeason,
  getNextSeason,
  istDateKey,
  parseSeasonSetting,
  seasonLengthDays,
  seasonProgress,
  seasonStatus,
  seasonWindow,
} from "@/lib/seasons";

/** IST wall-clock time as a Date. */
const ist = (date: string, time = "12:00") => new Date(`${date}T${time}:00+05:30`);

const base = { theme: { light: {}, dark: {} }, decoration: "none", emblem: () => null, copy: {}, challenges: [] };
const A = { ...base, id: "a", name: "A", tagline: "", startsAt: "2026-12-01", endsAt: "2027-01-05" } as unknown as SeasonDefinition;
const B = { ...base, id: "b", name: "B", tagline: "", startsAt: "2027-01-06", endsAt: "2027-02-16" } as unknown as SeasonDefinition;
const C = { ...base, id: "c", name: "C", tagline: "", startsAt: "2027-03-08", endsAt: "2027-03-28" } as unknown as SeasonDefinition;
const LIST = [A, B, C];

describe("getActiveSeason", () => {
  it("goes by India date when the setting is auto or missing", () => {
    expect(getActiveSeason(ist("2026-12-10"), "auto", LIST)?.id).toBe("a");
    expect(getActiveSeason(ist("2027-01-20"), undefined, LIST)?.id).toBe("b");
    expect(getActiveSeason(ist("2027-02-20"), null, LIST)).toBeNull();
  });

  it("starts and ends at midnight IST, last day included", () => {
    expect(getActiveSeason(ist("2026-11-30", "23:59"), "auto", LIST)).toBeNull();
    expect(getActiveSeason(ist("2026-12-01", "00:00"), "auto", LIST)?.id).toBe("a");
    expect(getActiveSeason(ist("2027-01-05", "23:59"), "auto", LIST)?.id).toBe("a");
    expect(getActiveSeason(ist("2027-01-06", "00:00"), "auto", LIST)?.id).toBe("b");
    // 19:00 UTC on 30 Nov is already 1 Dec in India.
    expect(getActiveSeason(new Date("2026-11-30T19:00:00Z"), "auto", LIST)?.id).toBe("a");
  });

  it("obeys the admin override", () => {
    expect(getActiveSeason(ist("2026-12-10"), "off", LIST)).toBeNull();
    expect(getActiveSeason(ist("2026-12-10"), "c", LIST)?.id).toBe("c");
    expect(getActiveSeason(ist("2027-02-20"), "b", LIST)?.id).toBe("b");
  });

  it("falls back to the date for an unknown id", () => {
    expect(getActiveSeason(ist("2026-12-10"), "gone", LIST)?.id).toBe("a");
    expect(getActiveSeason(ist("2027-02-20"), "gone", LIST)).toBeNull();
  });

  it("accepts a timestamp", () => {
    expect(getActiveSeason(ist("2026-12-10").getTime(), "auto", LIST)?.id).toBe("a");
  });
});

describe("seasonProgress", () => {
  it("is 0 before, 1 after and linear in between", () => {
    expect(seasonProgress(A, ist("2026-11-01"))).toBe(0);
    expect(seasonProgress(A, ist("2027-02-01"))).toBe(1);
    expect(seasonProgress(A, ist("2026-12-01", "00:00"))).toBe(0);
    // 36 days long: noon on day 18.5 is the middle.
    expect(seasonProgress(A, ist("2026-12-19", "00:00"))).toBeCloseTo(0.5, 5);
  });
});

describe("daysLeft", () => {
  it("counts today, is 1 on the last day and 0 after", () => {
    expect(daysLeft(A, ist("2027-01-05", "08:00"))).toBe(1);
    expect(daysLeft(A, ist("2027-01-04", "23:59"))).toBe(2);
    expect(daysLeft(A, ist("2027-01-06", "00:00"))).toBe(0);
    expect(daysLeft(A, ist("2026-12-01", "00:00"))).toBe(36);
  });

  it("is the full length before the season starts", () => {
    expect(daysLeft(A, ist("2026-10-01"))).toBe(36);
    expect(seasonLengthDays(A)).toBe(36);
  });

  it("has a plain label", () => {
    expect(daysLeftLabel(A, ist("2026-12-25"))).toBe("12 days left");
    expect(daysLeftLabel(A, ist("2027-01-05"))).toBe("Last day");
    expect(daysLeftLabel(A, ist("2027-01-09"))).toBe("Ended");
  });
});

describe("other helpers", () => {
  it("parses the stored setting", () => {
    expect(parseSeasonSetting(null, LIST)).toBe("auto");
    expect(parseSeasonSetting("", LIST)).toBe("auto");
    expect(parseSeasonSetting("auto", LIST)).toBe("auto");
    expect(parseSeasonSetting("off", LIST)).toBe("off");
    expect(parseSeasonSetting(" b ", LIST)).toBe("b");
    expect(parseSeasonSetting("nope", LIST)).toBe("auto");
  });

  it("finds the next season on the calendar", () => {
    expect(getNextSeason(ist("2026-11-30"), null, LIST)?.id).toBe("a");
    expect(getNextSeason(ist("2026-12-10"), "a", LIST)?.id).toBe("b");
    expect(getNextSeason(ist("2027-03-10"), "c", LIST)).toBeNull();
    // A season forced early: next is the one after it, not itself.
    expect(getNextSeason(ist("2026-11-30"), "b", LIST)?.id).toBe("c");
  });

  it("reports status and India date keys", () => {
    expect(seasonStatus(A, ist("2026-11-30"))).toBe("upcoming");
    expect(seasonStatus(A, ist("2026-12-01"))).toBe("live");
    expect(seasonStatus(A, ist("2027-01-06"))).toBe("ended");
    expect(istDateKey(new Date("2026-11-30T19:00:00Z"))).toBe("2026-12-01");
  });

  it("turns counts into capped challenge progress", () => {
    const season = {
      challenges: [
        { id: "x", title: "", description: "", metric: "posts", target: 3, href: "/" },
        { id: "y", title: "", description: "", metric: "comments", target: 10, href: "/" },
      ],
    } as Pick<SeasonDefinition, "challenges">;
    expect(challengeProgress(season, { posts: 7 })).toEqual([
      { id: "x", count: 3, target: 3, done: true, ratio: 1 },
      { id: "y", count: 0, target: 10, done: false, ratio: 0 },
    ]);
  });
});

describe("contrast helpers", () => {
  it("parses colours and follows token references", () => {
    expect(parseColor("rgb(255 255 255)")).toEqual([255, 255, 255]);
    expect(parseColor("rgb(1, 2, 3)")).toEqual([1, 2, 3]);
    expect(parseColor("#fff")).toEqual([255, 255, 255]);
    expect(parseColor("#0d0a17")).toEqual([13, 10, 23]);
    expect(parseColor("red")).toBeNull();
    expect(resolveColor("var(--a)", { "--a": "var(--b)", "--b": "#000" })).toEqual([0, 0, 0]);
    expect(resolveColor("var(--missing)", {})).toBeNull();
  });

  it("matches the WCAG reference values", () => {
    expect(contrastRatio([0, 0, 0], [255, 255, 255])).toBeCloseTo(21, 5);
    expect(contrastRatio([255, 255, 255], [255, 255, 255])).toBeCloseTo(1, 5);
    // #767676 on white is the classic 4.54:1.
    expect(contrastRatio([118, 118, 118], [255, 255, 255])).toBeCloseTo(4.54, 2);
  });
});

// --- The real registry ------------------------------------------------------

/** Reads `--token: value` pairs from one CSS block (the text between a selector's braces). */
function readBlock(css: string, selector: RegExp): TokenMap {
  const out: TokenMap = {};
  for (const block of css.matchAll(new RegExp(`${selector.source}\\s*\\{([^}]*)\\}`, "g"))) {
    for (const decl of block[1].matchAll(/(--[a-z0-9-]+)\s*:\s*([^;]+);/gi)) out[decl[1]] = decl[2].trim();
  }
  return out;
}

const tokensCss = readFileSync(join(process.cwd(), "src/ui/styles/tokens.css"), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
const globalsCss = readFileSync(join(process.cwd(), "src/app/globals.css"), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
// Season-only token defaults live in the marked block at the end of globals.css.
const seasonDefaults = readBlock(globalsCss.slice(globalsCss.lastIndexOf("--season-accent:") - 400), /:root/);
const lightBase: TokenMap = { ...readBlock(tokensCss, /(?:^|\n):root/), ...seasonDefaults };
const darkBase: TokenMap = { ...lightBase, ...readBlock(tokensCss, /(?:^|\n)\.dark/) };

describe("design tokens (sanity for the checks below)", () => {
  it("reads the base tokens", () => {
    expect(resolveColor(lightBase["--bg"], lightBase)).toEqual([255, 255, 255]);
    expect(resolveColor(darkBase["--bg"], darkBase)).toEqual([13, 10, 23]);
  });

  it("the standard theme passes every pair in light and dark", () => {
    expect(checkThemeContrast(lightBase)).toEqual([]);
    expect(checkThemeContrast(darkBase)).toEqual([]);
  });

  it("every season token exists as a base token or a season default", () => {
    for (const token of SEASON_TOKENS) expect(lightBase[token], token).toBeTruthy();
  });
});

describe("season registry", () => {
  it("has unique, safe ids and at least four seasons", () => {
    expect(SEASONS.length).toBeGreaterThanOrEqual(4);
    const ids = SEASONS.map((s) => s.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const id of ids) {
      expect(id).toMatch(/^[a-z0-9-]+$/);
      expect(["auto", "off"]).not.toContain(id);
    }
  });

  it("has valid India dates that do not overlap", () => {
    const sorted = [...SEASONS].sort((a, b) => seasonWindow(a).start - seasonWindow(b).start);
    sorted.forEach((s, i) => {
      expect(s.startsAt, s.id).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect(s.endsAt, s.id).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      const { start, end } = seasonWindow(s);
      expect(Number.isFinite(start) && Number.isFinite(end), s.id).toBe(true);
      expect(end, s.id).toBeGreaterThan(start);
      if (i > 0) expect(start, `${s.id} overlaps ${sorted[i - 1].id}`).toBeGreaterThanOrEqual(seasonWindow(sorted[i - 1]).end);
    });
  });

  it("runs winter from 1 Dec 2026 to 5 Jan 2027, then the city season for about six weeks", () => {
    expect(getActiveSeason(ist("2026-12-01", "00:00"))?.id).toBe("winter-lights");
    expect(getActiveSeason(ist("2027-01-05", "23:59"))?.id).toBe("winter-lights");
    expect(getActiveSeason(ist("2027-01-06", "00:00"))?.id).toBe("neon-nights");
    expect(seasonLengthDays(SEASONS.find((s) => s.id === "neon-nights")!)).toBe(42);
  });

  it.each(SEASONS.map((s) => [s.id, s] as const))("%s: entry is complete", (_id, s) => {
    expect(s.name.trim()).not.toBe("");
    expect(s.tagline.trim()).not.toBe("");
    expect(SEASON_DECORATIONS).toContain(s.decoration);
    expect(s.emblem).toBeTruthy();
    for (const line of Object.values(s.copy)) expect(String(line).trim()).not.toBe("");
    expect(s.challenges.length).toBeGreaterThanOrEqual(5);
    expect(s.challenges.length).toBeLessThanOrEqual(8);
    const ids = s.challenges.map((c) => c.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const c of s.challenges) {
      expect(SEASON_METRICS, `${s.id}/${c.id}`).toContain(c.metric);
      expect(Number.isInteger(c.target) && c.target > 0, `${s.id}/${c.id}`).toBe(true);
      expect(c.href.startsWith("/"), `${s.id}/${c.id}`).toBe(true);
      expect(c.title.trim()).not.toBe("");
      expect(c.description.trim()).not.toBe("");
    }
  });

  it.each(SEASONS.map((s) => [s.id, s] as const))("%s: theme only uses known tokens and safe values", (_id, s) => {
    for (const mode of ["light", "dark"] as const) {
      const base = mode === "light" ? lightBase : darkBase;
      for (const [token, value] of Object.entries(s.theme[mode])) {
        expect(SEASON_TOKENS, `${s.id} ${mode} ${token}`).toContain(token);
        expect(resolveColor(value, base), `${s.id} ${mode} ${token}: ${value}`).not.toBeNull();
      }
    }
  });

  it.each(SEASONS.map((s) => [s.id, s] as const))("%s: text contrast is WCAG AA in light and dark", (_id, s) => {
    expect(checkThemeContrast(lightBase, s.theme.light as TokenMap), `${s.id} light`).toEqual([]);
    expect(checkThemeContrast(darkBase, s.theme.dark as TokenMap), `${s.id} dark`).toEqual([]);
  });

  it("a bad entry fails the contrast check", () => {
    const bad = checkThemeContrast(lightBase, { "--brand": "rgb(255 230 120)", "--brand-fg": "var(--n-0)" });
    expect(bad.some((f) => f.fg === "--brand-fg" && f.bg === "--brand")).toBe(true);
  });
});

describe("generated CSS and boot script", () => {
  const css = buildSeasonCss();

  it("writes a light and a dark rule per season, scoped to the app chrome", () => {
    for (const s of SEASONS) {
      expect(css).toContain(`html[data-season="${s.id}"]:has([data-season-scope]){`);
      expect(css).toContain(`html.dark[data-season="${s.id}"]:has([data-season-scope]){`);
      expect(css).toContain(`html[data-season="${s.id}"]:has([data-season-scope]) .dark{`);
    }
    expect(css).toContain("--brand:rgb(29 95 214)");
  });

  it("drops anything that is not a plain colour or token reference", () => {
    const evil = {
      ...A,
      theme: { light: { "--brand": "red;}</style><script>alert(1)</script>" }, dark: { "--brand": "rgb(1 2 3)" } },
    } as unknown as SeasonDefinition;
    const out = buildSeasonCss([evil]);
    expect(out).not.toContain("script");
    expect(out).toContain("--brand:rgb(1 2 3)");
  });

  it("embeds the schedule and the admin setting in the boot script", () => {
    const auto = buildSeasonBootScript("auto");
    expect(auto).toContain('"winter-lights"');
    expect(auto).toContain(String(seasonWindow(SEASONS[0]).start));
    expect(auto).toContain('m="auto"');
    expect(auto).not.toContain("URLSearchParams");
    expect(buildSeasonBootScript("off")).toContain('m="off"');
    expect(buildSeasonBootScript("neon-nights")).toContain('m="neon-nights"');
    expect(buildSeasonBootScript("unknown")).toContain('m="auto"');
    expect(buildSeasonBootScript("auto", { allowQueryPreview: true })).toContain("URLSearchParams");
  });

  it("the boot script picks the season by date, obeys previews and local switches", () => {
    const run = (script: string, now: number, storage: Record<string, string> = {}, search = "") => {
      const attrs: Record<string, string> = { "data-season": "stale" };
      const document = {
        documentElement: {
          setAttribute: (k: string, v: string) => void (attrs[k] = v),
          removeAttribute: (k: string) => void delete attrs[k],
        },
      };
      const localStorage = { getItem: (k: string) => storage[k] ?? null };
      const FakeDate = { now: () => now };
      new Function("document", "localStorage", "location", "Date", script)(document, localStorage, { search }, FakeDate);
      return attrs;
    };
    const dec = ist("2026-12-10").getTime();
    const gap = ist("2027-02-20").getTime();
    expect(run(buildSeasonBootScript("auto"), dec)["data-season"]).toBe("winter-lights");
    expect(run(buildSeasonBootScript("auto"), gap)["data-season"]).toBeUndefined();
    expect(run(buildSeasonBootScript("off"), dec)["data-season"]).toBeUndefined();
    expect(run(buildSeasonBootScript("neon-nights"), dec)["data-season"]).toBe("neon-nights");
    expect(run(buildSeasonBootScript("auto"), dec, { cl_season_preview: "grind-mode" })["data-season"]).toBe("grind-mode");
    expect(run(buildSeasonBootScript("auto"), dec, { cl_season_preview: "off" })["data-season"]).toBeUndefined();
    expect(run(buildSeasonBootScript("auto"), dec, { cl_season_preview: "nope" })["data-season"]).toBe("winter-lights");
    // ?season= is ignored unless the layout allows it (development).
    expect(run(buildSeasonBootScript("auto"), dec, {}, "?season=neon-nights")["data-season"]).toBe("winter-lights");
    expect(
      run(buildSeasonBootScript("auto", { allowQueryPreview: true }), dec, {}, "?season=neon-nights")["data-season"]
    ).toBe("neon-nights");
    const local = run(buildSeasonBootScript("auto"), dec, { cl_season_fx: "off", "cl_season_banner_winter-lights": "1" });
    expect(local["data-season-fx"]).toBe("off");
    expect(local["data-season-banner"]).toBe("off");
  });
});

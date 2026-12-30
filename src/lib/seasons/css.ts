/**
 * Builds the season theme CSS and the tiny boot script from the registry.
 * Both are rendered once by the root layout. Pure and client-safe.
 */
import { SEASON_STORAGE, SEASON_TOKENS, SEASONS, type SeasonDefinition, type SeasonTheme } from "@/config/seasons";
import { type SeasonSetting, seasonWindow } from "@/lib/seasons";

/**
 * The marker the app chrome renders (src/features/seasons/components/season-decoration.tsx).
 * Season colours only apply on pages that have it, so marketing, sign-in and
 * admin pages keep the standard brand colours.
 */
export const SEASON_SCOPE_ATTR = "data-season-scope";

const SAFE_VALUE = /^(?:rgb\(\s*\d{1,3}[\s,]+\d{1,3}[\s,]+\d{1,3}\s*\)|var\(--[a-z0-9-]+\))$/i;
const SAFE_ID = /^[a-z0-9-]+$/;

function declarations(theme: SeasonTheme): string {
  const out: string[] = [];
  for (const token of SEASON_TOKENS) {
    const value = theme[token];
    // Values land in a <style> tag: only plain colours and token references get through.
    if (value && SAFE_VALUE.test(value.trim())) out.push(`${token}:${value.trim()}`);
  }
  return out.join(";");
}

/**
 * One light and one dark rule per season. The dark rule uses the same `.dark`
 * class on <html> that src/ui/styles/tokens.css uses, with higher specificity
 * than both `:root` and `.dark`. The last rule covers a `.dark` block inside a
 * light page (a confession sheet, the story composer), which would otherwise
 * fall back to the standard brand colours.
 */
export function buildSeasonCss(seasons: SeasonDefinition[] = SEASONS): string {
  const scope = `:has([${SEASON_SCOPE_ATTR}])`;
  return seasons
    .filter((s) => SAFE_ID.test(s.id))
    .map((s) => {
      const light = declarations(s.theme.light);
      const dark = declarations(s.theme.dark);
      return (
        `html[data-season="${s.id}"]${scope}{${light}}` +
        `html.dark[data-season="${s.id}"]${scope}{${dark}}` +
        `html[data-season="${s.id}"]${scope} .dark{${dark}}`
      );
    })
    .join("\n");
}

/**
 * Runs in <head> before first paint. It sets, on <html>:
 * - `data-season`: by date when the admin setting is "auto" (keeps cached pages
 *   right when a season starts), else the server's choice. A preview wins:
 *   localStorage (set from /admin/seasons) or, when `allowQueryPreview`, `?season=`.
 * - `data-season-fx="off"` when the visitor turned seasonal effects off.
 * - `data-season-banner="off"` when they dismissed this season's feed banner.
 * Doing it here means no flash and no layout shift after hydration.
 */
export function buildSeasonBootScript(
  setting: SeasonSetting,
  { allowQueryPreview = false, seasons = SEASONS }: { allowQueryPreview?: boolean; seasons?: SeasonDefinition[] } = {}
): string {
  const windows = seasons
    .filter((s) => SAFE_ID.test(s.id))
    .map((s) => {
      const { start, end } = seasonWindow(s);
      return [s.id, start, end];
    });
  const mode = setting === "off" || setting === "auto" || windows.some((w) => w[0] === setting) ? setting : "auto";
  return (
    `(function(){try{var d=document.documentElement,S=${JSON.stringify(windows)},m=${JSON.stringify(mode)},id="",i,p=null;` +
    `try{var a=localStorage.getItem(${JSON.stringify(SEASON_STORAGE.admin)});if(a==="off"||a==="auto"){m=a}else if(a){for(i=0;i<S.length;i++){if(S[i][0]===a)m=a}}}catch(_){}` +
    `if(m==="auto"){var n=Date.now();for(i=0;i<S.length;i++){if(n>=S[i][1]&&n<S[i][2]){id=S[i][0];break}}}else if(m!=="off"){id=m}` +
    `try{p=localStorage.getItem(${JSON.stringify(SEASON_STORAGE.preview)})}catch(_){}` +
    (allowQueryPreview ? `var q=new URLSearchParams(location.search).get("season");if(q)p=q;` : "") +
    `if(p==="off"){id=""}else if(p){for(i=0;i<S.length;i++){if(S[i][0]===p)id=p}}` +
    `if(id){d.setAttribute("data-season",id)}else{d.removeAttribute("data-season")}` +
    `try{if(localStorage.getItem(${JSON.stringify(SEASON_STORAGE.effects)})==="off")d.setAttribute("data-season-fx","off");` +
    `if(id&&localStorage.getItem(${JSON.stringify(SEASON_STORAGE.bannerPrefix)}+id)==="1")d.setAttribute("data-season-banner","off")}catch(_){}` +
    `}catch(_){}})();`
  );
}

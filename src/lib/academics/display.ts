/**
 * Display clean-up for academic resource text. Imported PYQs carry an empty
 * "()" where the source had no course code, e.g. "Chemistry ()" or
 * "Real Analysis () (MA401) — Monsoon 2022". The stored data is left as is;
 * this runs where the text is rendered.
 */
export function stripEmptyParens(text: string | null | undefined): string {
  if (!text) return "";
  return text
    .replace(/\s*\(\s*\)/g, "")
    .replace(/\s{2,}/g, " ")
    .trim();
}

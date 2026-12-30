/**
 * Shared parts of the 1080x1920 images people post to their stories: design
 * tokens, line wrapping, and sharing the finished file. Browser only.
 */

export const STORY_WIDTH = 1080;
export const STORY_HEIGHT = 1920;

/** A design token's current value, so images follow the theme the member is using. */
export function token(name: string, fallbackVar: string): string {
  const styles = getComputedStyle(document.documentElement);
  return styles.getPropertyValue(name).trim() || styles.getPropertyValue(fallbackVar).trim();
}

/** The app's display typeface as a canvas font family. */
export function displayFont(): string {
  return getComputedStyle(document.body).getPropertyValue("--font-display").trim() || "sans-serif";
}

type TextMeasurer = Pick<CanvasRenderingContext2D, "measureText">;

/** Splits a word that is wider than a whole line, such as a sentence in Japanese or a long link. */
function splitLongWord(ctx: TextMeasurer, word: string, maxWidth: number): string[] {
  if (ctx.measureText(word).width <= maxWidth) return [word];
  const pieces: string[] = [];
  let piece = "";
  for (const char of word) {
    if (piece && ctx.measureText(piece + char).width > maxWidth) {
      pieces.push(piece);
      piece = char;
    } else {
      piece += char;
    }
  }
  if (piece) pieces.push(piece);
  return pieces;
}

/** Wraps text to a width in the context's current font. Text past `maxLines` ends in an ellipsis. */
export function wrapText(
  ctx: TextMeasurer,
  text: string,
  maxWidth: number,
  maxLines = Number.POSITIVE_INFINITY
): string[] {
  const lines: string[] = [];
  for (const paragraph of text.split("\n")) {
    let line = "";
    for (const word of paragraph.split(/\s+/).filter(Boolean)) {
      for (const [index, piece] of splitLongWord(ctx, word, maxWidth).entries()) {
        const next = line && index === 0 ? `${line} ${piece}` : `${line}${piece}`;
        if (line && ctx.measureText(next).width > maxWidth) {
          lines.push(line);
          line = piece;
        } else {
          line = next;
        }
      }
    }
    if (line) lines.push(line);
  }
  if (lines.length <= maxLines) return lines;

  const kept = lines.slice(0, maxLines);
  let last = kept[maxLines - 1];
  while (last && ctx.measureText(`${last}…`).width > maxWidth) last = Array.from(last).slice(0, -1).join("");
  kept[maxLines - 1] = `${last.trimEnd()}…`;
  return kept;
}

export function createStoryCanvas(): { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D } | null {
  const canvas = document.createElement("canvas");
  canvas.width = STORY_WIDTH;
  canvas.height = STORY_HEIGHT;
  const ctx = canvas.getContext("2d");
  return ctx ? { canvas, ctx } : null;
}

export function canvasToPng(canvas: HTMLCanvasElement): Promise<Blob | null> {
  return new Promise((resolve) => canvas.toBlob((blob) => resolve(blob), "image/png"));
}

/**
 * Opens the phone's share sheet with the image, or saves it where files cannot
 * be shared. Closing the share sheet is a choice, not an error.
 */
export async function shareStoryImage(blob: Blob, filename: string): Promise<"shared" | "saved" | "cancelled"> {
  const file = new File([blob], filename, { type: "image/png" });
  if (typeof navigator.canShare === "function" && navigator.canShare({ files: [file] })) {
    try {
      await navigator.share({ files: [file] });
      return "shared";
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") return "cancelled";
      // The browser refused, for example because drawing outlasted the tap. Save the file instead.
    }
  }
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  return "saved";
}

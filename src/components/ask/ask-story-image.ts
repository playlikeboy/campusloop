/**
 * 1080x1920 story images for anonymous ask links, drawn with the live design
 * tokens (same look as the invite story in components/invite/story-image.ts).
 */

const W = 1080;
const H = 1920;

function token(name: string, fallbackVar: string): string {
  const styles = getComputedStyle(document.documentElement);
  return styles.getPropertyValue(name).trim() || styles.getPropertyValue(fallbackVar).trim();
}

function wrap(ctx: CanvasRenderingContext2D, text: string, maxWidth: number, maxLines: number): string[] {
  const lines: string[] = [];
  for (const paragraph of text.split("\n")) {
    let line = "";
    for (const word of paragraph.split(" ")) {
      const next = line ? `${line} ${word}` : word;
      if (ctx.measureText(next).width > maxWidth && line) {
        lines.push(line);
        line = word;
      } else {
        line = next;
      }
    }
    lines.push(line);
  }
  if (lines.length <= maxLines) return lines;
  const cut = lines.slice(0, maxLines);
  cut[maxLines - 1] = `${cut[maxLines - 1].replace(/\s+\S*$/, "")}...`;
  return cut;
}

function palette() {
  return {
    field: token("--color-story-field", "--color-brand"),
    fieldFg: token("--color-story-field-fg", "--color-brand-fg"),
    fieldMuted: token("--color-story-field-muted", "--color-brand-subtle"),
    sticker: token("--color-sticker", "--color-surface"),
    stickerFg: token("--color-sticker-fg", "--color-fg"),
    header: token("--color-sticker-header", "--color-brand"),
    headerFg: token("--color-sticker-header-fg", "--color-brand-fg"),
    muted: token("--color-fg-muted", "--color-fg"),
    surfaceMuted: token("--color-surface-muted", "--color-surface"),
    display: getComputedStyle(document.body).getPropertyValue("--font-display").trim() || "sans-serif",
  };
}

function setup() {
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d");
  return { canvas, ctx };
}

function toBlob(canvas: HTMLCanvasElement): Promise<Blob | null> {
  return new Promise((resolve) => canvas.toBlob((b) => resolve(b), "image/png"));
}

function footer(ctx: CanvasRenderingContext2D, p: ReturnType<typeof palette>, displayUrl: string) {
  ctx.textAlign = "center";
  ctx.fillStyle = p.fieldMuted;
  ctx.font = `600 40px ${p.display}`;
  ctx.fillText("Send me one, I won't know it's you", W / 2, 1640);
  ctx.fillStyle = p.fieldFg;
  ctx.font = `800 52px ${p.display}`;
  ctx.fillText(displayUrl, W / 2, 1720);
  ctx.textAlign = "left";
}

/** The "share your link" story: the prompt on a sticker card, an empty reply box and the link. */
export async function buildAskLinkStoryImage({
  name,
  promptText,
  displayUrl,
}: {
  name: string;
  promptText: string;
  displayUrl: string;
}): Promise<Blob | null> {
  const { canvas, ctx } = setup();
  if (!ctx) return null;
  const p = palette();

  ctx.fillStyle = p.field;
  ctx.fillRect(0, 0, W, H);

  ctx.save();
  ctx.translate(W / 2, 820);
  ctx.rotate(-0.03);
  const cardW = 900;
  ctx.font = `800 76px ${p.display}`;
  const lines = wrap(ctx, promptText, cardW - 120, 3);
  const headerH = 120 + lines.length * 88;
  const cardH = headerH + 300;
  const top = -cardH / 2;

  ctx.fillStyle = p.sticker;
  ctx.beginPath();
  ctx.roundRect(-cardW / 2, top, cardW, cardH, 48);
  ctx.fill();

  ctx.save();
  ctx.beginPath();
  ctx.roundRect(-cardW / 2, top, cardW, headerH, [48, 48, 0, 0]);
  ctx.clip();
  ctx.fillStyle = p.header;
  ctx.fillRect(-cardW / 2, top, cardW, headerH);
  ctx.restore();

  ctx.fillStyle = p.headerFg;
  ctx.font = `600 40px ${p.display}`;
  ctx.fillText(name, -cardW / 2 + 60, top + 80);
  ctx.font = `800 76px ${p.display}`;
  lines.forEach((line, i) => ctx.fillText(line, -cardW / 2 + 60, top + 170 + i * 88));

  // The empty answer box people tap through to fill.
  ctx.fillStyle = p.surfaceMuted;
  ctx.beginPath();
  ctx.roundRect(-cardW / 2 + 50, top + headerH + 50, cardW - 100, 200, 32);
  ctx.fill();
  ctx.fillStyle = p.muted;
  ctx.font = `500 44px ${p.display}`;
  ctx.fillText("Tap the link to write here...", -cardW / 2 + 90, top + headerH + 165);
  ctx.restore();

  footer(ctx, p, displayUrl);
  return toBlob(canvas);
}

/** The answer card: the anonymous question on a sticker and the owner's reply under it. */
export async function buildAskAnswerImage({
  question,
  answer,
  displayUrl,
}: {
  question: string;
  answer: string;
  displayUrl: string;
}): Promise<Blob | null> {
  const { canvas, ctx } = setup();
  if (!ctx) return null;
  const p = palette();

  ctx.fillStyle = p.field;
  ctx.fillRect(0, 0, W, H);

  const cardW = 900;
  const left = (W - cardW) / 2;
  ctx.font = `700 60px ${p.display}`;
  const qLines = wrap(ctx, question, cardW - 120, 6);
  const headerH = 130 + qLines.length * 74;
  const top = 260;

  ctx.fillStyle = p.sticker;
  ctx.beginPath();
  ctx.roundRect(left, top, cardW, headerH, 48);
  ctx.fill();

  ctx.fillStyle = p.header;
  ctx.font = `700 34px ${p.display}`;
  ctx.fillText("ANONYMOUS MESSAGE", left + 60, top + 80);
  ctx.fillStyle = p.stickerFg;
  ctx.font = `700 60px ${p.display}`;
  qLines.forEach((line, i) => ctx.fillText(line, left + 60, top + 160 + i * 74));

  ctx.fillStyle = p.fieldFg;
  ctx.font = `800 66px ${p.display}`;
  const aLines = wrap(ctx, answer, cardW - 40, 8);
  const answerTop = top + headerH + 140;
  aLines.forEach((line, i) => ctx.fillText(line, left + 20, answerTop + i * 84));

  footer(ctx, p, displayUrl);
  return toBlob(canvas);
}

/** Shares an image file through the system sheet, or downloads it when files can't be shared. */
export async function shareOrDownloadImage(blob: Blob, filename: string, text?: string): Promise<"shared" | "downloaded"> {
  const file = new File([blob], filename, { type: "image/png" });
  if (typeof navigator.canShare === "function" && navigator.canShare({ files: [file] })) {
    await navigator.share({ files: [file], ...(text ? { text } : {}) });
    return "shared";
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  return "downloaded";
}

import { canvasToPng, createStoryCanvas, displayFont, token, wrapText } from "./story-canvas";

/**
 * Draws a 1080x1920 invite card for an Instagram story, using the live design
 * tokens so the image matches the app in both themes' brand colours.
 */
export async function buildInviteStoryImage({
  name,
  college,
  link,
}: {
  name: string;
  college: string | null;
  link: string;
}): Promise<Blob | null> {
  const story = createStoryCanvas();
  if (!story) return null;
  const { canvas, ctx } = story;

  const field = token("--color-story-field", "--color-brand");
  const fieldFg = token("--color-story-field-fg", "--color-brand-fg");
  const sticker = token("--color-sticker", "--color-surface");
  const stickerFg = token("--color-sticker-fg", "--color-fg");
  const brandText = token("--color-brand-text", "--color-brand");
  const display = displayFont();

  ctx.fillStyle = field;
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  ctx.fillStyle = fieldFg;
  ctx.font = `800 120px ${display}`;
  const headline = college ? `${college} is on CampusLoop` : "Your college is on CampusLoop";
  let y = 420;
  for (const line of wrapText(ctx, headline, 900)) {
    ctx.fillText(line, 90, y);
    y += 128;
  }

  // The tilted white sticker with the ask.
  ctx.save();
  ctx.translate(540, y + 260);
  ctx.rotate(-0.05);
  ctx.fillStyle = sticker;
  ctx.beginPath();
  ctx.roundRect(-450, -170, 900, 340, 44);
  ctx.fill();
  ctx.fillStyle = brandText;
  ctx.font = `800 76px ${display}`;
  ctx.textAlign = "center";
  ctx.fillText(`Join ${name.split(" ")[0]}`, 0, -30);
  ctx.fillStyle = stickerFg;
  ctx.font = `600 46px ${display}`;
  ctx.fillText("Students only. +50 Loop Points", 0, 60);
  ctx.restore();

  ctx.fillStyle = fieldFg;
  ctx.font = `600 44px ${display}`;
  ctx.textAlign = "center";
  ctx.fillText(link.replace(/^https?:\/\//, ""), 540, 1700);

  return canvasToPng(canvas);
}

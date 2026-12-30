/**
 * Draws a poll's result as a 1080x1920 story image. Loaded only when someone
 * presses "Share result", so the feed does not carry the drawing code.
 *
 * It never shows who wrote the poll or how the sharer voted: a writer may be
 * anonymous, and a vote is private.
 */
import {
  canvasToPng,
  createStoryCanvas,
  displayFont,
  STORY_HEIGHT,
  STORY_WIDTH,
  shareStoryImage,
  token,
  wrapText,
} from "@/features/invite/lib/story-canvas";
import { getDisplayContent } from "@/lib/content/post-display";
import { type PollTally, pollPercent, pollTotal } from "@/lib/polls/result";
import { pollHeadline } from "@/lib/polls/result-headline";
import { richTextToPlain } from "@/lib/content/rich-text-blocks";
import { absoluteUrl } from "@/lib/seo/constants";
import { getCollegeShortName } from "@/lib/utils";

const MARGIN = 90;
const CONTENT_WIDTH = STORY_WIDTH - MARGIN * 2;
/** Instagram covers the top and bottom of a story with its own controls. */
const SAFE_TOP = 240;
const SAFE_BOTTOM = 1620;
const LINK_Y = 1716;

const CARD_PADDING = 56;
const ROW_GAP = 18;
const ROW_PADDING = 32;
const ROW_LINE_HEIGHT = 46;
/** More options than this get one line each, so six of them still fit. */
const MAX_TWO_LINE_OPTIONS = 4;

/** The parts of a feed post the image needs. The author is left out on purpose. */
export interface PollResultPost {
  id: string;
  body: string;
  title?: string | null;
  scope?: string | null;
  institution?: { name?: string | null } | null;
}

export interface PollResultImage {
  question: string;
  options: PollTally[];
  /** Short college name for a poll that ran at one college, else null. */
  college: string | null;
  /** Full link to the poll. */
  link: string;
}

/** What the image says about a poll, from the post on screen. */
export function pollResultContent(post: PollResultPost, options: PollTally[]): PollResultImage {
  const question = richTextToPlain(getDisplayContent({ body: post.body }));
  return {
    question: question || post.title?.trim() || "Campus poll",
    options,
    college: post.scope === "CAMPUS" ? getCollegeShortName(post.institution) || null : null,
    link: absoluteUrl(`/post/${post.id}`),
  };
}

/** Largest size in `sizes` at which the text fits `maxLines`; the smallest one cuts it with an ellipsis. */
function fitLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  { weight, sizes, maxLines, maxWidth }: { weight: number; sizes: number[]; maxLines: number; maxWidth: number }
): { lines: string[]; size: number } {
  const font = displayFont();
  for (const size of sizes) {
    ctx.font = `${weight} ${size}px ${font}`;
    const lines = wrapText(ctx, text, maxWidth);
    if (lines.length <= maxLines) return { lines, size };
  }
  return { lines: wrapText(ctx, text, maxWidth, maxLines), size: sizes[sizes.length - 1] };
}

export async function buildPollResultImage({
  question,
  options,
  college,
  link,
}: PollResultImage): Promise<Blob | null> {
  const story = createStoryCanvas();
  if (!story) return null;
  const { canvas, ctx } = story;
  const font = displayFont();
  const total = pollTotal(options);
  const mostVotes = Math.max(...options.map((option) => option.votes));

  const field = token("--color-story-field", "--color-brand");
  const fieldFg = token("--color-story-field-fg", "--color-brand-fg");
  const fieldMuted = token("--color-story-field-muted", "--color-brand-subtle");
  const sticker = token("--color-sticker", "--color-surface");
  const stickerFg = token("--color-sticker-fg", "--color-fg");
  const muted = token("--color-fg-muted", "--color-fg");
  const track = token("--color-poll-track", "--color-surface-muted");
  const fill = token("--color-poll-fill", "--color-brand-subtle");
  const fillLeader = token("--color-poll-fill-chosen", "--color-brand-subtle");

  // Measure everything first, so the block can sit in the middle of the safe area.
  const cardInner = CONTENT_WIDTH - CARD_PADDING * 2;
  const headline = fitLines(ctx, pollHeadline(options) ?? "Poll result", {
    weight: 800,
    sizes: [112, 96, 80, 68],
    maxLines: 3,
    maxWidth: CONTENT_WIDTH,
  });
  const headlineLine = Math.round(headline.size * 1.08);
  const asked = fitLines(ctx, question, {
    weight: 700,
    sizes: [56, 48, 42],
    maxLines: options.length > MAX_TWO_LINE_OPTIONS ? 3 : 4,
    maxWidth: cardInner,
  });
  const askedLine = Math.round(asked.size * 1.2);

  ctx.font = `800 42px ${font}`;
  const percentWidth = ctx.measureText("100%").width;
  ctx.font = `600 38px ${font}`;
  const rows = options.map((option) => {
    const lines = wrapText(
      ctx,
      option.label,
      cardInner - ROW_PADDING * 3 - percentWidth,
      options.length > MAX_TWO_LINE_OPTIONS ? 1 : 2
    );
    return { ...option, lines, height: lines.length * ROW_LINE_HEIGHT + 48 };
  });
  const rowsHeight = rows.reduce((sum, row) => sum + row.height, 0) + ROW_GAP * (rows.length - 1);
  const cardHeight = CARD_PADDING + asked.lines.length * askedLine + 32 + rowsHeight + 84 + CARD_PADDING / 2;
  const blockHeight = 64 + headline.lines.length * headlineLine + 48 + cardHeight;

  ctx.fillStyle = field;
  ctx.fillRect(0, 0, STORY_WIDTH, STORY_HEIGHT);

  let y = Math.max(SAFE_TOP, SAFE_TOP + (SAFE_BOTTOM - SAFE_TOP - blockHeight) / 2);

  ctx.fillStyle = fieldMuted;
  ctx.font = `700 42px ${font}`;
  const [kicker] = wrapText(ctx, college ? `Poll at ${college}` : "Poll on CampusLoop", CONTENT_WIDTH, 1);
  ctx.fillText(kicker, MARGIN, y + 40);
  y += 64;

  ctx.fillStyle = fieldFg;
  ctx.font = `800 ${headline.size}px ${font}`;
  for (const line of headline.lines) {
    ctx.fillText(line, MARGIN, y + headline.size * 0.92);
    y += headlineLine;
  }
  y += 48;

  ctx.fillStyle = sticker;
  ctx.beginPath();
  ctx.roundRect(MARGIN, y, CONTENT_WIDTH, cardHeight, 44);
  ctx.fill();

  const left = MARGIN + CARD_PADDING;
  y += CARD_PADDING;
  ctx.fillStyle = stickerFg;
  ctx.font = `700 ${asked.size}px ${font}`;
  for (const line of asked.lines) {
    ctx.fillText(line, left, y + asked.size * 0.85);
    y += askedLine;
  }
  y += 32;

  for (const row of rows) {
    ctx.save();
    ctx.beginPath();
    ctx.roundRect(left, y, cardInner, row.height, 20);
    ctx.clip();
    ctx.fillStyle = track;
    ctx.fillRect(left, y, cardInner, row.height);
    ctx.fillStyle = row.votes === mostVotes ? fillLeader : fill;
    ctx.fillRect(left, y, total > 0 ? (cardInner * row.votes) / total : 0, row.height);
    ctx.restore();

    ctx.fillStyle = stickerFg;
    ctx.font = `600 38px ${font}`;
    row.lines.forEach((line, i) => {
      ctx.fillText(line, left + ROW_PADDING, y + 24 + 35 + i * ROW_LINE_HEIGHT);
    });
    ctx.font = `800 42px ${font}`;
    ctx.textAlign = "right";
    ctx.fillText(`${pollPercent(row.votes, total)}%`, left + cardInner - ROW_PADDING, y + row.height / 2 + 15);
    ctx.textAlign = "left";
    y += row.height + ROW_GAP;
  }

  ctx.fillStyle = muted;
  ctx.font = `600 36px ${font}`;
  ctx.fillText(`${total.toLocaleString("en")} ${total === 1 ? "vote" : "votes"} so far`, left, y + 44);

  ctx.fillStyle = fieldFg;
  ctx.textAlign = "center";
  const shownLink = link.replace(/^https?:\/\//, "");
  const linkFit = fitLines(ctx, shownLink, { weight: 700, sizes: [44, 38, 34, 30, 26], maxLines: 1, maxWidth: CONTENT_WIDTH });
  ctx.fillText(linkFit.lines[0], STORY_WIDTH / 2, LINK_Y);

  return canvasToPng(canvas);
}

/** Copies the poll's link, then shares or saves its result image. */
export async function sharePollResult(
  post: PollResultPost,
  options: PollTally[]
): Promise<{ outcome: "shared" | "saved" | "cancelled"; linkCopied: boolean }> {
  const content = pollResultContent(post, options);
  const blob = await buildPollResultImage(content);
  if (!blob) throw new Error("This browser could not draw the image.");
  const linkCopied = await copyLink(content.link);
  return { outcome: await shareStoryImage(blob, "campusloop-poll.png"), linkCopied };
}

async function copyLink(link: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(link);
    return true;
  } catch {
    // No clipboard permission. The link is on the image as well.
    return false;
  }
}

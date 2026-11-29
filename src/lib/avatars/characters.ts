/**
 * Ready-made character avatars offered at onboarding and on the profile editor.
 *
 * Every style here is a DiceBear style published under CC0 1.0
 * (https://www.dicebear.com/licenses/), so no credit line is needed. Do not add
 * a CC BY style (adventurer, big-smile, fun-emoji, micah...) without also
 * adding its credit to a public page.
 */

export const CHARACTER_AVATAR_HOST = "api.dicebear.com";
const API_VERSION = "9.x";

export const CHARACTER_AVATAR_GROUPS = [
  { id: "people", label: "People", styles: ["notionists", "lorelei", "open-peeps"] },
  { id: "characters", label: "Characters", styles: ["thumbs", "pixel-art", "pixel-art-neutral"] },
  { id: "abstract", label: "Abstract", styles: ["shapes", "glass", "rings"] },
] as const;

export type CharacterAvatarGroupId = (typeof CHARACTER_AVATAR_GROUPS)[number]["id"];
export type CharacterAvatarStyle = (typeof CHARACTER_AVATAR_GROUPS)[number]["styles"][number];

const ALL_STYLES: readonly string[] = CHARACTER_AVATAR_GROUPS.flatMap((group) => [...group.styles]);

/** Fixed seeds, so the grid is the same for everyone on every visit. */
export const CHARACTER_AVATAR_SEEDS = [
  "Mango",
  "Pebble",
  "Juniper",
  "Comet",
  "Biscuit",
  "Clover",
  "Indigo",
  "Maple",
  "Pixel",
  "Sunny",
  "Tango",
  "Willow",
] as const;

/**
 * Soft backdrops baked into the image, so line-art styles stay readable on a
 * dark surface. DiceBear picks one per seed. These are URL values, not UI colors.
 */
const BACKDROPS = "b6e3f4,c0aede,d1d4f9,ffd5dc,ffdfbf";

export interface CharacterAvatar {
  url: string;
  /** Screen-reader name, for example "Mango, People". */
  label: string;
}

export function buildCharacterAvatarUrl(style: CharacterAvatarStyle, seed: string): string {
  const cleanSeed = seed.trim().slice(0, 64) || "student";
  return `https://${CHARACTER_AVATAR_HOST}/${API_VERSION}/${style}/svg?seed=${encodeURIComponent(cleanSeed)}&backgroundColor=${BACKDROPS}`;
}

/**
 * The avatars of one group. Page 0 is the fixed starter set; each Shuffle
 * moves to the next page, which is just as stable.
 */
export function listCharacterAvatars(groupId: CharacterAvatarGroupId, page = 0): CharacterAvatar[] {
  const group = CHARACTER_AVATAR_GROUPS.find((g) => g.id === groupId) ?? CHARACTER_AVATAR_GROUPS[0];
  const safePage = Math.max(0, Math.floor(page));
  return CHARACTER_AVATAR_SEEDS.map((name, i) => {
    const style = group.styles[i % group.styles.length];
    const seed = safePage === 0 ? name : `${name}-${safePage}`;
    return {
      url: buildCharacterAvatarUrl(style, seed),
      label: safePage === 0 ? `${name}, ${group.label}` : `${name} ${safePage + 1}, ${group.label}`,
    };
  });
}

function hash(text: string): number {
  let h = 0;
  for (let i = 0; i < text.length; i++) h = (h * 31 + text.charCodeAt(i)) >>> 0;
  return h;
}

/**
 * The avatar a new member starts with: one of the starter People avatars,
 * chosen from their username so it does not change between renders.
 */
export function defaultCharacterAvatarUrl(seed?: string | null): string {
  const starters = listCharacterAvatars("people");
  return starters[hash((seed ?? "").trim().toLowerCase()) % starters.length].url;
}

/**
 * True only for URLs this module can build: https, the DiceBear host, a style
 * from the list above, and no parameters other than `seed` and `backgroundColor`.
 */
export function isCharacterAvatarUrl(value?: string | null): boolean {
  if (!value) return false;
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return false;
  }
  if (url.protocol !== "https:" || url.hostname !== CHARACTER_AVATAR_HOST) return false;
  if (url.port || url.username || url.password || url.hash) return false;

  const parts = url.pathname.split("/");
  if (parts.length !== 4 || parts[1] !== API_VERSION || parts[3] !== "svg") return false;
  if (!ALL_STYLES.includes(parts[2])) return false;

  const seed = url.searchParams.get("seed");
  if (!seed || seed.length > 64) return false;
  for (const key of url.searchParams.keys()) {
    if (key !== "seed" && key !== "backgroundColor") return false;
  }
  const backdrop = url.searchParams.get("backgroundColor");
  return backdrop === null || /^[0-9a-f]{6}(,[0-9a-f]{6})*$/i.test(backdrop);
}

/**
 * No picture yet, or only the generated initials tile older accounts were
 * given. Onboarding swaps these for a character avatar.
 */
export function isPlaceholderAvatarUrl(value?: string | null): boolean {
  if (!value || !value.trim()) return true;
  return /^https:\/\/api\.dicebear\.com\/[^/]+\/initials\//i.test(value.trim());
}

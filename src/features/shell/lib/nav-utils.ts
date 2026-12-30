/** Shared active-route matching so sidebar, drawer and bottom bar never disagree. */
export function isPathActive(pathname: string, href: string) {
  if (href.startsWith("http")) return false;
  if (href === "/feeds") return pathname === "/feeds" || pathname === "/";
  if (href === "/post/new") return pathname === "/post/new";
  if (href.startsWith("/@"))
    return pathname === href || pathname.startsWith(`${href}/`) || pathname.startsWith("/profile");
  return pathname === href || pathname.startsWith(`${href}/`);
}

/** Routes with their own full-screen flows where the mobile bottom bar would cover controls. */
export const HIDE_BOTTOM_NAV_PREFIXES = [
  "/chat/",
  "/stories/new",
  "/story/",
  "/post/",
  "/academics/study-material/upload",
];

export function shouldHideBottomNav(pathname: string) {
  return HIDE_BOTTOM_NAV_PREFIXES.some((prefix) => pathname.startsWith(prefix));
}

export function formatCount(count: number) {
  return count > 99 ? "99+" : String(count);
}

/**
 * Shared press feedback for nav controls. Navigation stays silent (no sound,
 * no vibration) so moving around the app never feels noisy; kept as a hook
 * point so every nav control can change together.
 */
export function navPress() {}

/**
 * "You are here" in every nav: a solid ink sticker, white at night. It is not
 * brand coloured on purpose, because brand means "press me".
 */
export const HERE_STICKER = "bg-fg text-bg shadow-sticker";

/** Profile link for the signed-in user, falling back to /profile. */
export function profileHref(username?: string | null) {
  return username ? `/@${username}` : "/profile";
}

import { SOCIAL_PLATFORMS, sanitizeSocialLinks, type SocialLinks } from "@/lib/account/social-links";

/** What to fix before saving, or null. The server drops links it can't read without saying so. */
export function socialLinksProblem(links: SocialLinks): string | null {
  const kept = sanitizeSocialLinks(links).platforms;
  const badPlatform = SOCIAL_PLATFORMS.find((p) => links.platforms[p.key]?.trim() && !kept[p.key]);
  if (badPlatform) return `Your ${badPlatform.label} link doesn't look right. Fix it or clear it.`;

  const badCustom = links.custom.findIndex(
    (link) =>
      (link.label.trim() || link.url.trim()) &&
      sanitizeSocialLinks({ platforms: {}, custom: [link] }).custom.length === 0
  );
  return badCustom === -1 ? null : `Link ${badCustom + 1} under Other links needs a name and a full web address.`;
}

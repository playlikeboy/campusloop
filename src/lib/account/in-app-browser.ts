/**
 * Browsers built into other apps (Instagram, Facebook, LinkedIn, and so on).
 * Google refuses to sign anyone in from these ("disallowed_useragent"), so the
 * sign-up page shows the email form first there.
 */
const IN_APP = /Instagram|FBAN|FBAV|FB_IAB|LinkedInApp|Snapchat|Twitter|Line\/|MicroMessenger|; wv\)/i;

export function isInAppBrowser(userAgent: string): boolean {
  return IN_APP.test(userAgent);
}

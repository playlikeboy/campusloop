/**
 * Text for a toast when a server action throws. In production Next.js replaces the
 * message with a technical one and adds a `digest`, so only an unmasked message is shown.
 */
export function actionErrorText(error: unknown, fallback: string): string {
  if (!(error instanceof Error) || "digest" in error) return fallback;
  return error.message || fallback;
}

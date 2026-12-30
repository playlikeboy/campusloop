/** Off unless switched on by hand: check Reddit's developer terms before setting this. */
export function isRedditIngestEnabled(): boolean {
  return process.env.REDDIT_INGEST_ENABLED === "true";
}

/** The 403 body of every Reddit import route while the switch is off. */
export const REDDIT_INGEST_OFF = {
  error: 'Reddit import is off. Set REDDIT_INGEST_ENABLED to "true" to use it.',
  code: "REDDIT_INGEST_DISABLED",
} as const;

/** Public STUN servers, used when NEXT_PUBLIC_ICE_SERVERS is not set. */
export const DEFAULT_ICE_SERVERS: RTCIceServer[] = [
  { urls: "stun:stun.l.google.com:19302" },
  { urls: "stun:global.stun.twilio.com:3478" },
];

const ICE_URL = /^(stuns?|turns?):\S+$/i;
const isText = (value: unknown): value is string => typeof value === "string" && value.length > 0;

function toIceServer(value: unknown): RTCIceServer | null {
  if (!value || typeof value !== "object") return null;
  const { urls, username, credential } = value as Record<string, unknown>;
  const list = Array.isArray(urls) ? urls : [urls];
  if (list.length === 0 || !list.every((url) => isText(url) && ICE_URL.test(url))) return null;

  // Browsers throw on a TURN server without both, which would break every call.
  const isTurn = list.some((url) => /^turns?:/i.test(url));
  if (isTurn && !(isText(username) && isText(credential))) return null;
  return isTurn
    ? { urls: list, username: username as string, credential: credential as string }
    : { urls: list };
}

/**
 * Reads a JSON list of ICE servers, for example
 * `[{"urls":"turn:turn.example.com:3478","username":"u","credential":"c"}]`.
 * One bad entry rejects the whole value, so a typo falls back to the defaults
 * instead of leaving calls with half a configuration.
 */
export function parseIceServers(raw: string | undefined): RTCIceServer[] {
  if (!raw?.trim()) return DEFAULT_ICE_SERVERS;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (Array.isArray(parsed) && parsed.length > 0) {
      const servers = parsed.map(toIceServer);
      if (servers.every((server) => server !== null)) return servers;
    }
  } catch {
    // Not JSON: reported below with every other malformed value.
  }
  console.warn(
    "[calls] NEXT_PUBLIC_ICE_SERVERS is malformed and was ignored. Using the default STUN servers."
  );
  return DEFAULT_ICE_SERVERS;
}

/** The literal `process.env` read lets Next.js inline the value into the browser bundle. */
export function getIceServers(): RTCIceServer[] {
  return parseIceServers(process.env.NEXT_PUBLIC_ICE_SERVERS);
}

import "server-only";

/**
 * A sealed address is the address of an unreleased video, encrypted so that it can stand
 * in a public file. The reels repository seals it with the same key (docs/ORIGINALS.md):
 *
 *   key    = SHA-256(ORIGINALS_KEY)
 *   sealed = base64url(iv[12 bytes] + AES-256-GCM(address))
 */

const IV_BYTES = 12;

/** The address inside, or null when the key or the text is wrong. */
export async function openSealed(sealed: string, secret: string): Promise<string | null> {
  try {
    const bytes = Uint8Array.from(Buffer.from(sealed, "base64url"));
    const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(secret));
    const key = await crypto.subtle.importKey("raw", digest, "AES-GCM", false, ["decrypt"]);
    const iv = bytes.slice(0, IV_BYTES);
    const plain = await crypto.subtle.decrypt({ name: "AES-GCM", iv }, key, bytes.slice(IV_BYTES));
    return new TextDecoder().decode(plain);
  } catch {
    return null;
  }
}

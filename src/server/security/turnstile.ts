import "server-only";

import { HUMAN_CHECK_FAILED, type TurnstileAction } from "@/lib/security/turnstile-config";

const VERIFY_URL = "https://challenges.cloudflare.com/turnstile/v0/siteverify";
const VERIFY_TIMEOUT_MS = 5_000;
const MAX_TOKEN_LENGTH = 2_048;
/** Faults on our side or Cloudflare's, never the visitor's. */
const OUR_FAULT = new Set(["missing-input-secret", "invalid-input-secret", "internal-error"]);

export type HumanCheck = { ok: true } | { ok: false; error: string };

interface VerifyResponse {
  success?: boolean;
  action?: string;
  "error-codes"?: string[];
}

const PASS: HumanCheck = { ok: true };
const FAIL: HumanCheck = { ok: false, error: HUMAN_CHECK_FAILED };

/**
 * Checks a Turnstile token. A token works once, for five minutes.
 *
 * - No TURNSTILE_SECRET_KEY (local development, tests): passes.
 * - No token, a wrong token, or a token from another form: refused.
 * - Cloudflare can't be reached, or our secret is wrong: passes and is logged.
 *   Sign-up must not stop because the bot check is down.
 */
export async function verifyHuman(token: unknown, action: TurnstileAction): Promise<HumanCheck> {
  const secret = process.env.TURNSTILE_SECRET_KEY;
  if (!secret) return PASS;
  if (typeof token !== "string" || token.length === 0 || token.length > MAX_TOKEN_LENGTH) return FAIL;

  let result: VerifyResponse;
  try {
    const response = await fetch(VERIFY_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ secret, response: token }),
      signal: AbortSignal.timeout(VERIFY_TIMEOUT_MS),
    });
    result = (await response.json()) as VerifyResponse;
  } catch (error) {
    console.error("[turnstile] could not reach siteverify:", error instanceof Error ? error.message : "unknown");
    return PASS;
  }

  if (!result.success) {
    const codes = result["error-codes"] ?? [];
    if (!codes.some((code) => OUR_FAULT.has(code))) return FAIL;
    console.error("[turnstile] siteverify refused our request:", codes.join(", "));
    return PASS;
  }
  // Cloudflare's test keys return no action.
  return !result.action || result.action === action ? PASS : FAIL;
}

"use client";

import { type ReactNode, useCallback, useEffect, useRef, useState } from "react";
import { TURNSTILE_SITE_KEY, type TurnstileAction } from "@/lib/security/turnstile-config";

const SCRIPT_URL = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
/** Long enough to tick a box, short enough that a blocked script doesn't look like a frozen form. */
const TOKEN_WAIT_MS = 15_000;

interface TurnstileApi {
  render: (element: HTMLElement, options: Record<string, unknown>) => string | undefined;
  reset: (widgetId: string) => void;
  remove: (widgetId: string) => void;
}

declare global {
  interface Window {
    turnstile?: TurnstileApi;
  }
}

let scriptPromise: Promise<TurnstileApi | null> | null = null;

/** Loads Cloudflare's script once per page. Resolves to null when it is blocked. */
function loadTurnstile(): Promise<TurnstileApi | null> {
  if (window.turnstile) return Promise.resolve(window.turnstile);
  scriptPromise ??= new Promise((resolve) => {
    const script = document.createElement("script");
    script.src = SCRIPT_URL;
    script.async = true;
    script.onload = () => resolve(window.turnstile ?? null);
    script.onerror = () => {
      // Let the next form try again instead of remembering the failure.
      scriptPromise = null;
      script.remove();
      resolve(null);
    };
    document.head.appendChild(script);
  });
  return scriptPromise;
}

export interface HumanCheckHandle {
  /** Put this just above the submit button. Empty unless Cloudflare asks for a click. */
  widget: ReactNode;
  /** The token to send with the form, or null when none could be made. */
  getToken: () => Promise<string | null>;
  /** Call after a failed submit: a token works only once. */
  reset: () => void;
}

/**
 * Cloudflare Turnstile for one form. Most people never see it. The server half
 * is verifyHuman in src/server/security/turnstile.ts, with the same action name.
 */
export function useHumanCheck(action: TurnstileAction): HumanCheckHandle {
  // State, not a ref: a form that is shown again ("Send another message") has a
  // new element, and the check must be drawn into that one.
  const [container, setContainer] = useState<HTMLDivElement | null>(null);
  const [attempt, setAttempt] = useState(0);
  const widgetId = useRef<string | null>(null);
  const token = useRef<string | null>(null);
  const failed = useRef(false);
  const waiting = useRef<Array<(value: string | null) => void>>([]);

  const settle = useCallback((value: string | null) => {
    token.current = value;
    failed.current = value === null;
    const waiters = waiting.current;
    waiting.current = [];
    for (const resolve of waiters) resolve(value);
  }, []);

  useEffect(() => {
    if (!TURNSTILE_SITE_KEY || !container) return;
    let gone = false;
    failed.current = false;
    void loadTurnstile().then((api) => {
      if (gone) return;
      if (!api) {
        settle(null);
        return;
      }
      widgetId.current =
        api.render(container, {
          sitekey: TURNSTILE_SITE_KEY,
          action,
          appearance: "interaction-only",
          size: "flexible",
          theme: document.documentElement.classList.contains("dark") ? "dark" : "light",
          callback: (value: string) => settle(value),
          "expired-callback": () => {
            token.current = null;
          },
          "error-callback": () => {
            settle(null);
            return true;
          },
        }) ?? null;
    });
    return () => {
      gone = true;
      if (widgetId.current) window.turnstile?.remove(widgetId.current);
      widgetId.current = null;
      settle(null);
    };
  }, [action, attempt, container, settle]);

  const getToken = useCallback(async () => {
    if (!TURNSTILE_SITE_KEY) return null;
    if (token.current || failed.current) return token.current;
    return new Promise<string | null>((resolve) => {
      const timer = setTimeout(() => resolve(null), TOKEN_WAIT_MS);
      waiting.current = [
        ...waiting.current,
        (value) => {
          clearTimeout(timer);
          resolve(value);
        },
      ];
    });
  }, []);

  const reset = useCallback(() => {
    token.current = null;
    failed.current = false;
    if (widgetId.current) window.turnstile?.reset(widgetId.current);
    // No widget: the script never loaded. Try to load it again.
    else setAttempt((n) => n + 1);
  }, []);

  return { widget: TURNSTILE_SITE_KEY ? <div ref={setContainer} className="empty:hidden" /> : null, getToken, reset };
}

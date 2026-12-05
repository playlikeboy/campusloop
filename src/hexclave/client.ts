import { HexclaveClientApp } from "@hexclave/next";

export const hexclaveClientApp = new HexclaveClientApp({
  tokenStore: "nextjs-cookie",
  // The SDK records session replays by default and sends them to the auth vendor.
  // Replays would capture rendered DMs, confessions and crush lists, so they stay off.
  analytics: { replays: { enabled: false } },
  urls: {
    handler: "/handler",
    signIn: "/sign-in",
    signUp: "/sign-up",
    afterSignIn: "/feeds",
    afterSignUp: "/onboarding",
    afterSignOut: "/sign-in",
    oauthCallback: "/handler/oauth-callback",

    default: {
      type: "handler-component",
    },
  },
});

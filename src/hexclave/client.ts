import { HexclaveClientApp } from "@hexclave/next";

export const hexclaveClientApp = new HexclaveClientApp({
  tokenStore: "nextjs-cookie",
  // The SDK records session replays by default and sends them to the auth vendor.
  // Replays would capture rendered DMs, confessions and crush lists, so they stay off.
  // SDK event analytics stay off too: to send an event batch for a logged-out
  // visitor, the SDK signs them up as an anonymous auth user and sets a refresh
  // cookie, which then looks like a session to every public page.
  analytics: { enabled: false, replays: { enabled: false } },
  urls: {
    handler: "/handler",
    signIn: "/sign-in",
    signUp: "/sign-up",
    // Reads the cl_return_to cookie set on the auth page, then clears it.
    afterSignIn: "/auth/continue",
    afterSignUp: "/onboarding",
    afterSignOut: "/sign-in",
    oauthCallback: "/handler/oauth-callback",

    default: {
      type: "handler-component",
    },
  },
});

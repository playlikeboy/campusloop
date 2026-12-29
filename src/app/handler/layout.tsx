import { HexclaveProvider } from "@hexclave/next";
import type { ReactNode } from "react";
import { hexclaveServerApp } from "@/hexclave/server";

/** The SDK's own pages (OAuth callback, email links, password reset) need its provider. No other route does. */
export default function HandlerLayout({ children }: { children: ReactNode }) {
  return <HexclaveProvider app={hexclaveServerApp}>{children}</HexclaveProvider>;
}

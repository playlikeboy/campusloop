import { HexclaveServerApp } from "@hexclave/next";
import { hexclaveClientApp } from "@/lib/account/hexclave-client";

export const hexclaveServerApp = new HexclaveServerApp({
  inheritsFrom: hexclaveClientApp,
});

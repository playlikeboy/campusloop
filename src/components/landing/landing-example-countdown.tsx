"use client";

import { useState } from "react";
import { CountdownSticker } from "@/components/ui/stickers";

const EVENT_OFFSET_MS = 5 * 24 * 60 * 60 * 1000;

/**
 * Countdown to an example event that is always a few days away. The date is
 * worked out in the browser: visitors get a snapshot of this page saved at
 * deploy time (scripts/deploy.mjs), so a date from the server would run out.
 */
export function ExampleCountdown({ title }: { title: string }) {
  const [target] = useState(() => Date.now() + EVENT_OFFSET_MS);
  return <CountdownSticker title={title} target={target} />;
}

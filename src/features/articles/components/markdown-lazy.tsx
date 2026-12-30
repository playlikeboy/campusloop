"use client";

import dynamic from "next/dynamic";

/**
 * The heavy parts of MarkdownContent, loaded only by text that uses them. They
 * live in a client file because `dynamic()` called from a Server Component does
 * not split: the page would ship the highlighter and the charts either way.
 * Each has a `loading` box, which also keeps the wait inside the block instead
 * of blanking the page or editor around it.
 */

export const LazyCodeBlock = dynamic(() => import("@/ui/code-block").then((m) => m.CodeBlock), {
  loading: () => <div className="my-4 h-24 animate-pulse rounded-lg bg-surface-muted" aria-hidden />,
});

/** Charts, calculators, quizzes and the other smart blocks. */
export const LazySmartBlock = dynamic(() => import("@/features/articles/components/smart-blocks/smart-block"), {
  loading: () => <div className="my-6 h-40 animate-pulse rounded-lg bg-surface-muted" aria-hidden />,
});

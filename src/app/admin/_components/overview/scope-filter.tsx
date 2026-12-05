"use client";

import { Loader2, RefreshCw } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useTransition } from "react";
import { PERIODS, type Period } from "@/lib/admin/metrics";
import { cn } from "@/lib/utils";

/**
 * One filter row above everything it scopes: period (segmented) and college
 * (select). Both live in the URL, so every chart below re-renders server-side
 * against the same slice. While a change loads the page stays put (no skeleton
 * flash) and a spinner shows beside the controls.
 */
export function ScopeFilter({
  period,
  college,
  colleges,
  generatedAt,
}: {
  period: Period;
  college: string | null;
  colleges: { id: string; name: string; members: number }[];
  generatedAt: string;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const [pending, start] = useTransition();

  const go = (next: Record<string, string | null>) => {
    const p = new URLSearchParams(params.toString());
    p.delete("fresh");
    for (const [k, v] of Object.entries(next)) {
      if (v === null || v === "") p.delete(k);
      else p.set(k, v);
    }
    const qs = p.toString();
    start(() => router.push(qs ? `${pathname}?${qs}` : pathname, { scroll: false }));
  };

  const freshParams = new URLSearchParams(params.toString());
  freshParams.set("fresh", "1");

  return (
    <div className="flex flex-wrap items-center gap-2" aria-busy={pending}>
      <div role="radiogroup" aria-label="Period" className="inline-flex rounded-md border border-border bg-surface p-0.5">
        {PERIODS.map((p) => (
          <button
            key={p}
            type="button"
            role="radio"
            aria-checked={p === period}
            onClick={() => go({ period: p === "7d" ? null : p })}
            className={cn(
              "min-h-9 rounded-sm px-3 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
              p === period ? "bg-brand-subtle text-brand-text" : "text-fg-muted hover:text-fg"
            )}
          >
            {p}
          </button>
        ))}
      </div>
      <label className="sr-only" htmlFor="overview-college">
        College
      </label>
      <select
        id="overview-college"
        value={college ?? ""}
        onChange={(e) => go({ college: e.target.value || null })}
        className="h-10 max-w-[16rem] rounded-md border border-border bg-surface px-2 text-sm text-fg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <option value="">All colleges</option>
        {colleges.map((c) => (
          <option key={c.id} value={c.id}>
            {c.name} ({c.members})
          </option>
        ))}
      </select>
      <Link
        href={`${pathname}?${freshParams.toString()}`}
        prefetch={false}
        className="inline-flex h-10 items-center gap-1.5 rounded-md px-2 text-xs text-fg-muted hover:text-fg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        title="Data is cached for 5 minutes. Click to reload now."
      >
        {pending ? <Loader2 className="size-3.5 animate-spin" aria-hidden /> : <RefreshCw className="size-3.5" aria-hidden />}
        <span>
          Updated{" "}
          {new Date(generatedAt).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit", timeZone: "Asia/Kolkata" })}
        </span>
      </Link>
    </div>
  );
}

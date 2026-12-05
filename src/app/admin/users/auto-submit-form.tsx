"use client";

import { Loader2 } from "lucide-react";
import { usePathname, useRouter } from "next/navigation";
import { type ReactNode, useEffect, useRef, useTransition } from "react";

/**
 * GET filter form that applies itself: selects on change, the search box
 * 350ms after typing stops. Empty and default values are left out of the URL.
 * Works as a plain form without JavaScript.
 */
export function AutoSubmitForm({ children, className }: { children: ReactNode; className?: string }) {
  const router = useRouter();
  const pathname = usePathname();
  const ref = useRef<HTMLFormElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [pending, start] = useTransition();

  const submit = () => {
    const form = ref.current;
    if (!form) return;
    const p = new URLSearchParams();
    for (const [k, v] of new FormData(form).entries()) {
      const s = String(v).trim();
      if (!s || s === "all" || s === "0" || (k === "sort" && s === "recent") || (k === "dir" && s === "desc")) continue;
      p.set(k, s);
    }
    const qs = p.toString();
    start(() => router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false }));
  };

  useEffect(() => () => {
    if (timer.current) clearTimeout(timer.current);
  }, []);

  return (
    <form
      ref={ref}
      method="get"
      role="search"
      aria-busy={pending}
      className={className}
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
      onChange={(e) => {
        const t = e.target as HTMLElement;
        if (timer.current) clearTimeout(timer.current);
        if (t.tagName === "INPUT") timer.current = setTimeout(submit, 350);
        else submit();
      }}
    >
      {children}
      {pending ? (
        <span className="col-span-full flex items-center gap-1.5 text-xs text-fg-muted" role="status">
          <Loader2 className="size-3.5 animate-spin" aria-hidden /> Updating
        </span>
      ) : null}
    </form>
  );
}

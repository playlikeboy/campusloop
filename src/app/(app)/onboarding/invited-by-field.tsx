"use client";

import { useEffect, useId, useState } from "react";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { FormField } from "@/components/ui/form-field";
import { Input } from "@/components/ui/input";
import { initialOf } from "@/lib/utils";

interface Suggestion {
  id: string;
  username: string;
  displayName: string;
  avatarUrl: string | null;
}

/**
 * Optional "Who invited you?" with username typeahead. Prefilled from the
 * invite cookie when there is one; covers a cookie lost on the way to sign-up
 * (another browser, an emailed sign-in link). The answer goes through the same
 * credit path and anti-abuse checks as an invite link.
 */
export function InvitedByField({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  const listId = useId();
  const [suggestions, setSuggestions] = useState<Suggestion[]>([]);
  const [open, setOpen] = useState(false);
  const query = value.trim().replace(/^@/, "");

  useEffect(() => {
    if (query.length < 2) {
      setSuggestions([]);
      return;
    }
    const controller = new AbortController();
    const timer = setTimeout(() => {
      fetch(`/api/mentions?type=users&q=${encodeURIComponent(query)}`, { signal: controller.signal })
        .then((res) => (res.ok ? (res.json() as Promise<{ users?: Suggestion[] }>) : { users: [] }))
        .then((data: { users?: Suggestion[] }) => setSuggestions((data.users ?? []).slice(0, 5)))
        .catch(() => {});
    }, 200);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [query]);

  const shown = open ? suggestions.filter((s) => s.username !== query.toLowerCase()) : [];

  return (
    <FormField label="Who invited you?" hint="Optional. Their username, so they get Loop Points too.">
      <div className="relative">
        <span
          className="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 text-base text-fg-subtle"
          aria-hidden="true"
        >
          @
        </span>
        <Input
          name="invitedBy"
          value={value}
          onChange={(e) => {
            onChange(e.target.value);
            setOpen(true);
          }}
          onFocus={() => setOpen(true)}
          onBlur={() => setTimeout(() => setOpen(false), 150)}
          placeholder="friend_username"
          autoComplete="off"
          autoCapitalize="none"
          role="combobox"
          aria-expanded={shown.length > 0}
          aria-controls={listId}
          aria-autocomplete="list"
          className="pl-8"
        />
        {shown.length > 0 && (
          <ul
            id={listId}
            role="listbox"
            className="absolute top-full right-0 left-0 z-20 mt-1 overflow-hidden rounded-md border border-border bg-surface shadow-md"
          >
            {shown.map((s) => (
              <li key={s.id} role="option" aria-selected={false}>
                <button
                  type="button"
                  className="flex w-full items-center gap-3 px-3 py-2 text-left transition-colors hover:bg-surface-muted"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => {
                    onChange(s.username);
                    setOpen(false);
                  }}
                >
                  <Avatar className="size-7">
                    {s.avatarUrl && <AvatarImage src={s.avatarUrl} alt="" />}
                    <AvatarFallback className="text-xs">{initialOf(s.displayName || s.username)}</AvatarFallback>
                  </Avatar>
                  <span className="min-w-0">
                    <span className="block truncate text-sm font-semibold text-fg">{s.displayName}</span>
                    <span className="block truncate text-xs text-fg-muted">@{s.username}</span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </FormField>
  );
}

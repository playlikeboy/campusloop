import { countryFlag, countryName, isForeignCountry } from "@/lib/country";
import { cn } from "@/lib/utils";

/**
 * Small "🇺🇸 United States" chip for colleges outside India. Renders nothing for
 * Indian colleges and unknown codes, so callers can drop it in unconditionally.
 */
export function CountryBadge({
  code,
  name,
  className,
  compact = false,
}: {
  code: string | null | undefined;
  /** Fallback name when the browser cannot name the code. */
  name?: string | null;
  className?: string;
  /** Flag only (the name moves to the tooltip and screen-reader label). */
  compact?: boolean;
}) {
  if (!isForeignCountry(code)) return null;
  const label = countryName(code, name);
  return (
    <span
      title={label}
      className={cn(
        "inline-flex shrink-0 items-center gap-1 rounded-full bg-surface-muted px-2 py-0.5 text-xs font-medium text-fg-muted",
        className
      )}
    >
      <span aria-hidden="true">{countryFlag(code)}</span>
      {compact ? <span className="sr-only">{label}</span> : <span>{label}</span>}
    </span>
  );
}

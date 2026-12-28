import { BarChart3, Bell, Bookmark, ClipboardList, Flame, Lock, Settings, Smartphone } from "lucide-react";
import Link from "next/link";

const YOU_LINKS = [
  { href: "/streaks", label: "Streaks", icon: Flame },
  { href: "/saved", label: "Saved", icon: Bookmark },
  { href: "/settings", label: "Settings", icon: Settings },
  { href: "/crush", label: "Secret Crush", icon: Lock },
  { href: "/insights", label: "Insights", icon: BarChart3 },
  { href: "/board", label: "Campus board", icon: ClipboardList },
  { href: "/notifications", label: "Notifications", icon: Bell },
  { href: "/download", label: "Android app (beta)", icon: Smartphone },
] as const;

/** "You" rail on your own profile: the places that belong to you, one tap away. */
export function YouLinks() {
  return (
    <nav aria-label="Your places">
      <ul className="no-scrollbar flex gap-2 overflow-x-auto px-4 py-1 sm:flex-wrap sm:px-0">
        {YOU_LINKS.map(({ href, label, icon: Icon }) => (
          <li key={href} className="shrink-0">
            <Link
              href={href}
              className="inline-flex h-11 items-center gap-2 rounded-full bg-surface px-4 text-sm font-semibold text-fg shadow-(--sheet-shadow) transition-ui outline-none hover:shadow-sticker focus-visible:ring-2 focus-visible:ring-ring active:scale-[0.98]"
            >
              <Icon className="size-4.5 shrink-0 text-brand-text" aria-hidden="true" />
              {label}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}

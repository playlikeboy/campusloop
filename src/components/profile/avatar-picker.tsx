"use client";

import { Camera, Check, Shuffle } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Chip } from "@/components/ui/chip";
import {
  CHARACTER_AVATAR_GROUPS,
  type CharacterAvatarGroupId,
  listCharacterAvatars,
} from "@/lib/avatars/characters";
import { cn } from "@/lib/utils";

interface AvatarPickerProps {
  /** The current `avatarUrl`. An avatar in the grid is marked when it matches. */
  value: string;
  onChange: (url: string) => void;
  /** Opens the file chooser. Leave out to hide the upload option. */
  onUpload?: () => void;
  uploading?: boolean;
  /** Visible heading. Leave out when a dialog title already says it. */
  heading?: string;
  helper?: string;
  className?: string;
}

/** The first row on the widest layout loads straight away; the rest wait. */
const EAGER_COUNT = 6;

/**
 * A grid of ready-made character avatars in three styles, with Shuffle for
 * more and the member's own photo as the second choice.
 */
export function AvatarPicker({
  value,
  onChange,
  onUpload,
  uploading = false,
  heading,
  helper,
  className,
}: AvatarPickerProps) {
  const [groupId, setGroupId] = useState<CharacterAvatarGroupId>(CHARACTER_AVATAR_GROUPS[0].id);
  const [pages, setPages] = useState<Record<string, number>>({});
  const page = pages[groupId] ?? 0;
  const avatars = listCharacterAvatars(groupId, page);

  return (
    <fieldset className={cn("min-w-0 space-y-3", className)}>
      <legend className={heading ? "text-sm font-semibold text-fg" : "sr-only"}>
        {heading ?? "Pick an avatar"}
      </legend>
      {helper && <p className="text-sm text-fg-muted">{helper}</p>}

      <div className="flex flex-wrap items-center gap-2">
        {CHARACTER_AVATAR_GROUPS.map((group) => (
          <Chip
            key={group.id}
            size="sm"
            selected={group.id === groupId}
            onSelectedChange={() => setGroupId(group.id)}
          >
            {group.label}
          </Chip>
        ))}
        <Button
          type="button"
          size="sm"
          variant="ghost"
          className="ml-auto"
          onClick={() => setPages((prev) => ({ ...prev, [groupId]: page + 1 }))}
        >
          <Shuffle aria-hidden="true" />
          Shuffle
        </Button>
      </div>

      <ul className="grid grid-cols-4 gap-2 sm:grid-cols-6">
        {avatars.map((avatar, i) => {
          const selected = avatar.url === value;
          return (
            <li key={avatar.url}>
              <button
                type="button"
                aria-pressed={selected}
                onClick={() => onChange(avatar.url)}
                className={cn(
                  "relative block aspect-square w-full min-w-11 cursor-pointer rounded-full border-2 bg-surface-muted p-0.5 transition-ui outline-none",
                  "focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-bg active:scale-[0.97]",
                  selected ? "border-brand" : "border-transparent hover:border-border"
                )}
              >
                <img
                  src={avatar.url}
                  alt=""
                  width={96}
                  height={96}
                  loading={i < EAGER_COUNT ? "eager" : "lazy"}
                  decoding="async"
                  className="size-full rounded-full object-cover"
                />
                <span className="sr-only">{avatar.label}</span>
                {selected && (
                  <span className="absolute -right-0.5 -bottom-0.5 grid size-6 place-items-center rounded-full bg-brand text-brand-fg">
                    <Check className="size-3.5" aria-hidden="true" />
                  </span>
                )}
              </button>
            </li>
          );
        })}
      </ul>

      {onUpload && (
        <Button type="button" size="sm" variant="outline" onClick={onUpload} loading={uploading}>
          <Camera aria-hidden="true" />
          Upload my own photo
        </Button>
      )}
    </fieldset>
  );
}

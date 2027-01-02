"use client";

import { Trash2 } from "lucide-react";
import { useState } from "react";
import { Button } from "@/ui/button";
import { ConfirmDialog } from "@/ui/confirm-dialog";
import { cn } from "@/lib/utils";

interface SavedTemplatesProps {
  templates: { id: string; name: string }[];
  activeId: string | null;
  onLoad: (id: string) => void;
  onDelete: (id: string) => Promise<void>;
}

/** Saved email templates: pick one to edit, or delete it after a confirm. */
export function SavedTemplates({ templates, activeId, onLoad, onDelete }: SavedTemplatesProps) {
  const [target, setTarget] = useState<{ id: string; name: string } | null>(null);
  const [deleting, setDeleting] = useState(false);

  async function confirmDelete() {
    if (!target) return;
    setDeleting(true);
    await onDelete(target.id);
    setDeleting(false);
    setTarget(null);
  }

  return (
    <div className="space-y-2">
      <p className="text-sm font-semibold text-fg">Saved templates</p>
      <ul className="divide-y divide-border rounded-md border border-border">
        {templates.map((t) => (
          <li key={t.id} className="flex items-center justify-between gap-2 px-3 py-2">
            <button
              type="button"
              onClick={() => onLoad(t.id)}
              className={cn(
                "min-w-0 flex-1 truncate rounded-sm text-left text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring",
                activeId === t.id ? "font-semibold text-brand-text" : "text-fg"
              )}
            >
              {t.name}
            </button>
            <Button type="button" variant="ghost" size="icon-row" aria-label={`Delete template ${t.name}`} onClick={() => setTarget(t)}>
              <Trash2 />
            </Button>
          </li>
        ))}
      </ul>
      <ConfirmDialog
        isOpen={Boolean(target)}
        title="Delete this template?"
        description={`"${target?.name ?? ""}" will be deleted for good.`}
        confirmText="Delete template"
        isLoading={deleting}
        onConfirm={confirmDelete}
        onClose={() => setTarget(null)}
      />
    </div>
  );
}

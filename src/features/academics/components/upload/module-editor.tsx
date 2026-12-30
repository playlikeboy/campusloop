"use client";

import {
  ArrowDown,
  ArrowUp,
  FileCode,
  FileCode2,
  FileSpreadsheet,
  FileText,
  FolderOpen,
  Globe,
  Link2,
  Presentation,
  Trash2,
  UploadCloud,
  Video,
  type LucideIcon,
} from "lucide-react";
import type * as React from "react";
import { Button } from "@/ui/button";
import { Input } from "@/ui/input";
import { cn } from "@/lib/utils";
import type { LinkDraft, UploadAttachmentItem, UploadModuleItem } from "@/features/academics/lib/upload-types";

const BYTES_PER_MB = 1024 * 1024;

const ADD_TILE =
  "flex min-h-24 cursor-pointer flex-col items-center justify-center gap-1 rounded-md bg-surface-muted p-3 text-center transition-ui hover:bg-surface-sunken";

const ATTACHMENT_ICONS: Record<string, LucideIcon> = {
  PDF: FileText,
  PPT: Presentation,
  DOCX: FileText,
  IMAGE: FileSpreadsheet,
  DRIVE: FolderOpen,
  VIDEO: Video,
  HTML: FileCode2,
  CODE: FileCode,
};

interface ModuleEditorProps {
  module: UploadModuleItem;
  index: number;
  totalModules: number;
  linkDraft: LinkDraft;
  onUpdateField: (patch: Partial<UploadModuleItem>) => void;
  onRemove: () => void;
  onMoveUp: () => void;
  onMoveDown: () => void;
  onFilesUpload: (e: React.ChangeEvent<HTMLInputElement>) => void;
  onToggleLinkPanel: () => void;
  onLinkUrlChange: (url: string) => void;
  onLinkTitleChange: (title: string) => void;
  onAddLink: () => void;
  onCancelLink: () => void;
  onRemoveAttachment: (attId: string) => void;
  onMoveAttachment: (idx: number, dir: "up" | "down") => void;
  onUpdateAttachment: (attId: string, patch: Partial<UploadAttachmentItem>) => void;
}

/** One module of an upload: its title, files and links. Titles only matter once there are two. */
export function ModuleEditor({
  module,
  index,
  totalModules,
  linkDraft,
  onUpdateField,
  onRemove,
  onMoveUp,
  onMoveDown,
  onFilesUpload,
  onToggleLinkPanel,
  onLinkUrlChange,
  onLinkTitleChange,
  onAddLink,
  onCancelLink,
  onRemoveAttachment,
  onMoveAttachment,
  onUpdateAttachment,
}: ModuleEditorProps) {
  const inputId = `module-files-${module.id}`;
  const hasMany = totalModules > 1;

  return (
    <div className="space-y-3 py-4 first:pt-0 last:pb-0">
      <div className="flex items-center gap-1">
        <Input
          type="text"
          aria-label={`Module ${index + 1} title`}
          placeholder={hasMany ? `Module ${index + 1}, e.g. Unit 1: Arrays` : "Module title (optional)"}
          value={module.title}
          onChange={(e) => onUpdateField({ title: e.target.value })}
          className="min-w-0 flex-1 font-semibold"
        />
        {hasMany && (
          <>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              onClick={onMoveUp}
              disabled={index === 0}
              aria-label="Move module up"
            >
              <ArrowUp aria-hidden="true" />
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              onClick={onMoveDown}
              disabled={index === totalModules - 1}
              aria-label="Move module down"
            >
              <ArrowDown aria-hidden="true" />
            </Button>
            <Button type="button" variant="ghost" size="icon" onClick={onRemove} aria-label="Remove module">
              <Trash2 aria-hidden="true" />
            </Button>
          </>
        )}
      </div>

      {(hasMany || module.description) && (
        <Input
          type="text"
          aria-label={`What is in module ${index + 1}`}
          placeholder="What's in this module? (optional)"
          value={module.description}
          onChange={(e) => onUpdateField({ description: e.target.value })}
        />
      )}

      {module.attachments.length > 0 && (
        <ul className="divide-y divide-border">
          {module.attachments.map((att, idx) => (
            <AttachmentRow
              key={att.id}
              attachment={att}
              isFirst={idx === 0}
              isLast={idx === module.attachments.length - 1}
              onChange={(patch) => onUpdateAttachment(att.id, patch)}
              onMove={(dir) => onMoveAttachment(idx, dir)}
              onRemove={() => onRemoveAttachment(att.id)}
            />
          ))}
        </ul>
      )}

      <div className="grid grid-cols-2 gap-2">
        <label
          htmlFor={inputId}
          className={cn(ADD_TILE, "focus-within:ring-2 focus-within:ring-ring")}
        >
          <input
            id={inputId}
            type="file"
            multiple
            accept=".pdf,.doc,.docx,.ppt,.pptx,.zip,.png,.jpg,.jpeg,.txt,.html,.htm"
            onChange={onFilesUpload}
            className="sr-only"
          />
          <UploadCloud className="size-5 text-brand-text" aria-hidden="true" />
          <span className="text-sm font-semibold text-fg">Add files</span>
          <span className="text-xs text-fg-muted">PDF, PPT, DOCX, HTML, images</span>
        </label>

        <button
          type="button"
          onClick={onToggleLinkPanel}
          aria-expanded={linkDraft.isOpen}
          className={cn(
            ADD_TILE,
            "outline-none focus-visible:ring-2 focus-visible:ring-ring",
            linkDraft.isOpen && "bg-brand-subtle hover:bg-brand-subtle"
          )}
        >
          <Link2 className="size-5 text-brand-text" aria-hidden="true" />
          <span className="text-sm font-semibold text-fg">Add link</span>
          <span className="text-xs text-fg-muted">Drive, YouTube or a website</span>
        </button>
      </div>

      {linkDraft.isOpen && (
        <div className="space-y-2 rounded-md bg-brand-subtle p-3">
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <Input
              type="url"
              aria-label="Link"
              placeholder="https://drive.google.com/..."
              value={linkDraft.url}
              onChange={(e) => onLinkUrlChange(e.target.value)}
            />
            <Input
              type="text"
              aria-label="Link label"
              placeholder="Label (optional)"
              value={linkDraft.title}
              onChange={(e) => onLinkTitleChange(e.target.value)}
            />
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" size="sm" onClick={onCancelLink}>
              Cancel
            </Button>
            <Button type="button" size="sm" onClick={onAddLink}>
              Add link
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}

function AttachmentRow({
  attachment: att,
  isFirst,
  isLast,
  onChange,
  onMove,
  onRemove,
}: {
  attachment: UploadAttachmentItem;
  isFirst: boolean;
  isLast: boolean;
  onChange: (patch: Partial<UploadAttachmentItem>) => void;
  onMove: (dir: "up" | "down") => void;
  onRemove: () => void;
}) {
  const Icon = ATTACHMENT_ICONS[att.type] ?? Globe;
  return (
    <li className="space-y-2 py-2">
      <div className="flex items-center gap-3">
        {att.previewImage ? (
          <img src={att.previewImage} alt="" className="size-10 shrink-0 rounded-sm object-cover" />
        ) : (
          <span className="flex size-10 shrink-0 items-center justify-center rounded-sm bg-surface-muted text-fg">
            <Icon className="size-5" aria-hidden="true" />
          </span>
        )}

        <div className="min-w-0 flex-1">
          <input
            type="text"
            aria-label="File title"
            value={att.title}
            onChange={(e) => onChange({ title: e.target.value })}
            placeholder="File title"
            className="w-full truncate rounded-xs bg-transparent text-base font-semibold text-fg outline-none focus-visible:ring-2 focus-visible:ring-ring sm:text-sm"
          />
          <p className="flex flex-wrap items-center gap-x-1.5 text-xs text-fg-muted">
            <span>{att.type}</span>
            {att.previewSiteName && <span className="truncate">{att.previewSiteName}</span>}
            {att.sizeBytes && <span>{(att.sizeBytes / BYTES_PER_MB).toFixed(2)} MB</span>}
            {att.status === "uploading" && (
              <span className="font-semibold text-brand-text">Uploading {att.uploadProgress ?? 0}%</span>
            )}
            {att.status === "error" && (
              <span className="font-semibold text-danger">{att.error || "Upload error"}</span>
            )}
            {att.status === "ready" && <span className="font-semibold text-success">Ready</span>}
          </p>
        </div>

        <div className="flex shrink-0 items-center">
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            onClick={() => onMove("up")}
            disabled={isFirst}
            aria-label="Move attachment up"
          >
            <ArrowUp aria-hidden="true" />
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            onClick={() => onMove("down")}
            disabled={isLast}
            aria-label="Move attachment down"
          >
            <ArrowDown aria-hidden="true" />
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            onClick={onRemove}
            aria-label="Remove attachment"
          >
            <Trash2 aria-hidden="true" />
          </Button>
        </div>
      </div>

      {att.type === "VIDEO" && (
        <Input
          type="text"
          aria-label="Notes for this video"
          placeholder="Notes for this video (shown under the player)"
          value={att.notes || ""}
          onChange={(e) => onChange({ notes: e.target.value })}
        />
      )}
    </li>
  );
}

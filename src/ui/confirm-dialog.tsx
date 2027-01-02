"use client";

import { AlertTriangle, CheckCircle2, Info, Loader2, Trash2, X } from "lucide-react";
import { type ReactNode, useId } from "react";
import { createPortal } from "react-dom";
import { cn } from "@/lib/utils";
import { useModalLayer } from "./hooks/use-modal-layer";
import { usePresence } from "./hooks/use-mount-presence";
import { ModalPanel } from "./modal-panel";

interface ConfirmDialogProps {
  isOpen: boolean;
  title: string;
  description?: string;
  confirmText?: string;
  cancelText?: string;
  variant?: "danger" | "warning" | "info" | "success";
  isLoading?: boolean;
  onConfirm: () => void | Promise<void>;
  onClose: () => void;
  children?: ReactNode;
}

export function ConfirmDialog({
  isOpen,
  title,
  description,
  confirmText = "Confirm",
  cancelText = "Cancel",
  variant = "danger",
  isLoading = false,
  onConfirm,
  onClose,
  children,
}: ConfirmDialogProps) {
  const { mounted, state } = usePresence(isOpen);
  const titleId = useId();
  // Escape does nothing while the action runs, the same as the buttons and the backdrop.
  useModalLayer(isOpen, () => {
    if (!isLoading) onClose();
  });
  if (!mounted) return null;

  const icons = {
    danger: <Trash2 className="size-5 text-danger" />,
    warning: <AlertTriangle className="size-5 text-warning" />,
    info: <Info className="size-5 text-brand-text" />,
    success: <CheckCircle2 className="size-5 text-success" />,
  };

  const bgVariants = {
    danger: "bg-danger/10 text-danger border-danger/20",
    warning: "bg-warning-subtle text-warning border-warning/20",
    info: "bg-brand-subtle text-brand-text border-brand-subtle-border",
    success: "bg-success-subtle text-success border-success/20",
  };

  const btnVariants = {
    danger: "bg-danger hover:bg-danger/90 text-danger-fg",
    warning: "bg-warning hover:bg-warning/90 text-warning-fg",
    info: "bg-brand hover:bg-brand-hover text-brand-fg",
    success: "bg-success hover:bg-success/90 text-success-fg",
  };

  // Portaled to <body> at the modal layer: rendered inline it sat under the shell's
  // sticky bars (z 300), and a transformed ancestor (an animated card) would trap it.
  return createPortal(
    <div
      data-state={state}
      className="cl-overlay fixed inset-0 z-(--z-modal) flex items-center justify-center p-4 bg-overlay select-none"
      onClick={() => {
        if (!isLoading) onClose();
      }}
    >
      <ModalPanel
        open={isOpen}
        role="alertdialog"
        aria-labelledby={titleId}
        aria-describedby={description ? `${titleId}-text` : undefined}
        data-state={state}
        className="cl-panel outline-none w-full max-w-md rounded-xl bg-surface-raised p-5 sm:p-6 shadow-lg space-y-4"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <div
              className={cn(
                "size-10 rounded-lg border flex items-center justify-center shrink-0",
                bgVariants[variant]
              )}
            >
              {icons[variant]}
            </div>
            <div>
              <h3 id={titleId} className="font-display text-lg font-bold text-fg">{title}</h3>
              {description && (
                <p id={`${titleId}-text`} className="mt-0.5 text-sm text-fg-muted">{description}</p>
              )}
            </div>
          </div>

          <button
            type="button"
            disabled={isLoading}
            onClick={onClose}
            aria-label="Close dialog"
            className="relative size-9 rounded-full after:absolute after:-inset-1 bg-surface-muted text-fg-muted hover:text-fg flex items-center justify-center cursor-pointer disabled:opacity-50 transition-colors outline-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-bg shrink-0"
          >
            <X className="size-4" />
          </button>
        </div>

        {children}

        <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-border">
          <button
            type="button"
            disabled={isLoading}
            onClick={onClose}
            className="relative h-9 min-h-[36px] px-4 after:absolute after:-inset-y-1 after:inset-x-0 rounded-xl border border-border bg-surface-muted hover:bg-surface-muted text-xs font-bold text-fg-muted hover:text-fg transition-colors cursor-pointer disabled:opacity-50 outline-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-bg"
          >
            {cancelText}
          </button>

          <button
            type="button"
            disabled={isLoading}
            onClick={onConfirm}
            className={cn(
              "relative h-9 min-h-[36px] px-4 after:absolute after:-inset-y-1 after:inset-x-0 rounded-md text-xs font-bold transition-colors flex items-center gap-1.5 cursor-pointer disabled:opacity-50 outline-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-bg",
              btnVariants[variant]
            )}
          >
            {isLoading && <Loader2 className="size-3.5 animate-spin" />}
            <span>{confirmText}</span>
          </button>
        </div>
      </ModalPanel>
    </div>,
    document.body
  );
}

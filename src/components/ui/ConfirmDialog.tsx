import { useRef } from "react";
import { createPortal } from "react-dom";
import { AlertTriangle, Trash2 } from "lucide-react";
import { useModalDialog } from "../../hooks/useModalDialog";
import { Button } from "./Button";

interface ConfirmDialogProps {
  open: boolean;
  title: string;
  subjectName: string;
  description: string;
  confirmLabel: string;
  cancelLabel?: string;
  tone?: "danger" | "neutral";
  onConfirm: () => void;
  onCancel: () => void;
}

export function ConfirmDialog({
  open,
  title,
  subjectName,
  description,
  confirmLabel,
  cancelLabel = "Huỷ",
  tone = "danger",
  onConfirm,
  onCancel,
}: ConfirmDialogProps) {
  const dialogRef = useRef<HTMLDivElement>(null);
  const cancelBtnRef = useRef<HTMLButtonElement>(null);

  useModalDialog({
    open,
    dialogRef,
    initialFocusRef: cancelBtnRef,
    onClose: onCancel,
  });

  if (!open) return null;

  return createPortal(
    <div
      className="fixed inset-0 z-90 flex items-center justify-center bg-black/30 p-4"
      onClick={onCancel}
    >
      <div
        ref={dialogRef}
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="confirm-dialog-title"
        aria-describedby="confirm-dialog-desc"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md rounded-2xl border border-border bg-surface p-6 shadow-modal"
      >
        <div className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-x-4">
          <div
            className={
              tone === "danger"
                ? "flex size-10 shrink-0 items-center justify-center rounded-full bg-rose-500/10"
                : "flex size-10 shrink-0 items-center justify-center rounded-full bg-background"
            }
          >
            {tone === "danger" ? (
              <Trash2 className="size-5 text-rose-700" aria-hidden="true" />
            ) : (
              <AlertTriangle className="size-5 text-foreground" aria-hidden="true" />
            )}
          </div>
          <h2 id="confirm-dialog-title" className="text-lg font-semibold text-foreground">
            {title}
          </h2>
          <div className="col-span-2 mt-2 min-w-0 sm:col-span-1 sm:col-start-2 sm:mt-0.5">
            <p id="confirm-dialog-desc" className="text-sm/6 text-pretty text-muted">
              <span className="font-medium text-foreground">{subjectName}</span> {description}
            </p>
          </div>
        </div>

        <div className="mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Button
            ref={cancelBtnRef}
            variant="secondary"
            className="min-h-11 md:min-h-10"
            onClick={onCancel}
          >
            {cancelLabel}
          </Button>
          <Button
            variant={tone === "danger" ? "danger" : "primary"}
            className="min-h-11 md:min-h-10"
            onClick={onConfirm}
          >
            {confirmLabel}
          </Button>
        </div>
      </div>
    </div>,
    document.body
  );
}

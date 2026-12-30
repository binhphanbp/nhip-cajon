import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { CheckCircle2, Info, X } from "lucide-react";
import { cn } from "./Button";

export interface ToastState {
  id: number;
  message: string;
  detail?: string;
  tone?: "success" | "info";
}

interface ToastBannerProps {
  toast: ToastState | null;
  onDismiss: () => void;
}

export function ToastBanner({ toast, onDismiss }: ToastBannerProps) {
  const [rendered, setRendered] = useState<ToastState | null>(toast);
  const [visible, setVisible] = useState(false);
  const onDismissRef = useRef(onDismiss);
  onDismissRef.current = onDismiss;

  useEffect(() => {
    if (toast) {
      setRendered(toast);
      const raf = requestAnimationFrame(() => setVisible(true));
      const autoHide = window.setTimeout(() => onDismissRef.current(), 3200);
      return () => {
        cancelAnimationFrame(raf);
        window.clearTimeout(autoHide);
      };
    }

    setVisible(false);
    const cleanup = window.setTimeout(() => setRendered(null), 220);
    return () => window.clearTimeout(cleanup);
  }, [toast]);

  if (!rendered) return null;

  return createPortal(
    <div
      aria-live="polite"
      className="pointer-events-none fixed inset-x-4 bottom-20 z-90 flex justify-center sm:inset-x-6 sm:justify-end lg:bottom-6"
    >
      <div
        className={cn(
          "pointer-events-auto flex max-w-md items-start gap-3 rounded-2xl border border-border bg-surface-overlay px-4 py-3 shadow-popover transition-[opacity,translate] duration-200 ease-out",
          visible ? "translate-y-0 opacity-100" : "pointer-events-none translate-y-2 opacity-0"
        )}
      >
        {rendered.tone === "success" ? (
          <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-emerald-700" aria-hidden="true" />
        ) : (
          <Info className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden="true" />
        )}
        <div className="min-w-0 flex-1">
          <p className="text-sm font-medium text-foreground">{rendered.message}</p>
          {rendered.detail ? (
            <p className="mt-0.5 text-xs text-muted">{rendered.detail}</p>
          ) : null}
        </div>
        <button
          type="button"
          onClick={onDismiss}
          aria-label="Đóng thông báo"
          className="inline-flex size-8 shrink-0 cursor-pointer items-center justify-center rounded-lg text-muted outline-hidden transition-colors hover:bg-foreground/8 hover:text-foreground"
        >
          <X className="size-4" aria-hidden="true" />
        </button>
      </div>
    </div>,
    document.body
  );
}

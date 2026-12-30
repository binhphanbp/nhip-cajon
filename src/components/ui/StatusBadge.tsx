import { cn } from "./Button";

export type BadgeTone = "neutral" | "success" | "warning" | "error";

const TONE_MAP: Record<BadgeTone, string> = {
  neutral: "bg-zinc-100 text-zinc-600",
  success: "bg-emerald-50 text-emerald-700",
  warning: "bg-amber-50 text-amber-700",
  error: "bg-red-50 text-red-700",
};

interface StatusBadgeProps {
  tone: BadgeTone;
  label: string;
  className?: string;
}

export function StatusBadge({ tone, label, className }: StatusBadgeProps) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-medium ring-1 ring-inset ring-black/5",
        TONE_MAP[tone],
        className
      )}
    >
      <span className="size-1.5 rounded-full bg-current" aria-hidden="true" />
      {label}
    </span>
  );
}

interface SwitchControlProps {
  checked: boolean;
  onChange: (next: boolean) => void;
  labelledBy: string;
  disabled?: boolean;
}

export function SwitchControl({
  checked,
  onChange,
  labelledBy,
  disabled = false,
}: SwitchControlProps) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-labelledby={labelledBy}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      /* N11 bước 4: dùng before:-inset-2 để nới vùng bấm trên màn chạm lên 40px trong khi giữ hình 24x44 theo N9 */
      className="group relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full bg-muted/40 p-0.5 outline-hidden transition-colors before:absolute before:-inset-2 hover:bg-muted/60 aria-checked:bg-primary aria-checked:hover:bg-primary-hover disabled:cursor-not-allowed disabled:opacity-50"
    >
      <span className="size-5 rounded-full bg-surface shadow-sm transition-transform duration-150 group-aria-checked:translate-x-5 group-aria-checked:bg-primary-foreground motion-reduce:transition-none" />
    </button>
  );
}

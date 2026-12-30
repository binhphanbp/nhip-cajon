import { useRef } from "react";
import { cn } from "./Button";

export interface SegmentOption<T extends string> {
  value: T;
  label: string;
}

interface SegmentedControlProps<T extends string> {
  ariaLabel: string;
  value: T;
  options: SegmentOption<T>[];
  onChange: (value: T) => void;
  onBackgroundPage?: boolean;
  className?: string;
}

export function SegmentedControl<T extends string>({
  ariaLabel,
  value,
  options,
  onChange,
  onBackgroundPage = false,
  className,
}: SegmentedControlProps<T>) {
  const radioRefs = useRef<Array<HTMLButtonElement | null>>([]);

  const handleKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>, currentIdx: number) => {
    if (options.length === 0) return;
    let nextIdx = -1;
    if (e.key === "ArrowRight" || e.key === "ArrowDown") {
      nextIdx = (currentIdx + 1) % options.length;
    } else if (e.key === "ArrowLeft" || e.key === "ArrowUp") {
      nextIdx = (currentIdx - 1 + options.length) % options.length;
    } else if (e.key === "Home") {
      nextIdx = 0;
    } else if (e.key === "End") {
      nextIdx = options.length - 1;
    }

    if (nextIdx >= 0) {
      e.preventDefault();
      const targetOpt = options[nextIdx];
      if (targetOpt) {
        onChange(targetOpt.value);
        radioRefs.current[nextIdx]?.focus();
      }
    }
  };

  return (
    <div
      role="radiogroup"
      aria-label={ariaLabel}
      className={cn(
        "inline-flex w-fit max-w-full items-center gap-1 rounded-xl p-1 shadow-(--shadow-segment-track)",
        onBackgroundPage ? "bg-foreground/5" : "bg-background",
        className
      )}
    >
      {options.map((opt, idx) => {
        const isSelected = opt.value === value;
        return (
          <button
            key={opt.value}
            ref={(el) => {
              radioRefs.current[idx] = el;
            }}
            type="button"
            role="radio"
            aria-checked={isSelected}
            tabIndex={isSelected ? 0 : -1}
            onClick={() => onChange(opt.value)}
            onKeyDown={(e) => handleKeyDown(e, idx)}
            className={cn(
              "h-8 cursor-pointer whitespace-nowrap rounded-lg px-2.5 text-xs font-medium outline-hidden transition-[color,background-color,box-shadow] duration-150 sm:px-3 sm:text-sm",
              isSelected
                ? "bg-surface text-foreground shadow-(--shadow-segment-thumb)"
                : "text-foreground/75 hover:text-foreground"
            )}
          >
            {opt.label}
          </button>
        );
      })}
    </div>
  );
}

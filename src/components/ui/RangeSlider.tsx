import { cn } from "./Button";

interface RangeSliderProps {
  id?: string;
  ariaLabel?: string;
  min: number;
  max: number;
  step?: number;
  value: number;
  onChange: (value: number) => void;
  className?: string;
}

/**
 * Thanh trượt tự dựng dùng input range ẩn/appearance-none đè trên track phẳng chuẩn token (luật N9, F1).
 */
export function RangeSlider({
  id,
  ariaLabel,
  min,
  max,
  step = 1,
  value,
  onChange,
  className,
}: RangeSliderProps) {
  const pct = max > min ? ((value - min) / (max - min)) * 100 : 0;

  return (
    <div className={cn("relative flex h-9 min-w-28 flex-1 items-center touch-none", className)}>
      <div className="pointer-events-none relative h-1.5 w-full overflow-hidden rounded-full bg-background-hover">
        <div
          className="absolute inset-y-0 left-0 rounded-full bg-primary"
          style={{ width: `${pct}%` }}
        />
      </div>

      <input
        id={id}
        type="range"
        aria-label={ariaLabel}
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        className="peer absolute inset-0 z-10 m-0 h-full w-full cursor-pointer appearance-none bg-transparent opacity-0 outline-hidden"
      />

      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-y-0 my-auto size-4 rounded-full border-2 border-primary bg-surface shadow-sm transition-shadow peer-focus-visible:ring-4 peer-focus-visible:ring-focus"
        style={{ left: `calc(${pct}% - ${(pct / 100) * 16}px)` }}
      />
    </div>
  );
}

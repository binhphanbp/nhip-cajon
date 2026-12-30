import type { ReactNode } from "react";
import { useCallback, useEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { cn } from "./Button";

interface HorizontalScrollRowProps {
  children: ReactNode;
  className?: string;
  innerClassName?: string;
}

/**
 * Hàng cuộn ngang không wrap với mép mờ tự động khi còn mục khuất và nút mũi tên cho máy dùng chuột (luật R10).
 */
export function HorizontalScrollRow({
  children,
  className,
  innerClassName,
}: HorizontalScrollRowProps) {
  const scrollerRef = useRef<HTMLDivElement>(null);
  const [canScrollLeft, setCanScrollLeft] = useState(false);
  const [canScrollRight, setCanScrollRight] = useState(false);

  const updateScrollFlags = useCallback(() => {
    const el = scrollerRef.current;
    if (!el) return;
    setCanScrollLeft(el.scrollLeft > 2);
    setCanScrollRight(el.scrollLeft + el.clientWidth < el.scrollWidth - 2);
  }, []);

  useEffect(() => {
    const el = scrollerRef.current;
    if (!el) return;
    updateScrollFlags();

    const ro = new ResizeObserver(updateScrollFlags);
    ro.observe(el);
    if (el.firstElementChild) {
      ro.observe(el.firstElementChild);
    }

    el.addEventListener("scroll", updateScrollFlags, { passive: true });
    return () => {
      ro.disconnect();
      el.removeEventListener("scroll", updateScrollFlags);
    };
  }, [updateScrollFlags]);

  const scrollByPage = (direction: -1 | 1) => {
    const el = scrollerRef.current;
    if (!el) return;
    el.scrollBy({ left: direction * el.clientWidth * 0.8, behavior: "smooth" });
  };

  const maskGradient = `linear-gradient(to right, ${
    canScrollLeft ? "transparent, #000 32px" : "#000, #000 0px"
  }, ${canScrollRight ? "#000 calc(100% - 32px), transparent" : "#000 100%, #000 100%"})`;

  return (
    <div className={cn("relative min-w-0", className)}>
      <div
        ref={scrollerRef}
        style={{
          maskImage: canScrollLeft || canScrollRight ? maskGradient : undefined,
          WebkitMaskImage: canScrollLeft || canScrollRight ? maskGradient : undefined,
        }}
        className="scrollbar-clean overflow-x-auto py-0.5"
      >
        <div className={cn("flex items-center gap-2 px-1", innerClassName)}>{children}</div>
      </div>

      {canScrollLeft ? (
        <div className="pointer-fine-flex pointer-events-none absolute inset-y-0 left-0 items-center">
          <button
            type="button"
            aria-label="Cuộn sang trái"
            onClick={() => scrollByPage(-1)}
            className="pointer-events-auto inline-flex size-8 cursor-pointer items-center justify-center rounded-full border border-border-strong bg-surface text-foreground outline-hidden transition-colors hover:bg-button-hover"
          >
            <ChevronLeft className="size-4" aria-hidden="true" />
          </button>
        </div>
      ) : null}

      {canScrollRight ? (
        <div className="pointer-fine-flex pointer-events-none absolute inset-y-0 right-0 items-center">
          <button
            type="button"
            aria-label="Cuộn sang phải"
            onClick={() => scrollByPage(1)}
            className="pointer-events-auto inline-flex size-8 cursor-pointer items-center justify-center rounded-full border border-border-strong bg-surface text-foreground outline-hidden transition-colors hover:bg-button-hover"
          >
            <ChevronRight className="size-4" aria-hidden="true" />
          </button>
        </div>
      ) : null}
    </div>
  );
}

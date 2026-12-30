import type { ComponentProps } from "react";

/**
 * Dấu nhận diện sản phẩm: mô phỏng mặt trống Cajon với khe snare phía trên và lỗ thoát âm tròn ở giữa.
 */
export function ProductMark(props: ComponentProps<"svg">) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" {...props}>
      <path
        fillRule="evenodd"
        clipRule="evenodd"
        d="M6 3.5A2.5 2.5 0 0 0 3.5 6v12A2.5 2.5 0 0 0 6 20.5h12a2.5 2.5 0 0 0 2.5-2.5V6A2.5 2.5 0 0 0 18 3.5H6ZM7.5 7.5h9a1 1 0 1 1 0 2h-9a1 1 0 1 1 0-2ZM12 17a3 3 0 1 0 0-6 3 3 0 0 0 0 6Z"
      />
    </svg>
  );
}

interface ProductBrandProps {
  name: string;
  className?: string;
}

export function ProductBrand({ name, className = "" }: ProductBrandProps) {
  return (
    <span className={`flex min-w-0 items-center gap-2.5 ${className}`}>
      <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-primary text-primary-foreground">
        <ProductMark className="size-5" />
      </span>
      <span className="truncate text-sm font-semibold text-foreground">{name}</span>
    </span>
  );
}

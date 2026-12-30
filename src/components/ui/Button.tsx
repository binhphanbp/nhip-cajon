import type { ComponentPropsWithRef, ReactNode } from "react";
import type { LucideIcon } from "lucide-react";
import { LoaderCircle } from "lucide-react";

export type ButtonVariant = "outline" | "primary" | "secondary" | "ghost" | "danger";

export function cn(...classes: Array<string | false | null | undefined>): string {
  return classes.filter(Boolean).join(" ");
}

function getVariantClasses(variant: ButtonVariant): string {
  switch (variant) {
    case "primary":
      return "bg-primary text-primary-foreground hover:bg-primary-hover";
    case "secondary":
      return "bg-secondary text-foreground hover:bg-secondary-hover";
    case "ghost":
      return "bg-transparent text-muted hover:bg-foreground/5 hover:text-foreground";
    case "danger":
      return "bg-rose-500/10 text-rose-700 hover:bg-rose-500/15 hover:text-rose-700";
    case "outline":
    default:
      return "border border-border-strong bg-surface text-foreground hover:bg-button-hover";
  }
}

interface ButtonProps extends ComponentPropsWithRef<"button"> {
  variant?: ButtonVariant;
  icon?: LucideIcon;
  isLoading?: boolean;
  children?: ReactNode;
}

export function Button({
  variant = "outline",
  icon: Icon,
  isLoading = false,
  className,
  children,
  onClick,
  type = "button",
  disabled,
  ref,
  ...rest
}: ButtonProps) {
  return (
    <button
      ref={ref}
      type={type}
      disabled={disabled}
      aria-disabled={isLoading || disabled || undefined}
      aria-busy={isLoading || undefined}
      onClick={(event) => {
        if (isLoading) {
          event.preventDefault();
          return;
        }
        onClick?.(event);
      }}
      className={cn(
        "relative inline-flex min-h-10 cursor-pointer items-center justify-center gap-2 rounded-xl px-4 py-2 text-sm font-medium transition-colors",
        "max-w-full text-center leading-tight [overflow-wrap:anywhere] outline-hidden",
        "disabled:cursor-not-allowed disabled:not-aria-busy:opacity-50",
        isLoading && "cursor-progress",
        getVariantClasses(variant),
        className
      )}
      {...rest}
    >
      {Icon ? (
        isLoading ? (
          <LoaderCircle className="size-4 shrink-0 animate-spin motion-reduce:animate-none" aria-hidden="true" />
        ) : (
          <Icon className="size-4 shrink-0" aria-hidden="true" />
        )
      ) : isLoading ? (
        <LoaderCircle
          className="absolute inset-0 m-auto size-4 animate-spin motion-reduce:animate-none"
          aria-hidden="true"
        />
      ) : null}
      {!Icon && isLoading ? <span className="invisible">{children}</span> : children}
    </button>
  );
}

interface IconButtonProps extends ComponentPropsWithRef<"button"> {
  label: string;
  variant?: "outline" | "ghost" | "secondary" | "primary";
  children: ReactNode;
}

export function IconButton({
  label,
  variant = "ghost",
  className,
  children,
  type = "button",
  ...rest
}: IconButtonProps) {
  const variantCls =
    variant === "outline"
      ? "border border-border-strong bg-surface text-foreground/70 hover:bg-button-hover hover:text-foreground"
      : variant === "secondary"
        ? "bg-secondary text-foreground hover:bg-secondary-hover"
        : variant === "primary"
          ? "bg-primary text-primary-foreground hover:bg-primary-hover"
          : "text-muted hover:bg-foreground/5 hover:text-foreground";

  return (
    <button
      type={type}
      aria-label={label}
      title={label}
      className={cn(
        "inline-flex size-10 shrink-0 cursor-pointer items-center justify-center rounded-xl outline-hidden transition-colors",
        "disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:bg-transparent disabled:hover:text-muted",
        variantCls,
        className
      )}
      {...rest}
    >
      {children}
    </button>
  );
}

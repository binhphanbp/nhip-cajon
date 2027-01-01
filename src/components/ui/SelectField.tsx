import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Check, ChevronDown, Search } from "lucide-react";
import { matchesVietnameseQuery } from "../../utils/text";
import { cn } from "./Button";

export interface SelectOption {
  value: string;
  label: string;
  hint?: string;
}

interface SelectFieldProps {
  id?: string;
  label?: string;
  prefixLabel?: string;
  value: string;
  options: SelectOption[];
  placeholder?: string;
  onChange: (value: string) => void;
  className?: string;
  compact?: boolean;
  searchable?: boolean;
  searchPlaceholder?: string;
}

export function SelectField({
  id,
  label,
  prefixLabel,
  value,
  options,
  placeholder = "Chọn mục",
  onChange,
  className,
  compact = false,
  searchable = false,
  searchPlaceholder = "Tìm nhanh",
}: SelectFieldProps) {
  const autoId = useId();
  const fieldId = id ?? autoId;
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const [isOpen, setIsOpen] = useState(false);
  const [isMounted, setIsMounted] = useState(false);
  const [isVisible, setIsVisible] = useState(false);
  const [query, setQuery] = useState("");
  const [highlightedIndex, setHighlightedIndex] = useState(0);
  const [coords, setCoords] = useState<{ top: number; left: number; width: number; maxHeight: number }>({
    top: 0,
    left: 0,
    width: 240,
    maxHeight: 332,
  });

  useEffect(() => {
    if (isOpen) {
      setIsMounted(true);
      const raf = requestAnimationFrame(() => setIsVisible(true));
      return () => cancelAnimationFrame(raf);
    }
    setIsVisible(false);
    const timer = window.setTimeout(() => setIsMounted(false), 150);
    return () => window.clearTimeout(timer);
  }, [isOpen]);

  const selectedOption = options.find((opt) => opt.value === value);
  const filteredOptions =
    searchable && query.trim()
      ? options.filter(
          (opt) =>
            matchesVietnameseQuery(opt.label, query) ||
            (opt.hint ? matchesVietnameseQuery(opt.hint, query) : false)
        )
      : options;

  useLayoutEffect(() => {
    if (!isOpen) return;
    const updatePosition = () => {
      if (!triggerRef.current) return;
      const rect = triggerRef.current.getBoundingClientRect();
      if (rect.bottom < 0 || rect.top > window.innerHeight) {
        setIsOpen(false);
        return;
      }
      const minWidth = compact ? Math.max(rect.width, 224) : rect.width;
      const viewportW = window.innerWidth;
      const viewportH = window.innerHeight;

      let left = rect.left;
      if (left + minWidth > viewportW - 16) {
        left = Math.max(16, viewportW - 16 - minWidth);
      }

      const spaceBelow = viewportH - rect.bottom - 12;
      const spaceAbove = rect.top - 12;
      const desiredHeight = Math.min(332, filteredOptions.length * 44 + 12 + (searchable ? 48 : 0));

      let top = rect.bottom + 8;
      let maxHeight = Math.min(332, Math.max(160, spaceBelow));
      if (spaceBelow < Math.min(200, desiredHeight) && spaceAbove > spaceBelow) {
        maxHeight = Math.min(332, Math.max(160, spaceAbove));
        const actualH = Math.min(desiredHeight, maxHeight);
        top = Math.max(12, rect.top - 8 - actualH);
      }

      setCoords({ top, left, width: minWidth, maxHeight });
    };

    updatePosition();
    const handleViewportChange = (e: Event) => {
      if (e.type === "scroll" && menuRef.current?.contains(e.target as Node)) {
        return;
      }
      updatePosition();
    };

    window.addEventListener("resize", handleViewportChange);
    window.addEventListener("scroll", handleViewportChange, true);
    return () => {
      window.removeEventListener("resize", handleViewportChange);
      window.removeEventListener("scroll", handleViewportChange, true);
    };
  }, [isOpen, compact, filteredOptions.length, searchable]);

  useEffect(() => {
    if (!isOpen) return;
    const idx = filteredOptions.findIndex((o) => o.value === value);
    setHighlightedIndex(idx >= 0 ? idx : 0);

    let rafId = 0;
    if (searchable) {
      rafId = requestAnimationFrame(() => {
        searchInputRef.current?.focus();
      });
    }

    return () => {
      if (rafId) cancelAnimationFrame(rafId);
    };
  }, [isOpen, searchable]);

  // Chớp thanh cuộn 1 lần nếu danh sách tràn, kể cả ở lần mở đầu tiên sau khi portal mount (luật I18)
  useEffect(() => {
    if (!isOpen || !isMounted) return;
    const listEl = listRef.current;
    if (!listEl || listEl.scrollHeight <= listEl.clientHeight) return;
    listEl.classList.add("is-scrolling");
    const timer = window.setTimeout(() => listEl.classList.remove("is-scrolling"), 1000);
    return () => {
      window.clearTimeout(timer);
      listEl.classList.remove("is-scrolling");
    };
  }, [isOpen, isMounted]);

  useEffect(() => {
    if (!isOpen) return;
    const optionEls = listRef.current?.querySelectorAll<HTMLElement>('[role="option"]');
    optionEls?.[highlightedIndex]?.scrollIntoView({ block: "nearest" });
  }, [isOpen, highlightedIndex]);

  useEffect(() => {
    if (!isOpen) return;
    function handleOutside(e: MouseEvent) {
      if (
        triggerRef.current?.contains(e.target as Node) ||
        menuRef.current?.contains(e.target as Node)
      ) {
        return;
      }
      setIsOpen(false);
    }
    function handleKey(e: KeyboardEvent) {
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        setIsOpen(false);
        triggerRef.current?.focus();
      } else if (e.key === "ArrowDown") {
        e.preventDefault();
        setHighlightedIndex((prev) =>
          filteredOptions.length === 0 ? 0 : (prev + 1) % filteredOptions.length
        );
      } else if (e.key === "ArrowUp") {
        e.preventDefault();
        setHighlightedIndex((prev) =>
          filteredOptions.length === 0
            ? 0
            : (prev - 1 + filteredOptions.length) % filteredOptions.length
        );
      } else if (e.key === "Home" && !searchable) {
        e.preventDefault();
        setHighlightedIndex(0);
      } else if (e.key === "End" && !searchable) {
        e.preventDefault();
        setHighlightedIndex(Math.max(0, filteredOptions.length - 1));
      } else if (e.key === "Enter" && isOpen && filteredOptions[highlightedIndex]) {
        e.preventDefault();
        onChange(filteredOptions[highlightedIndex].value);
        setIsOpen(false);
        triggerRef.current?.focus();
      }
    }
    document.addEventListener("mousedown", handleOutside);
    document.addEventListener("keydown", handleKey);
    return () => {
      document.removeEventListener("mousedown", handleOutside);
      document.removeEventListener("keydown", handleKey);
    };
  }, [isOpen, filteredOptions, highlightedIndex, onChange]);

  return (
    <div className={cn("min-w-0", className)}>
      {label ? (
        <label htmlFor={fieldId} className="mb-1.5 block w-fit cursor-pointer text-sm font-medium text-foreground">
          {label}
        </label>
      ) : null}

      <button
        ref={triggerRef}
        id={fieldId}
        type="button"
        role="combobox"
        aria-haspopup="listbox"
        aria-expanded={isOpen}
        onClick={() => {
          setQuery("");
          setIsOpen((prev) => !prev);
        }}
        onKeyDown={(e) => {
          if (!isOpen && (e.key === "ArrowDown" || e.key === "ArrowUp")) {
            e.preventDefault();
            setQuery("");
            setIsOpen(true);
          }
        }}
        className={cn(
          "group flex cursor-pointer items-center justify-between gap-2 rounded-xl border border-border-strong bg-surface text-left text-base outline-hidden transition-colors md:text-sm",
          compact ? "h-10 w-fit px-3" : "h-11 w-full px-3.5 md:h-10",
          "focus-visible:border-focus aria-expanded:border-focus aria-expanded:ring-2 aria-expanded:ring-focus"
        )}
      >
        <span className={cn("min-w-0 truncate", !selectedOption && "text-muted")}>
          {prefixLabel ? (
            <>
              <span className="text-muted">{prefixLabel}: </span>
              <span className="font-medium text-foreground">
                {selectedOption?.label ?? placeholder}
              </span>
            </>
          ) : (
            selectedOption?.label ?? placeholder
          )}
        </span>
        <ChevronDown
          className="size-4 shrink-0 text-muted transition-transform duration-200 group-aria-expanded:rotate-180"
          aria-hidden="true"
        />
      </button>

      {isMounted
        ? createPortal(
            <div
              ref={menuRef}
              role="listbox"
              aria-labelledby={fieldId}
              data-open={isOpen ? "true" : "false"}
              inert={!isOpen}
              style={{
                position: "fixed",
                top: `${coords.top}px`,
                left: `${coords.left}px`,
                width: `${coords.width}px`,
                zIndex: 110,
              }}
              className={cn(
                "origin-top rounded-2xl border border-border bg-surface-overlay shadow-popover transition-[opacity,scale,translate] duration-150 ease-out",
                isVisible ? "translate-y-0 scale-100 opacity-100" : "-translate-y-1 scale-98 opacity-0"
              )}
            >
              {searchable ? (
                <div className="flex h-11 items-center gap-2 border-b border-border px-3">
                  <Search className="size-4 shrink-0 text-muted" aria-hidden="true" />
                  <input
                    ref={searchInputRef}
                    type="text"
                    value={query}
                    onChange={(e) => {
                      setQuery(e.target.value);
                      setHighlightedIndex(0);
                    }}
                    placeholder={searchPlaceholder}
                    className="min-w-0 flex-1 bg-transparent text-base outline-hidden placeholder:text-muted md:text-sm"
                  />
                </div>
              ) : null}

              <div
                ref={listRef}
                style={{ maxHeight: `${coords.maxHeight}px` }}
                className="flex flex-col gap-1 overflow-y-auto p-1 pr-0 [scrollbar-gutter:stable] [&::-webkit-scrollbar-track]:my-4"
              >
                {filteredOptions.length === 0 ? (
                  <p className="py-5 text-center text-sm text-muted">Không tìm thấy mục nào</p>
                ) : (
                  filteredOptions.map((option, index) => {
                    const isSelected = option.value === value;
                    const isHighlighted = index === highlightedIndex;
                    return (
                      <button
                        key={option.value}
                        type="button"
                        role="option"
                        aria-selected={isSelected}
                        onMouseEnter={() => setHighlightedIndex(index)}
                        onClick={() => {
                          onChange(option.value);
                          setIsOpen(false);
                          triggerRef.current?.focus();
                        }}
                        className={cn(
                          "flex min-h-10 w-full cursor-pointer items-center justify-between gap-2 rounded-xl px-3 py-2 text-left text-sm outline-hidden transition-colors",
                          isHighlighted && "bg-item-hover",
                          isSelected ? "font-medium text-foreground" : "text-foreground/85"
                        )}
                      >
                        <span className="min-w-0 flex-1 text-pretty">
                          <span className="block">{option.label}</span>
                          {option.hint ? (
                            <span className="mt-0.5 block text-xs font-normal text-muted">
                              {option.hint}
                            </span>
                          ) : null}
                        </span>
                        {isSelected ? (
                          <Check className="size-4 shrink-0 text-primary" aria-hidden="true" />
                        ) : null}
                      </button>
                    );
                  })
                )}
              </div>
            </div>,
            document.body
          )
        : null}
    </div>
  );
}

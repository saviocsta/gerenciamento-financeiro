"use client";

import { Check, ChevronDown } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import { cn } from "@/lib/utils";

export interface CustomSelectOption {
  value: string;
  label: string;
  description?: string;
  dotColor?: string;
}

export interface CustomSelectProps {
  id?: string;
  name?: string;
  label?: string;
  ariaLabel?: string;
  value?: string;
  defaultValue?: string;
  onChange?: (value: string) => void;
  options: readonly CustomSelectOption[];
  placeholder?: string;
  hint?: string;
  error?: string;
  disabled?: boolean;
  size?: "sm" | "md";
  className?: string;
  align?: "left" | "right";
}

export function CustomSelect({
  id,
  name,
  label,
  ariaLabel,
  value,
  defaultValue,
  onChange,
  options,
  placeholder = "Selecione...",
  hint,
  error,
  disabled = false,
  size = "md",
  className,
  align = "left",
}: CustomSelectProps) {
  const autoId = useId();
  const triggerId = id ?? (name ? `${name}-${autoId}` : autoId);
  const listboxId = `${triggerId}-listbox`;
  const isControlled = value !== undefined;
  const [internalValue, setInternalValue] = useState(
    defaultValue ?? options[0]?.value ?? "",
  );
  const currentValue = isControlled ? value : internalValue;

  const [open, setOpen] = useState(false);
  const [highlightedIndex, setHighlightedIndex] = useState<number>(-1);
  const containerRef = useRef<HTMLDivElement>(null);

  const selectedOption = options.find((opt) => opt.value === currentValue);

  useEffect(() => {
    if (!open) return;
    function handleOutside(e: MouseEvent) {
      if (
        containerRef.current &&
        !containerRef.current.contains(e.target as Node)
      ) {
        setOpen(false);
      }
    }
    function handleKey(e: KeyboardEvent) {
      if (e.key === "Escape") {
        setOpen(false);
      }
    }
    document.addEventListener("mousedown", handleOutside);
    document.addEventListener("keydown", handleKey);
    return () => {
      document.removeEventListener("mousedown", handleOutside);
      document.removeEventListener("keydown", handleKey);
    };
  }, [open]);

  function selectValue(next: string) {
    if (!isControlled) setInternalValue(next);
    onChange?.(next);
    setOpen(false);
  }

  function handleTriggerKeyDown(e: React.KeyboardEvent<HTMLButtonElement>) {
    if (disabled) return;
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      if (!open) {
        const currentIdx = options.findIndex((o) => o.value === currentValue);
        setHighlightedIndex(currentIdx >= 0 ? currentIdx : 0);
        setOpen(true);
        return;
      }
      setHighlightedIndex((prev) => {
        if (options.length === 0) return -1;
        const delta = e.key === "ArrowDown" ? 1 : -1;
        return (prev + delta + options.length) % options.length;
      });
    } else if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      if (open && highlightedIndex >= 0 && options[highlightedIndex]) {
        selectValue(options[highlightedIndex]!.value);
      } else {
        const currentIdx = options.findIndex((o) => o.value === currentValue);
        setHighlightedIndex(currentIdx >= 0 ? currentIdx : 0);
        setOpen((prev) => !prev);
      }
    }
  }

  return (
    <div ref={containerRef} className={cn("relative", label && "space-y-1.5", className)}>
      {label && (
        <label
          htmlFor={triggerId}
          className="block text-sm font-medium text-[var(--fg)]"
        >
          {label}
        </label>
      )}

      {name && <input type="hidden" name={name} value={currentValue} />}

      <button
        id={triggerId}
        type="button"
        disabled={disabled}
        role="combobox"
        aria-controls={listboxId}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={ariaLabel ?? label ?? placeholder}
        onKeyDown={handleTriggerKeyDown}
        onClick={() => {
          if (disabled) return;
          const currentIdx = options.findIndex((o) => o.value === currentValue);
          setHighlightedIndex(currentIdx >= 0 ? currentIdx : 0);
          setOpen((prev) => !prev);
        }}
        className={cn(
          "group flex w-full items-center justify-between gap-2 rounded-xl border bg-[var(--surface)] text-left transition-all duration-150",
          "hover:border-[var(--accent)]/60 focus-visible:border-[var(--accent)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]/25",
          "disabled:cursor-not-allowed disabled:opacity-55",
          size === "sm"
            ? "min-h-10 px-3 py-1.5 text-xs font-medium"
            : "min-h-11 px-3.5 py-2.5 text-sm font-medium",
          open
            ? "border-[var(--accent)] ring-2 ring-[var(--accent)]/20"
            : error
              ? "border-red-600 dark:border-red-400"
              : "border-[var(--border)]",
        )}
      >
        <span className="flex min-w-0 flex-1 items-center gap-2">
          {selectedOption?.dotColor && (
            <span
              className="h-2.5 w-2.5 shrink-0 rounded-full ring-1 ring-black/10 dark:ring-white/15"
              style={{ backgroundColor: selectedOption.dotColor }}
              aria-hidden="true"
            />
          )}
          <span
            className={cn(
              "truncate",
              selectedOption ? "text-[var(--fg)]" : "text-[var(--fg-muted)]",
            )}
          >
            {selectedOption ? selectedOption.label : placeholder}
          </span>
        </span>
        <ChevronDown
          className={cn(
            "h-4 w-4 shrink-0 text-[var(--fg-muted)] transition-transform duration-200 group-hover:text-[var(--fg)]",
            open && "rotate-180 text-[var(--accent)]",
          )}
          aria-hidden="true"
        />
      </button>

      {open && (
        <div
          id={listboxId}
          role="listbox"
          aria-label={label ?? ariaLabel ?? "Opções"}
          className={cn(
            "absolute z-50 mt-1.5 max-h-64 min-w-full overflow-y-auto rounded-2xl border border-[var(--border)] bg-[var(--surface)]/98 p-1.5 shadow-xl shadow-black/10 backdrop-blur-xl dark:shadow-black/40",
            align === "right" ? "right-0" : "left-0",
          )}
        >
          {options.length === 0 ? (
            <p className="px-3 py-2 text-xs text-[var(--fg-muted)]">
              Nenhuma opção disponível
            </p>
          ) : (
            options.map((option, idx) => {
              const isSelected = option.value === currentValue;
              const isHighlighted = idx === highlightedIndex;
              return (
                <button
                  key={`${option.value}-${idx}`}
                  type="button"
                  role="option"
                  aria-selected={isSelected}
                  onMouseEnter={() => setHighlightedIndex(idx)}
                  onClick={() => selectValue(option.value)}
                  className={cn(
                    "flex w-full items-center justify-between gap-2.5 rounded-xl px-3 py-2 text-left transition-colors",
                    size === "sm" ? "text-xs" : "text-sm",
                    isSelected
                      ? "bg-[var(--accent)]/12 font-semibold text-[var(--fg)]"
                      : isHighlighted
                        ? "bg-[var(--surface-muted)] text-[var(--fg)]"
                        : "text-[var(--fg)] hover:bg-[var(--surface-muted)]",
                  )}
                >
                  <span className="flex min-w-0 flex-1 items-center gap-2">
                    {option.dotColor && (
                      <span
                        className="h-2.5 w-2.5 shrink-0 rounded-full ring-1 ring-black/10 dark:ring-white/15"
                        style={{ backgroundColor: option.dotColor }}
                        aria-hidden="true"
                      />
                    )}
                    <span className="min-w-0 flex-1">
                      <span className="block truncate">{option.label}</span>
                      {option.description && (
                        <span className="block truncate text-[11px] font-normal text-[var(--fg-muted)]">
                          {option.description}
                        </span>
                      )}
                    </span>
                  </span>
                  {isSelected && (
                    <Check
                      className="h-4 w-4 shrink-0 text-[var(--accent)]"
                      aria-hidden="true"
                    />
                  )}
                </button>
              );
            })
          )}
        </div>
      )}

      {hint && !error && (
        <p className="text-xs text-[var(--fg-muted)]">{hint}</p>
      )}
      {error && (
        <p role="alert" className="text-xs font-medium text-[var(--danger)]">
          {error}
        </p>
      )}
    </div>
  );
}

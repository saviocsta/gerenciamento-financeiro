"use client";

import { Calendar, ChevronLeft, ChevronRight, X } from "lucide-react";
import { type ReactNode, useEffect, useId, useRef, useState } from "react";
import { DirectionalSlide, MotionPopover } from "@/components/motion/primitives";
import { cn } from "@/lib/utils";

const MONTHS_SHORT = [
  "Jan",
  "Fev",
  "Mar",
  "Abr",
  "Mai",
  "Jun",
  "Jul",
  "Ago",
  "Set",
  "Out",
  "Nov",
  "Dez",
] as const;

const MONTHS_FULL = [
  "Janeiro",
  "Fevereiro",
  "Março",
  "Abril",
  "Maio",
  "Junho",
  "Julho",
  "Agosto",
  "Setembro",
  "Outubro",
  "Novembro",
  "Dezembro",
] as const;

export interface MonthPickerProps {
  id?: string;
  name?: string;
  label?: string;
  ariaLabel?: string;
  value: string; // YYYY-MM ou ""
  onChange: (ym: string) => void;
  placeholder?: string;
  hint?: string;
  error?: string;
  allowClear?: boolean;
  hideTriggerClear?: boolean;
  todayLabel?: string;
  clearLabel?: string;
  footerExtra?: ReactNode;
  referenceTodayYm?: string; // YYYY-MM opcional para botão "Este mês"
  size?: "sm" | "md";
  borderless?: boolean;
  className?: string;
  align?: "left" | "right";
}

function formatYmFull(ym: string): string {
  if (!/^\d{4}-\d{2}$/.test(ym)) return "";
  const [y, m] = ym.split("-").map(Number);
  const name = MONTHS_FULL[(m ?? 1) - 1] ?? "";
  return `${name} de ${y}`;
}

export function MonthPicker({
  id,
  name,
  label,
  ariaLabel,
  value,
  onChange,
  placeholder = "Selecionar mês...",
  hint,
  error,
  allowClear = true,
  hideTriggerClear = false,
  todayLabel = "Este mês",
  clearLabel = "Limpar",
  footerExtra,
  referenceTodayYm,
  size = "md",
  borderless = false,
  className,
  align = "left",
}: MonthPickerProps) {
  const autoId = useId();
  const triggerId = id ?? (name ? `${name}-${autoId}` : autoId);
  const containerRef = useRef<HTMLDivElement>(null);

  const now = new Date();
  const fallbackTodayYm =
    referenceTodayYm && /^\d{4}-\d{2}$/.test(referenceTodayYm)
      ? referenceTodayYm
      : `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;

  const parsedYear = /^\d{4}-\d{2}$/.test(value)
    ? Number(value.slice(0, 4))
    : Number(fallbackTodayYm.slice(0, 4));
  const parsedMonth = /^\d{4}-\d{2}$/.test(value)
    ? Number(value.slice(5, 7))
    : null;

  const [open, setOpen] = useState(false);
  const [viewYear, setViewYear] = useState(parsedYear);
  const [yearDirection, setYearDirection] = useState<1 | -1 | 0>(0);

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
      if (e.key === "Escape") setOpen(false);
    }
    document.addEventListener("mousedown", handleOutside);
    document.addEventListener("keydown", handleKey);
    return () => {
      document.removeEventListener("mousedown", handleOutside);
      document.removeEventListener("keydown", handleKey);
    };
  }, [open]);

  function openPopover() {
    setViewYear(parsedYear);
    setOpen((prev) => !prev);
  }

  function handleSelectMonth(monthIdx: number) {
    const nextYm = `${viewYear}-${String(monthIdx + 1).padStart(2, "0")}`;
    onChange(nextYm);
    setOpen(false);
  }

  const displayLabel = formatYmFull(value);

  return (
    <div
      ref={containerRef}
      className={cn("relative", label && "space-y-1.5", className)}
    >
      {label && (
        <label
          htmlFor={triggerId}
          className="block text-sm font-medium text-[var(--fg)]"
        >
          {label}
        </label>
      )}

      {name && <input type="hidden" name={name} value={value} />}

      <div className="relative flex items-center">
        <button
          id={triggerId}
          type="button"
          aria-haspopup="dialog"
          aria-expanded={open}
          aria-label={ariaLabel ?? label ?? placeholder}
          onClick={openPopover}
          className={cn(
            "group flex w-full items-center gap-2 text-left transition-all duration-150",
            borderless
              ? "justify-center rounded-full bg-transparent px-2 py-1.5 text-[14px] font-medium focus-visible:outline-2 focus-visible:outline-[var(--accent)]"
              : cn(
                  "rounded-full border-[0.5px] bg-[var(--surface)] hover:border-[var(--border-strong)] focus-visible:border-[var(--accent)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]/25",
                  size === "sm"
                    ? "min-h-10 px-3.5 py-1.5 text-[12px] font-medium"
                    : "min-h-11 px-4 py-2.5 text-[14px] font-medium",
                  open
                    ? "border-[var(--accent)] ring-2 ring-[var(--accent)]/20"
                    : error
                      ? "border-[var(--danger)]"
                      : "border-[var(--border)]",
                ),
            allowClear && !hideTriggerClear && value ? "pr-9" : "",
          )}
        >
          <Calendar
            className={cn(
              "h-4 w-4 shrink-0 transition-colors",
              open || value
                ? "text-[var(--accent)]"
                : "text-[var(--fg-muted)] group-hover:text-[var(--fg)]",
            )}
            aria-hidden="true"
          />
          <span
            className={cn(
              "truncate tabular-nums",
              displayLabel ? "text-[var(--fg)]" : "text-[var(--fg-muted)]",
            )}
          >
            {displayLabel || placeholder}
          </span>
        </button>

        {allowClear && !hideTriggerClear && value && (
          <button
            type="button"
            aria-label="Limpar mês selecionado"
            onClick={(e) => {
              e.stopPropagation();
              onChange("");
            }}
            className="absolute right-2 inline-flex h-6 w-6 items-center justify-center rounded-lg text-[var(--fg-muted)] transition-colors hover:bg-[var(--surface-muted)] hover:text-[var(--fg)]"
          >
            <X className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        )}
      </div>

      <MotionPopover
        open={open}
        role="dialog"
        ariaLabel="Seletor de mês e ano"
        className={cn(
          "absolute z-50 mt-1.5 w-64 rounded-2xl border border-[var(--border)] bg-[var(--surface)]/98 p-3 shadow-xl shadow-black/15 backdrop-blur-xl dark:shadow-black/45",
          align === "right" ? "right-0" : "left-0",
        )}
      >
        <div className="flex items-center justify-between gap-2 pb-2.5">
          <button
            type="button"
            aria-label="Ano anterior"
            onClick={() => {
              setYearDirection(-1);
              setViewYear((y) => y - 1);
            }}
            className="inline-flex h-8 w-8 items-center justify-center rounded-xl border border-[var(--border)] bg-[var(--bg)] text-[var(--fg-muted)] transition-colors hover:border-[var(--accent)]/50 hover:text-[var(--fg)]"
          >
            <ChevronLeft className="h-4 w-4" aria-hidden="true" />
          </button>
          <span className="text-sm font-bold tabular-nums text-[var(--fg)]">
            {viewYear}
          </span>
          <button
            type="button"
            aria-label="Próximo ano"
            onClick={() => {
              setYearDirection(1);
              setViewYear((y) => y + 1);
            }}
            className="inline-flex h-8 w-8 items-center justify-center rounded-xl border border-[var(--border)] bg-[var(--bg)] text-[var(--fg-muted)] transition-colors hover:border-[var(--accent)]/50 hover:text-[var(--fg)]"
          >
            <ChevronRight className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <DirectionalSlide
          slideKey={viewYear}
          direction={yearDirection}
          distance={14}
          className="grid grid-cols-3 gap-1.5"
        >
          {MONTHS_SHORT.map((shortName, idx) => {
            const ymCandidate = `${viewYear}-${String(idx + 1).padStart(2, "0")}`;
            const isSelected =
              parsedYear === viewYear && parsedMonth === idx + 1 && Boolean(value);
            const isToday = ymCandidate === fallbackTodayYm;

            return (
              <button
                key={shortName}
                type="button"
                onClick={() => handleSelectMonth(idx)}
                className={cn(
                  "min-h-9 rounded-xl px-2 py-1.5 text-xs font-semibold transition-colors",
                  isSelected
                    ? "bg-[var(--accent)] text-[var(--accent-fg)] shadow-xs"
                    : isToday
                      ? "border border-[var(--accent)]/50 bg-[var(--accent)]/10 text-[var(--accent)] hover:bg-[var(--accent)]/20"
                      : "text-[var(--fg)] hover:bg-[var(--surface-muted)]",
                )}
              >
                {shortName}
              </button>
            );
          })}
        </DirectionalSlide>

        <div className="mt-2.5 flex items-center justify-between border-t border-[var(--border)] pt-2">
          <button
            type="button"
            onClick={() => {
              onChange(fallbackTodayYm);
              setOpen(false);
            }}
            className="rounded-lg px-2 py-1 text-[11px] font-semibold text-[var(--accent)] hover:bg-[var(--accent)]/10"
          >
            {todayLabel}
          </button>
          {allowClear && (
            <button
              type="button"
              onClick={() => {
                onChange("");
                setOpen(false);
              }}
              className="rounded-lg px-2 py-1 text-[11px] font-medium text-[var(--fg-muted)] hover:bg-[var(--surface-muted)] hover:text-[var(--fg)]"
            >
              {clearLabel}
            </button>
          )}
        </div>

        {footerExtra && (
          <div className="mt-2 border-t border-[var(--border)] pt-2">
            {footerExtra}
          </div>
        )}
      </MotionPopover>

      {hint && !error && (
        <p className="text-xs text-[var(--fg-muted)]">{hint}</p>
      )}
      {error && (
        <p role="alert" className="anim-shake text-xs font-medium text-[var(--danger)]">
          {error}
        </p>
      )}
    </div>
  );
}

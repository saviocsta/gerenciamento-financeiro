"use client";

import { CalendarDays, ChevronLeft, ChevronRight } from "lucide-react";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { DirectionalSlide, MotionPopover } from "@/components/motion/primitives";
import { cn } from "@/lib/utils";

const WEEKDAYS_PT = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"] as const;
const MONTHS_PT = [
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

export interface DatePickerProps {
  id?: string;
  name?: string;
  label?: string;
  ariaLabel?: string;
  value?: string; // YYYY-MM-DD
  defaultValue?: string; // YYYY-MM-DD
  onChange?: (isoDate: string) => void;
  placeholder?: string;
  hint?: string;
  error?: string;
  required?: boolean;
  size?: "sm" | "md";
  className?: string;
  align?: "left" | "right";
}

function formatBrDate(iso: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return "";
  const [y, m, d] = iso.split("-");
  return `${d}/${m}/${y}`;
}

function toIsoDate(year: number, monthIndex0: number, day: number): string {
  return `${year}-${String(monthIndex0 + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

export function DatePicker({
  id,
  name,
  label,
  ariaLabel,
  value,
  defaultValue,
  onChange,
  placeholder = "Selecionar data...",
  hint,
  error,
  required,
  size = "md",
  className,
  align = "left",
}: DatePickerProps) {
  const autoId = useId();
  const triggerId = id ?? (name ? `${name}-${autoId}` : autoId);
  const isControlled = value !== undefined;
  const [internalValue, setInternalValue] = useState(defaultValue ?? "");
  const currentValue = isControlled ? value : internalValue;

  const now = new Date();
  const todayIso = toIsoDate(now.getFullYear(), now.getMonth(), now.getDate());

  const initialYear = /^\d{4}-\d{2}-\d{2}$/.test(currentValue)
    ? Number(currentValue.slice(0, 4))
    : now.getFullYear();
  const initialMonth0 = /^\d{4}-\d{2}-\d{2}$/.test(currentValue)
    ? Number(currentValue.slice(5, 7)) - 1
    : now.getMonth();

  const [open, setOpen] = useState(false);
  const [viewYear, setViewYear] = useState(initialYear);
  const [viewMonth0, setViewMonth0] = useState(initialMonth0);
  const [monthDirection, setMonthDirection] = useState<1 | -1 | 0>(0);
  const containerRef = useRef<HTMLDivElement>(null);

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

  const calendarCells = useMemo(() => {
    const firstWeekday = new Date(Date.UTC(viewYear, viewMonth0, 1)).getUTCDay();
    const totalDays = new Date(Date.UTC(viewYear, viewMonth0 + 1, 0)).getUTCDate();
    const cells: (number | null)[] = [];
    for (let i = 0; i < firstWeekday; i += 1) cells.push(null);
    for (let d = 1; d <= totalDays; d += 1) cells.push(d);
    return cells;
  }, [viewYear, viewMonth0]);

  function selectDate(nextIso: string) {
    if (!isControlled) setInternalValue(nextIso);
    onChange?.(nextIso);
    setOpen(false);
  }

  function shiftMonth(delta: number) {
    setMonthDirection(delta > 0 ? 1 : -1);
    const dt = new Date(Date.UTC(viewYear, viewMonth0 + delta, 15));
    setViewYear(dt.getUTCFullYear());
    setViewMonth0(dt.getUTCMonth());
  }

  const displayLabel = formatBrDate(currentValue);

  return (
    <div
      ref={containerRef}
      className={cn("relative", label && "space-y-1", className)}
    >
      {label && (
        <label
          htmlFor={triggerId}
          className="block text-[12px] font-normal leading-4 text-[var(--fg-muted)]"
        >
          {label}
        </label>
      )}

      {name && (
        <input
          type="hidden"
          name={name}
          value={currentValue}
          required={required}
        />
      )}

      <button
        id={triggerId}
        type="button"
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label={ariaLabel ?? label ?? placeholder}
        onClick={() => {
          if (!open) {
            setViewYear(initialYear);
            setViewMonth0(initialMonth0);
          }
          setOpen((prev) => !prev);
        }}
        className={cn(
          "group flex w-full items-center justify-between gap-2 rounded-[16px] border-[0.5px] bg-[var(--surface)] text-left transition-all duration-150",
          "hover:border-[var(--accent)]/60 focus-visible:border-[var(--accent)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]/20",
          size === "sm"
            ? "h-10 min-h-10 px-3 text-[12px] font-normal"
            : "h-[46px] min-h-[46px] px-3.5 text-[14px] font-normal",
          open
            ? "border-[var(--accent)] ring-2 ring-[var(--accent)]/20"
            : error
              ? "border-[var(--danger)]"
              : "border-[var(--border)]",
        )}
      >
        <span
          className={cn(
            "truncate tabular-nums",
            displayLabel ? "text-[var(--fg)]" : "text-[var(--fg-muted)]",
          )}
        >
          {displayLabel || placeholder}
        </span>
        <CalendarDays
          className={cn(
            "h-4 w-4 shrink-0 transition-colors",
            open || currentValue
              ? "text-[var(--accent)]"
              : "text-[var(--fg-muted)] group-hover:text-[var(--fg)]",
          )}
          aria-hidden="true"
        />
      </button>

      <MotionPopover
        open={open}
        role="dialog"
        ariaLabel="Calendário de seleção de data"
        className={cn(
          "absolute z-50 mt-1.5 w-72 rounded-[20px] border-[0.5px] border-[var(--border)] bg-[var(--surface)]/98 p-3 shadow-xl shadow-black/15 backdrop-blur-xl dark:shadow-black/45",
          align === "right" ? "right-0" : "left-0",
        )}
      >
        <div className="flex items-center justify-between gap-2 pb-2.5">
          <button
            type="button"
            aria-label="Mês anterior"
            onClick={() => shiftMonth(-1)}
            className="inline-flex h-8 w-8 items-center justify-center rounded-full border-[0.5px] border-[var(--border)] bg-[var(--bg)] text-[var(--fg-muted)] transition-colors hover:border-[var(--accent)]/50 hover:text-[var(--fg)]"
          >
            <ChevronLeft className="h-4 w-4" aria-hidden="true" />
          </button>
          <span className="text-[13px] font-medium text-[var(--fg)]">
            {MONTHS_PT[viewMonth0]} de {viewYear}
          </span>
          <button
            type="button"
            aria-label="Próximo mês"
            onClick={() => shiftMonth(1)}
            className="inline-flex h-8 w-8 items-center justify-center rounded-full border-[0.5px] border-[var(--border)] bg-[var(--bg)] text-[var(--fg-muted)] transition-colors hover:border-[var(--accent)]/50 hover:text-[var(--fg)]"
          >
            <ChevronRight className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <div className="grid grid-cols-7 gap-1 pb-1 text-center text-[10px] font-medium uppercase tracking-wide text-[var(--fg-muted)]">
          {WEEKDAYS_PT.map((wd) => (
            <span key={wd}>{wd}</span>
          ))}
        </div>

        <DirectionalSlide
          slideKey={`${viewYear}-${viewMonth0}`}
          direction={monthDirection}
          distance={14}
          className="grid grid-cols-7 gap-1"
        >
          {calendarCells.map((day, idx) => {
            if (day === null) {
              return <span key={`empty-${idx}`} className="h-8 w-8" />;
            }
            const cellIso = toIsoDate(viewYear, viewMonth0, day);
            const isSelected = cellIso === currentValue;
            const isToday = cellIso === todayIso;
            return (
              <button
                key={cellIso}
                type="button"
                onClick={() => selectDate(cellIso)}
                className={cn(
                  "mx-auto flex h-8 w-8 items-center justify-center rounded-xl text-xs font-semibold tabular-nums transition-colors",
                  isSelected
                    ? "bg-[var(--accent)] text-[var(--accent-fg)] shadow-xs"
                    : isToday
                      ? "border border-[var(--accent)]/60 bg-[var(--accent)]/12 text-[var(--accent)] hover:bg-[var(--accent)]/20"
                      : "text-[var(--fg)] hover:bg-[var(--surface-muted)]",
                )}
              >
                {day}
              </button>
            );
          })}
        </DirectionalSlide>

        <div className="mt-2.5 flex items-center justify-between border-t border-[var(--border)] pt-2">
          <button
            type="button"
            onClick={() => selectDate(todayIso)}
            className="rounded-lg px-2 py-1 text-[11px] font-semibold text-[var(--accent)] hover:bg-[var(--accent)]/10"
          >
            Hoje ({formatBrDate(todayIso)})
          </button>
          <button
            type="button"
            onClick={() => setOpen(false)}
            className="rounded-lg px-2 py-1 text-[11px] font-medium text-[var(--fg-muted)] hover:bg-[var(--surface-muted)] hover:text-[var(--fg)]"
          >
            Fechar
          </button>
        </div>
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

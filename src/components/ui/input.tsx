import type { InputHTMLAttributes } from "react";
import { cn } from "@/lib/utils";

export interface InputProps extends InputHTMLAttributes<HTMLInputElement> {
  label: string;
  error?: string;
  hint?: string;
}

export function Input({
  id,
  name,
  label,
  error,
  hint,
  className,
  ...props
}: InputProps) {
  const inputId = id ?? name;
  const errorId = error ? `${inputId}-error` : undefined;
  const hintId = hint ? `${inputId}-hint` : undefined;

  return (
    <div className="space-y-1">
      <label
        htmlFor={inputId}
        className="block text-[12px] font-normal leading-4 text-[var(--fg-muted)]"
      >
        {label}
      </label>
      <input
        id={inputId}
        name={name}
        aria-invalid={Boolean(error)}
        aria-describedby={[errorId, hintId].filter(Boolean).join(" ") || undefined}
        className={cn(
          "block h-[46px] min-h-[46px] w-full rounded-[16px] border-[0.5px] bg-[var(--surface)] px-3.5 text-[14px] font-normal text-[var(--fg)] placeholder:text-[var(--fg-muted)]/65 transition-[border-color,box-shadow] duration-150",
          "focus:border-[var(--accent)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)]/20",
          error
            ? "border-[var(--danger)]"
            : "border-[var(--border)]",
          className,
        )}
        {...props}
      />
      {hint && !error && (
        <p id={hintId} className="text-[12px] font-normal text-[var(--fg-muted)]">
          {hint}
        </p>
      )}
      {error && (
        <p
          id={errorId}
          role="alert"
          className="anim-shake text-[12px] font-medium text-[var(--danger)]"
        >
          {error}
        </p>
      )}
    </div>
  );
}

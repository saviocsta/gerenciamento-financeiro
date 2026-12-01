import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";

interface EmptyStateProps {
  icon: LucideIcon;
  title: string;
  description: string;
  action?: ReactNode;
  compact?: boolean;
  className?: string;
}

export function EmptyState({
  icon: Icon,
  title,
  description,
  action,
  compact = false,
  className = "",
}: EmptyStateProps) {
  return (
    <div
      className={`anim-rise rounded-2xl border border-dashed border-[var(--border)] bg-[var(--surface)] text-center ${
        compact ? "px-4 py-6" : "px-6 py-9"
      } ${className}`}
    >
      <span
        className={`anim-float mx-auto inline-flex items-center justify-center rounded-2xl bg-[var(--accent)]/10 text-[var(--accent)] ${
          compact ? "h-10 w-10" : "h-12 w-12"
        }`}
      >
        <Icon
          className={compact ? "h-5 w-5" : "h-6 w-6"}
          aria-hidden="true"
        />
      </span>
      <h2
        className={`mt-3 font-bold tracking-tight text-[var(--fg)] ${
          compact ? "text-sm" : "text-base sm:text-lg"
        }`}
      >
        {title}
      </h2>
      <p
        className={`mx-auto mt-1 max-w-md leading-relaxed text-[var(--fg-muted)] ${
          compact ? "text-xs" : "text-xs sm:text-sm"
        }`}
      >
        {description}
      </p>
      {action && (
        <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
          {action}
        </div>
      )}
    </div>
  );
}

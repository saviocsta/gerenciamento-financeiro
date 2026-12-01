"use client";

import { AnimatePresence, motion } from "framer-motion";
import { Loader2 } from "lucide-react";
import type { ButtonHTMLAttributes, ReactNode } from "react";
import { useAppReducedMotion } from "@/components/motion/motion-provider";
import { AnimatedCheckIcon } from "@/components/motion/primitives";
import { DURATION, EASE_ENTER } from "@/lib/motion";
import { cn } from "@/lib/utils";

type ButtonVariant = "primary" | "secondary" | "outline" | "ghost" | "danger";
export type ButtonFeedbackState = "idle" | "success" | "error";

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  loading?: boolean;
  feedbackState?: ButtonFeedbackState;
  fullWidth?: boolean;
  children: ReactNode;
}

const variantClasses: Record<ButtonVariant, string> = {
  primary:
    "bg-[var(--accent)] text-[var(--accent-fg)] hover:opacity-95 shadow-sm",
  secondary:
    "bg-[var(--surface-muted)] text-[var(--fg)] hover:opacity-90 border border-[var(--border)]",
  outline:
    "bg-transparent text-[var(--fg)] border border-[var(--border)] hover:bg-[var(--surface-muted)]",
  ghost:
    "bg-transparent text-[var(--fg-muted)] hover:text-[var(--fg)] hover:bg-[var(--surface-muted)]",
  danger:
    "bg-red-700 text-white hover:bg-red-800 dark:bg-red-600 dark:hover:bg-red-500 shadow-sm",
};

export function Button({
  variant = "primary",
  loading = false,
  feedbackState = "idle",
  fullWidth = false,
  disabled,
  className,
  children,
  ...props
}: ButtonProps) {
  const reducedMotion = useAppReducedMotion();
  const statusIcon = loading
    ? "loading"
    : feedbackState === "success"
      ? "success"
      : null;

  return (
    <button
      disabled={disabled || loading}
      className={cn(
        "inline-flex min-h-11 items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold transition-colors duration-150",
        "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--bg)]",
        "disabled:cursor-not-allowed disabled:opacity-60",
        variantClasses[variant],
        feedbackState === "error" && "anim-shake",
        fullWidth && "w-full",
        className,
      )}
      {...props}
    >
      <AnimatePresence mode="wait" initial={false}>
        {statusIcon === "loading" && (
          <motion.span
            key="btn-loading"
            initial={reducedMotion ? false : { opacity: 0, scale: 0.7 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={reducedMotion ? { opacity: 0 } : { opacity: 0, scale: 0.7 }}
            transition={{ duration: DURATION.fast, ease: EASE_ENTER }}
            className="inline-flex shrink-0 items-center"
          >
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
          </motion.span>
        )}
        {statusIcon === "success" && (
          <motion.span
            key="btn-success"
            initial={reducedMotion ? false : { opacity: 0, scale: 0.75 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={reducedMotion ? { opacity: 0 } : { opacity: 0, scale: 0.75 }}
            transition={{ duration: DURATION.fast, ease: EASE_ENTER }}
            className="inline-flex shrink-0 items-center"
          >
            <AnimatedCheckIcon checked size={16} />
          </motion.span>
        )}
      </AnimatePresence>
      {children}
    </button>
  );
}

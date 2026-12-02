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
    "bg-[var(--fab-bg)] text-[var(--fab-fg)] hover:opacity-95",
  secondary:
    "bg-[var(--active-surface)] text-[var(--accent)] hover:opacity-90 border-[0.5px] border-[var(--border)]",
  outline:
    "bg-transparent text-[var(--fg)] border-[0.5px] border-[var(--border)] hover:bg-[var(--surface-muted)]",
  ghost:
    "bg-transparent text-[var(--fg-muted)] hover:text-[var(--fg)] hover:bg-[var(--surface-muted)]",
  danger:
    "bg-[var(--danger)] text-[#0B1020] hover:opacity-95",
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
        "btn-step inline-flex min-h-11 items-center justify-center gap-2 rounded-full px-4 py-2.5 text-[14px] font-medium transition-colors duration-150",
        "focus-visible:outline-2 focus-visible:outline-[var(--accent)] focus-visible:outline-offset-2",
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

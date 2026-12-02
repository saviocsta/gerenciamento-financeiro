"use client";

import { AnimatePresence, motion } from "framer-motion";
import { Eye, EyeOff } from "lucide-react";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { useAnimatedCents } from "@/components/motion/animated-number";
import { useAppReducedMotion } from "@/components/motion/motion-provider";
import { formatCentsToBrl, type Cents } from "@/lib/finance/money";
import { DURATION, EASE_ENTER, EASE_EXIT } from "@/lib/motion";
import {
  syncAndroidWidget,
  syncScheduledReminders,
} from "@/lib/native/android-bridge";
import {
  buildScheduledReminders,
  loadReminderPreferences,
  type BillReminderInput,
  type CardStatementReminderInput,
} from "@/lib/reminders/scheduler";

export const HIDE_VALUES_STORAGE_KEY = "meu-bolso:hide-values";
export const MASKED_CURRENCY_TEXT = "R$ ••••";

function propagatePrivacyToNative(isHidden: boolean) {
  if (typeof window === "undefined") return;
  try {
    const rawWidget = window.localStorage.getItem(
      "meu-bolso:last-widget-snapshot",
    );
    if (rawWidget) {
      const parsed = JSON.parse(rawWidget) as {
        availablePerDayText?: string;
        cycleLabel?: string;
      };
      void syncAndroidWidget({
        availablePerDayText: parsed.availablePerDayText ?? "R$ 0,00",
        cycleLabel: parsed.cycleLabel ?? "Disponível por dia",
        hidden: isHidden,
      });
    }
  } catch {
    // ignora
  }

  try {
    const prefs = loadReminderPreferences();
    if (!prefs.enabled) return;
    const rawRem = window.localStorage.getItem(
      "meu-bolso:last-reminders-snapshot",
    );
    if (rawRem) {
      const parsed = JSON.parse(rawRem) as {
        bills?: BillReminderInput[];
        cardStatements?: CardStatementReminderInput[];
      };
      const items = buildScheduledReminders({
        bills: parsed.bills ?? [],
        cardStatements: parsed.cardStatements ?? [],
        preferences: prefs,
        nowMs: Date.now(),
        hideValues: isHidden,
      });
      void syncScheduledReminders(items);
    }
  } catch {
    // ignora
  }
}

interface PrivacyContextValue {
  hideValues: boolean;
  setHideValues: (next: boolean) => void;
  toggleHideValues: () => void;
  formatMoney: (cents: Cents, options?: { signed?: boolean; prefix?: string }) => string;
}

const PrivacyContext = createContext<PrivacyContextValue>({
  hideValues: false,
  setHideValues: () => undefined,
  toggleHideValues: () => undefined,
  formatMoney: (cents, options) => {
    const formatted = formatCentsToBrl(cents);
    if (options?.prefix) return `${options.prefix}${formatted}`;
    if (options?.signed && cents > 0) return `+${formatted}`;
    return formatted;
  },
});

export function PrivacyProvider({ children }: { children: ReactNode }) {
  const [hideValues, setHideValuesState] = useState(false);

  // Hidrata preferência salva no cliente após montagem (evita mismatch de SSR)
  useEffect(() => {
    const timer = window.setTimeout(() => {
      try {
        const stored = window.localStorage.getItem(HIDE_VALUES_STORAGE_KEY);
        const isHidden = stored === "1" || stored === "true";
        setHideValuesState(isHidden);
        document.documentElement.setAttribute(
          "data-hide-values",
          isHidden ? "true" : "false",
        );
      } catch {
        // ignora
      }
    }, 0);
    return () => window.clearTimeout(timer);
  }, []);

  const setHideValues = useCallback((next: boolean) => {
    setHideValuesState(next);
    try {
      window.localStorage.setItem(HIDE_VALUES_STORAGE_KEY, next ? "1" : "0");
      document.documentElement.setAttribute(
        "data-hide-values",
        next ? "true" : "false",
      );
    } catch {
      // ignora
    }
    propagatePrivacyToNative(next);
  }, []);

  const toggleHideValues = useCallback(() => {
    setHideValuesState((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem(HIDE_VALUES_STORAGE_KEY, next ? "1" : "0");
        document.documentElement.setAttribute(
          "data-hide-values",
          next ? "true" : "false",
        );
      } catch {
        // ignora
      }
      propagatePrivacyToNative(next);
      return next;
    });
  }, []);

  const formatMoney = useCallback(
    (cents: Cents, options?: { signed?: boolean; prefix?: string }) => {
      if (hideValues) return MASKED_CURRENCY_TEXT;
      const formatted = formatCentsToBrl(cents);
      if (options?.prefix) return `${options.prefix}${formatted}`;
      if (options?.signed && cents > 0) return `+${formatted}`;
      return formatted;
    },
    [hideValues],
  );

  const value = useMemo<PrivacyContextValue>(
    () => ({
      hideValues,
      setHideValues,
      toggleHideValues,
      formatMoney,
    }),
    [hideValues, setHideValues, toggleHideValues, formatMoney],
  );

  return (
    <PrivacyContext.Provider value={value}>{children}</PrivacyContext.Provider>
  );
}

export function usePrivacy() {
  return useContext(PrivacyContext);
}

export function MoneyValue({
  cents,
  signed = false,
  prefix,
  className = "",
  animate = true,
}: {
  cents: Cents;
  signed?: boolean;
  prefix?: string;
  className?: string;
  animate?: boolean;
}) {
  const { hideValues, formatMoney } = usePrivacy();
  const reducedMotion = useAppReducedMotion();
  const animatedCents = useAnimatedCents(cents, hideValues || !animate);

  if (hideValues) {
    return (
      <motion.span
        key="masked"
        initial={reducedMotion ? false : { opacity: 0.4 }}
        animate={{ opacity: 1 }}
        transition={{ duration: DURATION.fast, ease: EASE_ENTER }}
        className={`tabular-nums ${className}`}
      >
        {MASKED_CURRENCY_TEXT}
      </motion.span>
    );
  }

  return (
    <motion.span
      key="visible"
      initial={reducedMotion ? false : { opacity: 0.4 }}
      animate={{ opacity: 1 }}
      transition={{ duration: DURATION.fast, ease: EASE_ENTER }}
      className={`tabular-nums ${className}`}
    >
      {formatMoney(animatedCents, { signed, prefix })}
    </motion.span>
  );
}

export function PrivacyToggleButton({
  compact = false,
  className = "",
}: {
  compact?: boolean;
  className?: string;
}) {
  const { hideValues, toggleHideValues } = usePrivacy();
  const reducedMotion = useAppReducedMotion();

  return (
    <button
      type="button"
      onClick={toggleHideValues}
      aria-pressed={hideValues}
      aria-label={hideValues ? "Mostrar valores" : "Ocultar valores"}
      title={hideValues ? "Mostrar valores" : "Ocultar valores"}
      className={`inline-flex items-center justify-center gap-1.5 rounded-full border-[0.5px] border-[var(--border)] bg-[var(--surface)] text-[var(--fg)] transition-colors hover:border-[var(--border-strong)] hover:bg-[var(--surface-muted)] ${
        compact ? "h-9 w-9 shrink-0" : "min-h-9 px-3 text-[12px] font-medium"
      } ${className}`}
    >
      <AnimatePresence mode="wait" initial={false}>
        {hideValues ? (
          <motion.span
            key="eye-off"
            initial={reducedMotion ? false : { opacity: 0, scale: 0.72, rotate: -18 }}
            animate={{ opacity: 1, scale: 1, rotate: 0 }}
            exit={
              reducedMotion
                ? { opacity: 0, transition: { duration: 0.01 } }
                : {
                    opacity: 0,
                    scale: 0.72,
                    rotate: 18,
                    transition: { duration: DURATION.exit, ease: EASE_EXIT },
                  }
            }
            transition={{ duration: DURATION.fast, ease: EASE_ENTER }}
            className="inline-flex items-center justify-center"
          >
            <EyeOff className="h-4 w-4 text-[var(--accent)]" aria-hidden="true" />
          </motion.span>
        ) : (
          <motion.span
            key="eye-on"
            initial={reducedMotion ? false : { opacity: 0, scale: 0.72, rotate: 18 }}
            animate={{ opacity: 1, scale: 1, rotate: 0 }}
            exit={
              reducedMotion
                ? { opacity: 0, transition: { duration: 0.01 } }
                : {
                    opacity: 0,
                    scale: 0.72,
                    rotate: -18,
                    transition: { duration: DURATION.exit, ease: EASE_EXIT },
                  }
            }
            transition={{ duration: DURATION.fast, ease: EASE_ENTER }}
            className="inline-flex items-center justify-center"
          >
            <Eye className="h-4 w-4 text-[var(--fg-muted)]" aria-hidden="true" />
          </motion.span>
        )}
      </AnimatePresence>
      {!compact && <span>{hideValues ? "Mostrar" : "Ocultar"}</span>}
    </button>
  );
}

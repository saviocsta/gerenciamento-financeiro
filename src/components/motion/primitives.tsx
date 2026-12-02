"use client";

import {
  AnimatePresence,
  motion,
  useDragControls,
  type PanInfo,
} from "framer-motion";
import { AlertCircle, CheckCircle2, Info, ShieldAlert, X } from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";
import {
  claimFirstEntrance,
  useAppReducedMotion,
} from "@/components/motion/motion-provider";
import {
  DURATION,
  EASE_ENTER,
  EASE_EXIT,
  ERROR_SHAKE_KEYFRAMES,
  ERROR_SHAKE_TRANSITION,
  getStaggerDelay,
  SPRING_PILL,
  SPRING_SNAPPY,
  SPRING_SOFT,
  TAP_SCALE,
} from "@/lib/motion";
import { cn } from "@/lib/utils";

/**
 * Painel/Sheet unificado com:
 * - Fundo escurecido com blur gradual
 * - Subida com mola no celular / escala suave no desktop
 * - Saída mais rápida que a entrada
 * - Arrastar para baixo pela alça/cabeçalho para fechar (sem interferir na rolagem interna!)
 * - `role="dialog" aria-modal="true"` (ativa automaticamente a trava de rolagem do fundo)
 */
export function MotionSheet({
  open,
  onClose,
  ariaLabelledBy,
  ariaLabel,
  maxWidthClass = "max-w-lg",
  align = "bottom",
  panelClassName,
  children,
}: {
  open: boolean;
  onClose: () => void;
  ariaLabelledBy?: string;
  ariaLabel?: string;
  maxWidthClass?: string;
  align?: "bottom" | "center" | "top";
  panelClassName?: string;
  children: ReactNode;
}) {
  const reducedMotion = useAppReducedMotion();
  const dragControls = useDragControls();

  useEffect(() => {
    if (!open) return;
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  function handleDragEnd(_event: MouseEvent | TouchEvent | PointerEvent, info: PanInfo) {
    if (info.offset.y > 90 || info.velocity.y > 420) {
      onClose();
    }
  }

  const alignClasses =
    align === "top"
      ? "items-start justify-center px-4 pt-16 sm:pt-20"
      : align === "center"
        ? "items-center justify-center p-4"
        : "items-end justify-center p-0 sm:items-center sm:p-4";

  const roundedClasses =
    align === "bottom" ? "rounded-t-[24px] sm:rounded-[24px]" : "rounded-[24px]";

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          role="dialog"
          aria-modal="true"
          aria-labelledby={ariaLabelledBy}
          aria-label={ariaLabel}
          initial={reducedMotion ? { opacity: 1 } : { opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={
            reducedMotion
              ? { opacity: 0, transition: { duration: 0.01 } }
              : { opacity: 0, transition: { duration: DURATION.exit, ease: EASE_EXIT } }
          }
          transition={{ duration: DURATION.base, ease: EASE_ENTER }}
          onClick={(e) => {
            if (e.target === e.currentTarget) onClose();
          }}
          className={cn(
            "glass-overlay fixed inset-0 z-[80] flex",
            alignClasses,
          )}
        >
          <motion.div
            initial={
              reducedMotion
                ? { opacity: 1 }
                : align === "bottom"
                  ? { opacity: 0, y: 42, scale: 0.985 }
                  : { opacity: 0, y: 12, scale: 0.96 }
            }
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={
              reducedMotion
                ? { opacity: 0, transition: { duration: 0.01 } }
                : align === "bottom"
                  ? {
                      opacity: 0,
                      y: 36,
                      transition: { duration: DURATION.exit, ease: EASE_EXIT },
                    }
                  : {
                      opacity: 0,
                      scale: 0.96,
                      y: 8,
                      transition: { duration: DURATION.exit, ease: EASE_EXIT },
                    }
            }
            transition={reducedMotion ? { duration: 0.01 } : SPRING_SOFT}
            drag={align === "bottom" && !reducedMotion ? "y" : false}
            dragControls={dragControls}
            dragListener={false}
            dragConstraints={{ top: 0, bottom: 0 }}
            dragElastic={{ top: 0, bottom: 0.35 }}
            onDragEnd={handleDragEnd}
            className={cn(
              "glass-panel flex w-full flex-col overflow-hidden shadow-2xl",
              maxWidthClass,
              roundedClasses,
              panelClassName,
            )}
          >
            {align === "bottom" && (
              <div
                onPointerDown={(e) => {
                  if (!reducedMotion) dragControls.start(e);
                }}
                aria-hidden="true"
                className="flex shrink-0 cursor-grab touch-none items-center justify-center pt-2.5 pb-1 active:cursor-grabbing"
              >
                <span className="h-1 w-10 rounded-full bg-[var(--fg-muted)]/35" />
              </div>
            )}
            {children}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

/**
 * Pop-up / dropdown / calendário / seletor com entrada em escala + fade e saída rápida.
 */
export function MotionPopover({
  open,
  children,
  className,
  role,
  id,
  ariaLabel,
  origin = "top",
}: {
  open: boolean;
  children: ReactNode;
  className?: string;
  role?: string;
  id?: string;
  ariaLabel?: string;
  origin?: "top" | "bottom";
}) {
  const reducedMotion = useAppReducedMotion();
  const offsetY = origin === "bottom" ? 6 : -6;

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          id={id}
          role={role}
          aria-label={ariaLabel}
          initial={
            reducedMotion
              ? { opacity: 1 }
              : { opacity: 0, scale: 0.95, y: offsetY }
          }
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={
            reducedMotion
              ? { opacity: 0, transition: { duration: 0.01 } }
              : {
                  opacity: 0,
                  scale: 0.96,
                  y: offsetY,
                  transition: { duration: DURATION.exit, ease: EASE_EXIT },
                }
          }
          transition={{ duration: DURATION.base, ease: EASE_ENTER }}
          style={{
            transformOrigin: origin === "bottom" ? "bottom right" : "top center",
          }}
          className={className}
        >
          {children}
        </motion.div>
      )}
    </AnimatePresence>
  );
}

/**
 * Abas internas com indicador deslizante suave (`layoutId`).
 */
export function AnimatedTabBar<T extends string>({
  layoutId,
  ariaLabel,
  items,
  activeId,
  onSelect,
  className,
  scrollable = false,
}: {
  layoutId: string;
  ariaLabel: string;
  items: readonly { id: T; label: string; icon?: ReactNode }[];
  activeId: T;
  onSelect: (id: T) => void;
  className?: string;
  scrollable?: boolean;
}) {
  const reducedMotion = useAppReducedMotion();

  return (
    <div
      role="tablist"
      aria-label={ariaLabel}
      className={cn(
        "rounded-full border-[0.5px] border-[var(--border)] bg-[var(--surface)] p-1",
        scrollable
          ? "scrollbar-none flex flex-nowrap gap-1 overflow-x-auto"
          : "grid gap-1",
        className,
      )}
      style={
        scrollable
          ? undefined
          : { gridTemplateColumns: `repeat(${items.length}, minmax(0, 1fr))` }
      }
    >
      {items.map((item) => {
        const isActive = item.id === activeId;
        return (
          <button
            key={item.id}
            type="button"
            role="tab"
            aria-selected={isActive}
            onClick={() => onSelect(item.id)}
            className={cn(
              "relative inline-flex min-h-9 items-center justify-center gap-1.5 rounded-full px-3.5 py-1.5 text-[14px] font-medium transition-colors",
              scrollable && "shrink-0 whitespace-nowrap",
              isActive
                ? "text-[var(--accent)]"
                : "font-normal text-[var(--fg-muted)] hover:text-[var(--fg)]",
            )}
          >
            {isActive && (
              <motion.span
                layoutId={layoutId}
                transition={reducedMotion ? { duration: 0.01 } : SPRING_PILL}
                className="absolute inset-0 rounded-full bg-[var(--active-surface)]"
                aria-hidden="true"
              />
            )}
            <span className="relative z-10 inline-flex items-center gap-1.5">
              {item.icon}
              <span>{item.label}</span>
            </span>
          </button>
        );
      })}
    </div>
  );
}

/**
 * Desliza conteúdo horizontalmente seguindo a direção (+1 = avança / -1 = volta).
 * Usado para abas internas, troca de mês e etapas do primeiro uso.
 */
export function DirectionalSlide({
  slideKey,
  direction,
  distance = 20,
  className,
  children,
}: {
  slideKey: string | number;
  direction: 1 | -1 | 0;
  distance?: number;
  className?: string;
  children: ReactNode;
}) {
  const reducedMotion = useAppReducedMotion();

  if (reducedMotion) {
    return <div className={className}>{children}</div>;
  }

  const initialX = direction === 0 ? 0 : direction * distance;

  return (
    <AnimatePresence mode="wait" initial={false}>
      <motion.div
        key={slideKey}
        initial={{ opacity: 0, x: initialX }}
        animate={{ opacity: 1, x: 0 }}
        exit={{
          opacity: 0,
          x: direction === 0 ? 0 : -direction * Math.round(distance * 0.65),
          transition: { duration: DURATION.exit, ease: EASE_EXIT },
        }}
        transition={{ duration: DURATION.base, ease: EASE_ENTER }}
        className={className}
      >
        {children}
      </motion.div>
    </AnimatePresence>
  );
}

/**
 * Expansão/recolhimento suave de altura + opacidade para detalhes de cards,
 * linhas expansíveis e campos condicionais em formulários.
 */
export function CollapsibleSection({
  open,
  className,
  children,
}: {
  open: boolean;
  className?: string;
  children: ReactNode;
}) {
  const reducedMotion = useAppReducedMotion();

  return (
    <AnimatePresence initial={false}>
      {open && (
        <motion.div
          initial={reducedMotion ? { opacity: 1 } : { height: 0, opacity: 0 }}
          animate={{ height: "auto", opacity: 1 }}
          exit={
            reducedMotion
              ? { opacity: 0, transition: { duration: 0.01 } }
              : {
                  height: 0,
                  opacity: 0,
                  transition: { duration: DURATION.exit, ease: EASE_EXIT },
                }
          }
          transition={{ duration: DURATION.base, ease: EASE_ENTER }}
          className={cn("overflow-hidden", className)}
        >
          {children}
        </motion.div>
      )}
    </AnimatePresence>
  );
}

/**
 * Ícone de check SVG desenhado suavemente (para marcar como pago e confirmar salvamento).
 */
export function AnimatedCheckIcon({
  checked,
  size = 18,
  className,
}: {
  checked: boolean;
  size?: number;
  className?: string;
}) {
  const reducedMotion = useAppReducedMotion();

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
      className={className}
    >
      <circle
        cx="12"
        cy="12"
        r="9.5"
        stroke="currentColor"
        strokeWidth="2"
        className={checked ? "opacity-100" : "opacity-65"}
      />
      <AnimatePresence initial={false}>
        {checked && (
          <motion.path
            d="M7.5 12.5L10.6 15.6L16.8 9"
            stroke="currentColor"
            strokeWidth="2.3"
            strokeLinecap="round"
            strokeLinejoin="round"
            initial={reducedMotion ? { pathLength: 1 } : { pathLength: 0 }}
            animate={{ pathLength: 1 }}
            exit={reducedMotion ? { opacity: 0 } : { pathLength: 0, opacity: 0 }}
            transition={{ duration: DURATION.base, ease: EASE_ENTER }}
          />
        )}
      </AnimatePresence>
    </svg>
  );
}

/**
 * Barra de progresso com preenchimento GPU (`scaleX`, 60fps) em até 550ms.
 */
export function AnimatedProgressBar({
  percent,
  trackClassName,
  fillClassName,
  trackStyle,
  fillStyle,
  ariaLabel,
}: {
  percent: number;
  trackClassName?: string;
  fillClassName?: string;
  trackStyle?: React.CSSProperties;
  fillStyle?: React.CSSProperties;
  ariaLabel?: string;
}) {
  const reducedMotion = useAppReducedMotion();
  const clamped = Math.max(0, Math.min(100, percent));

  return (
    <div
      role="progressbar"
      aria-valuenow={Math.round(clamped)}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-label={ariaLabel}
      className={cn(
        "h-2 w-full overflow-hidden rounded-full bg-[var(--surface-muted)]",
        trackClassName,
      )}
      style={trackStyle}
    >
      <motion.div
        initial={reducedMotion ? { scaleX: clamped / 100 } : { scaleX: 0 }}
        animate={{ scaleX: clamped / 100 }}
        transition={
          reducedMotion
            ? { duration: 0.01 }
            : { duration: DURATION.chart, ease: EASE_ENTER }
        }
        style={{
          transformOrigin: "left center",
          ...fillStyle,
        }}
        className={cn("h-full w-full rounded-full bg-[var(--accent)]", fillClassName)}
      />
    </div>
  );
}

/**
 * Entrada escalonada de cards (40ms entre itens, máx. 300ms).
 * Quando `onceKey` é informado, nunca repete a animação de entrada ao atualizar a tela.
 */
export function StaggerCard({
  index = 0,
  onceKey,
  className,
  children,
}: {
  index?: number;
  onceKey?: string;
  className?: string;
  children: ReactNode;
}) {
  const reducedMotion = useAppReducedMotion();
  const [shouldAnimate] = useState<boolean>(() =>
    onceKey ? claimFirstEntrance(onceKey) : true,
  );

  if (reducedMotion || !shouldAnimate) {
    return <div className={className}>{children}</div>;
  }

  return (
    <motion.div
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{
        duration: DURATION.base,
        delay: getStaggerDelay(index),
        ease: EASE_ENTER,
      }}
      className={className}
    >
      {children}
    </motion.div>
  );
}

/**
 * Chave (Switch) animada com deslize em mola suave.
 */
export function AnimatedSwitch({
  checked,
  onToggle,
  disabled,
  ariaLabel,
  activeColorClass = "bg-[var(--accent)]",
}: {
  checked: boolean;
  onToggle: () => void;
  disabled?: boolean;
  ariaLabel?: string;
  activeColorClass?: string;
}) {
  const reducedMotion = useAppReducedMotion();

  return (
    <motion.button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={ariaLabel}
      disabled={disabled}
      whileTap={reducedMotion ? undefined : { scale: TAP_SCALE }}
      onClick={onToggle}
      className={cn(
        "relative inline-flex h-6 w-11 shrink-0 items-center rounded-full p-0.5 transition-colors disabled:opacity-50",
        checked ? activeColorClass : "bg-[var(--border)]",
      )}
    >
      <motion.span
        layout
        transition={reducedMotion ? { duration: 0.01 } : SPRING_SNAPPY}
        className={cn(
          "h-5 w-5 rounded-full bg-white shadow-xs",
          checked ? "ml-auto" : "mr-auto",
        )}
      />
    </motion.button>
  );
}

/**
 * Aviso flutuante que entra, sai sozinho e NÃO empurra o conteúdo da tela.
 */
export function FloatingToast({
  message,
  variant = "success",
  onDismiss,
  action,
  autoHideMs = 4500,
}: {
  message: string | null;
  variant?: "success" | "error" | "info" | "warning";
  onDismiss: () => void;
  action?: ReactNode;
  autoHideMs?: number;
}) {
  const reducedMotion = useAppReducedMotion();

  useEffect(() => {
    if (!message || autoHideMs <= 0) return;
    const timer = window.setTimeout(onDismiss, autoHideMs);
    return () => window.clearTimeout(timer);
  }, [message, autoHideMs, onDismiss]);

  const variantStyles = {
    success:
      "border-emerald-500/40 bg-emerald-50/95 text-emerald-950 dark:bg-emerald-950/92 dark:text-emerald-100",
    error:
      "border-red-500/45 bg-red-50/95 text-red-950 dark:bg-red-950/92 dark:text-red-100",
    warning:
      "border-amber-500/45 bg-amber-50/95 text-amber-950 dark:bg-amber-950/92 dark:text-amber-100",
    info:
      "border-sky-500/40 bg-sky-50/95 text-sky-950 dark:bg-sky-950/92 dark:text-sky-100",
  } as const;

  const Icon =
    variant === "error"
      ? AlertCircle
      : variant === "warning"
        ? ShieldAlert
        : variant === "info"
          ? Info
          : CheckCircle2;

  return (
    <div
      aria-live={variant === "error" ? "assertive" : "polite"}
      className="pointer-events-none fixed inset-x-3 top-18 z-[65] flex justify-center lg:left-64 lg:top-4"
    >
      <AnimatePresence>
        {message && (
          <motion.div
            key={`${variant}:${message}`}
            role={variant === "error" ? "alert" : "status"}
            initial={
              reducedMotion
                ? { opacity: 1 }
                : { opacity: 0, y: -14, scale: 0.96 }
            }
            animate={
              variant === "error" && !reducedMotion
                ? {
                    opacity: 1,
                    y: 0,
                    scale: 1,
                    x: [...ERROR_SHAKE_KEYFRAMES],
                  }
                : { opacity: 1, y: 0, scale: 1 }
            }
            exit={
              reducedMotion
                ? { opacity: 0, transition: { duration: 0.01 } }
                : {
                    opacity: 0,
                    y: -10,
                    scale: 0.97,
                    transition: { duration: DURATION.exit, ease: EASE_EXIT },
                  }
            }
            transition={
              variant === "error" && !reducedMotion
                ? {
                    x: ERROR_SHAKE_TRANSITION,
                    opacity: { duration: DURATION.base, ease: EASE_ENTER },
                    y: SPRING_SOFT,
                    scale: SPRING_SOFT,
                  }
                : SPRING_SOFT
            }
            className={cn(
              "pointer-events-auto flex w-full max-w-md items-center gap-2.5 rounded-2xl border px-4 py-3 text-xs font-medium shadow-xl backdrop-blur-xl sm:text-sm",
              variantStyles[variant],
            )}
          >
            <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span className="min-w-0 flex-1 leading-snug">{message}</span>
            {action}
            <button
              type="button"
              onClick={onDismiss}
              aria-label="Fechar aviso"
              className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg opacity-75 hover:bg-black/10 hover:opacity-100 dark:hover:bg-white/10"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

"use client";

import { AnimatePresence, motion } from "framer-motion";
import {
  AlertTriangle,
  ChevronRight,
  Circle,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  X,
} from "lucide-react";
import Link from "next/link";
import { useMemo, useState, useTransition } from "react";
import { toggleTransactionStatusAction } from "@/app/actions/transactions";
import { useAppReducedMotion } from "@/components/motion/motion-provider";
import {
  AnimatedCheckIcon,
  AnimatedProgressBar,
  CollapsibleSection,
  FloatingToast,
  MotionSheet,
} from "@/components/motion/primitives";
import { usePrivacy } from "@/components/privacy/privacy-provider";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { HolidayEntry } from "@/lib/finance/business-days";
import { CategoryIcon } from "@/lib/finance/category-icons";
import { formatIsoDateBr } from "@/lib/finance/dates";
import { parseBrlToCents, type Cents } from "@/lib/finance/money";
import { evaluateCanIBuy } from "@/lib/finance/monthly-summary";
import type {
  CycleTransactionItem,
  PayEventItem,
  ResolvedPayScheduleInput,
} from "@/lib/finance/pay-cycles";
import { DURATION, EASE_ENTER, EASE_EXIT } from "@/lib/motion";

export interface UpcomingBillItem {
  id: string;
  description: string;
  date: string;
  amountCents: Cents;
  categoryName: string;
  categoryIcon: string;
  categoryColor: string;
  isMandatory: boolean;
  isCardStatement?: boolean;
  href?: string;
}

export function CycleProgressStrip({
  totalDays,
  remainingDays,
  cycleStartDate,
  nextPayDate,
  pendingBillsInCycleCount,
  pendingBillsInCycleCents,
}: {
  totalDays: number;
  remainingDays: number;
  cycleStartDate: string;
  nextPayDate: string;
  pendingBillsInCycleCount: number;
  pendingBillsInCycleCents: Cents;
}) {
  const { formatMoney } = usePrivacy();
  const safeTotal = Math.max(1, totalDays);
  const elapsedDays = Math.max(0, Math.min(safeTotal, safeTotal - remainingDays));
  const progressPct = Math.round((elapsedDays / safeTotal) * 100);

  return (
    <div className="mt-4 space-y-2">
      <div className="flex items-center justify-between gap-2 text-[12px] font-normal tabular-nums text-[var(--fg-muted)]">
        <span>
          {formatIsoDateBr(cycleStartDate)} → {formatIsoDateBr(nextPayDate)}
        </span>
        <span className="font-medium text-[var(--fg)]">
          Faltam {remainingDays} {remainingDays === 1 ? "dia" : "dias"}
        </span>
      </div>
      <AnimatedProgressBar
        percent={Math.max(4, progressPct)}
        trackClassName="h-1.5 bg-[var(--active-surface)]"
        fillClassName="bg-[var(--accent)]"
        ariaLabel="Tempo decorrido no ciclo até o próximo pagamento"
      />
      {pendingBillsInCycleCount > 0 && (
        <p className="text-[12px] font-normal tabular-nums text-[var(--fg-muted)]">
          Já desconta {pendingBillsInCycleCount}{" "}
          {pendingBillsInCycleCount === 1 ? "conta pendente" : "contas pendentes"} (
          {formatMoney(pendingBillsInCycleCents)}) até o próximo pagamento.
        </p>
      )}
    </div>
  );
}

export function UpcomingBillsCard({
  planId,
  bills,
  totalPendingCount,
  todayIso,
}: {
  planId: string;
  bills: UpcomingBillItem[];
  totalPendingCount?: number;
  todayIso: string;
}) {
  const { formatMoney } = usePrivacy();
  const reducedMotion = useAppReducedMotion();
  const [paidIds, setPaidIds] = useState<Record<string, boolean>>({});
  const [justCheckedId, setJustCheckedId] = useState<string | null>(null);
  const [lastMarked, setLastMarked] = useState<UpcomingBillItem | null>(null);
  const [isPending, startTransition] = useTransition();

  const visibleBills = bills.filter((b) => !paidIds[b.id]);
  const paidCountDelta = Object.values(paidIds).filter(Boolean).length;
  const effectiveTotal = Math.max(
    visibleBills.length,
    (totalPendingCount ?? bills.length) - paidCountDelta,
  );

  function handleMarkPaid(bill: UpcomingBillItem) {
    if (bill.isCardStatement) return;
    setJustCheckedId(bill.id);
    window.setTimeout(() => {
      setPaidIds((prev) => ({ ...prev, [bill.id]: true }));
      setJustCheckedId(null);
    }, reducedMotion ? 0 : 280);
    setLastMarked(bill);
    startTransition(async () => {
      const res = await toggleTransactionStatusAction(planId, bill.id);
      if (!res.ok) {
        setPaidIds((prev) => ({ ...prev, [bill.id]: false }));
        setLastMarked(null);
      }
    });
  }

  function handleUndo() {
    if (!lastMarked) return;
    const target = lastMarked;
    setPaidIds((prev) => ({ ...prev, [target.id]: false }));
    setLastMarked(null);
    startTransition(async () => {
      await toggleTransactionStatusAction(planId, target.id);
    });
  }

  if (bills.length === 0) return null;

  return (
    <>
      <FloatingToast
        message={
          lastMarked
            ? `${lastMarked.description} marcada como paga.`
            : null
        }
        variant="success"
        onDismiss={() => setLastMarked(null)}
        action={
          lastMarked ? (
            <button
              type="button"
              disabled={isPending}
              onClick={handleUndo}
              className="inline-flex shrink-0 items-center gap-1 rounded-full bg-[var(--surface)] px-3 py-1 text-[12px] font-medium text-[var(--fg)] hover:bg-[var(--surface-muted)]"
            >
              <RotateCcw className="h-3 w-3" aria-hidden="true" />
              Desfazer
            </button>
          ) : undefined
        }
      />

      <section
        aria-label="Próximas contas a pagar"
        className="mb-list-card p-4 sm:p-5"
      >
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-[15px] font-medium text-[var(--fg)]">
            Próximas contas
          </h2>
          <Link
            href="/lancamentos"
            className="text-[12px] font-medium text-[var(--accent)] hover:underline"
          >
            Ver todas ({effectiveTotal})
          </Link>
        </div>

        {visibleBills.length === 0 ? (
          <p className="anim-fade mt-3 text-[12px] font-normal text-[var(--fg-muted)]">
            Tudo em dia nas próximas contas!
          </p>
        ) : (
          <ul className="mt-3 divide-y-[0.5px] divide-[var(--border)]">
            <AnimatePresence initial={false}>
              {visibleBills.map((bill) => {
                const isOverdue = bill.date < todayIso;
                const isToday = bill.date === todayIso;
                const isChecking = justCheckedId === bill.id;
                return (
                  <motion.li
                    key={bill.id}
                    layout={reducedMotion ? false : "position"}
                    initial={reducedMotion ? false : { opacity: 0, y: -6 }}
                    animate={{ opacity: isChecking ? 0.45 : 1, y: 0 }}
                    exit={
                      reducedMotion
                        ? { opacity: 0, transition: { duration: 0.01 } }
                        : {
                            opacity: 0,
                            x: 18,
                            transition: {
                              duration: DURATION.exit,
                              ease: EASE_EXIT,
                            },
                          }
                    }
                    transition={{ duration: DURATION.base, ease: EASE_ENTER }}
                    className="flex items-center justify-between gap-3 py-3 first:pt-0 last:pb-0 transition-opacity"
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <span
                        className="inline-flex h-[38px] w-[38px] shrink-0 items-center justify-center rounded-[12px]"
                        style={{
                          backgroundColor: `${bill.categoryColor}29`,
                          color: bill.categoryColor,
                        }}
                        aria-hidden="true"
                      >
                        <CategoryIcon
                          icon={bill.categoryIcon}
                          name={bill.categoryName}
                          className="h-[18px] w-[18px]"
                        />
                      </span>
                      <div className="min-w-0">
                        <p
                          className={`truncate text-[14px] font-medium text-[var(--fg)] ${
                            isChecking ? "line-through" : ""
                          }`}
                        >
                          {bill.description}
                        </p>
                        <p className="mt-0.5 truncate text-[12px] font-normal tabular-nums text-[var(--fg-muted)]">
                          <span
                            className={
                              isOverdue
                                ? "font-medium text-[var(--danger)]"
                                : isToday
                                  ? "font-medium text-amber-400"
                                  : ""
                            }
                          >
                            {isOverdue
                              ? `${bill.isCardStatement ? "Vencida" : "Atrasada"} · ${formatIsoDateBr(bill.date)}`
                              : isToday
                                ? "Vence hoje"
                                : bill.isCardStatement
                                  ? `Vence ${formatIsoDateBr(bill.date)}`
                                  : formatIsoDateBr(bill.date)}
                          </span>
                          {" · "}
                          {bill.categoryName}
                        </p>
                      </div>
                    </div>

                    <div className="flex shrink-0 items-center gap-2.5">
                      <span className="text-[14px] font-medium tabular-nums text-[var(--danger)]">
                        {formatMoney(bill.amountCents, { prefix: "-" })}
                      </span>
                      {bill.isCardStatement ? (
                        <Link
                          href={bill.href ?? "/categorias?aba=cartoes"}
                          title="Ver fatura do cartão"
                          aria-label={`Ver ${bill.description}`}
                          className="inline-flex h-8 w-8 items-center justify-center rounded-full text-[var(--fg-muted)] transition-colors hover:bg-[var(--surface-muted)] hover:text-[var(--accent)]"
                        >
                          <ChevronRight className="h-[18px] w-[18px]" aria-hidden="true" />
                        </Link>
                      ) : (
                        <button
                          type="button"
                          disabled={isPending || isChecking}
                          onClick={() => handleMarkPaid(bill)}
                          title="Marcar como paga"
                          aria-label={`Marcar ${bill.description} como paga`}
                          className={`inline-flex h-8 w-8 items-center justify-center rounded-full transition-colors ${
                            isChecking
                              ? "text-[var(--success)]"
                              : "text-[var(--fg-muted)] hover:text-[var(--success)]"
                          }`}
                        >
                          {isChecking ? (
                            <AnimatedCheckIcon checked size={18} />
                          ) : (
                            <Circle className="h-[18px] w-[18px]" strokeWidth={1.6} aria-hidden="true" />
                          )}
                        </button>
                      )}
                    </div>
                  </motion.li>
                );
              })}
            </AnimatePresence>
          </ul>
        )}
      </section>
    </>
  );
}

export function CanIBuyButton({
  initialBalanceCents,
  initialBalanceDate,
  referenceDate,
  schedules,
  manualEvents,
  transactions,
  customHolidays,
}: {
  initialBalanceCents: Cents;
  initialBalanceDate: string;
  referenceDate: string;
  schedules: ResolvedPayScheduleInput[];
  manualEvents: PayEventItem[];
  transactions: (CycleTransactionItem & { installmentTotal?: number | null })[];
  customHolidays: HolidayEntry[];
}) {
  const { formatMoney } = usePrivacy();
  const [open, setOpen] = useState(false);
  const [amountInput, setAmountInput] = useState("");
  const [installments, setInstallments] = useState(1);

  const parsedAmountCents = useMemo(() => {
    if (!amountInput.trim()) return 0;
    try {
      return Math.max(0, parseBrlToCents(amountInput));
    } catch {
      return 0;
    }
  }, [amountInput]);

  const evaluation = useMemo(() => {
    if (parsedAmountCents <= 0) return null;
    return evaluateCanIBuy({
      amountCents: parsedAmountCents,
      installments,
      initialBalanceCents,
      initialBalanceDate,
      referenceDate,
      schedules,
      manualEvents,
      transactions,
      customHolidays,
    });
  }, [
    parsedAmountCents,
    installments,
    initialBalanceCents,
    initialBalanceDate,
    referenceDate,
    schedules,
    manualEvents,
    transactions,
    customHolidays,
  ]);

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="btn-step inline-flex min-h-9 shrink-0 items-center gap-1.5 rounded-full border-[0.5px] border-[var(--accent)]/35 bg-[var(--active-surface)] px-3.5 py-2 text-[12px] font-medium text-[var(--accent)] hover:border-[var(--accent)]/60"
      >
        Posso comprar?
      </button>

      <MotionSheet
        open={open}
        onClose={() => setOpen(false)}
        ariaLabelledBy="can-i-buy-title"
        maxWidthClass="max-w-md"
      >
        <div className="shrink-0 border-b-[0.5px] border-[var(--border)] px-5 pb-3.5 pt-3 sm:px-6 sm:pt-5">
          <div className="flex items-center justify-between gap-2">
            <h2
              id="can-i-buy-title"
              className="inline-flex items-center gap-2 text-[16px] font-medium text-[var(--fg)]"
            >
              <Sparkles className="h-4 w-4 text-[var(--accent)]" aria-hidden="true" />
              Posso comprar?
            </h2>
            <button
              type="button"
              aria-label="Fechar"
              onClick={() => setOpen(false)}
              className="rounded-full p-1.5 text-[var(--fg-muted)] hover:bg-[var(--surface-muted)]"
            >
              <X className="h-5 w-5" aria-hidden="true" />
            </button>
          </div>
          <p className="mt-1 text-[12px] font-normal text-[var(--fg-muted)]">
            Simule na hora o impacto no seu ciclo atual e nos próximos meses
            sem salvar nada.
          </p>
        </div>

        <div className="panel-scroll-body space-y-3 px-5 py-4 sm:px-6">
          <Input
            name="canIBuyAmount"
            label="Valor da compra (R$)"
            inputMode="decimal"
            placeholder="250,00"
            value={amountInput}
            onChange={(e) => setAmountInput(e.target.value)}
            autoFocus
          />

          <div className="space-y-1.5">
            <span className="block text-[12px] font-medium text-[var(--fg)]">
              Parcelamento
            </span>
            <div className="flex flex-wrap gap-1.5">
              {[1, 2, 3, 6, 10, 12].map((n) => (
                <button
                  key={n}
                  type="button"
                  onClick={() => setInstallments(n)}
                  className={`min-h-8 rounded-full px-3 text-[12px] font-medium transition-colors ${
                    installments === n
                      ? "bg-[var(--active-surface)] text-[var(--accent)] border-[0.5px] border-[var(--accent)]/40"
                      : "border-[0.5px] border-[var(--border)] bg-[var(--bg)] text-[var(--fg-muted)] hover:text-[var(--fg)]"
                  }`}
                >
                  {n === 1 ? "À vista" : `${n}x`}
                </button>
              ))}
            </div>
          </div>

          <CollapsibleSection open={Boolean(evaluation)}>
            {evaluation && (
              <div
                className={`rounded-[20px] border-[0.5px] p-4 text-[12px] ${
                  evaluation.verdict === "safe"
                    ? "border-[var(--success)]/35 bg-[var(--success)]/10 text-[var(--success)]"
                    : evaluation.verdict === "caution"
                      ? "border-amber-400/35 bg-amber-400/10 text-amber-300"
                      : "border-[var(--danger)]/35 bg-[var(--danger)]/10 text-[var(--danger)]"
                }`}
              >
                <div className="flex items-center gap-2 text-[14px] font-medium">
                  {evaluation.verdict === "safe" ? (
                    <ShieldCheck className="h-4 w-4 shrink-0" aria-hidden="true" />
                  ) : evaluation.verdict === "caution" ? (
                    <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
                  ) : (
                    <ShieldAlert className="h-4 w-4 shrink-0" aria-hidden="true" />
                  )}
                  <span>{evaluation.headline}</span>
                </div>
                <p className="mt-1.5 leading-relaxed text-[var(--fg)]/85">
                  {evaluation.explanation}
                </p>
                <div className="mt-3 grid grid-cols-2 gap-2 border-t-[0.5px] border-current/15 pt-2.5 tabular-nums">
                  <div>
                    <p className="text-[12px] text-[var(--fg-muted)]">
                      {installments === 1 ? "Valor" : `Parcela (${installments}x)`}
                    </p>
                    <p className="text-[14px] font-medium text-[var(--fg)]">
                      {formatMoney(evaluation.installmentAmountCents)}
                    </p>
                  </div>
                  <div>
                    <p className="text-[12px] text-[var(--fg-muted)]">Nova sobra no ciclo</p>
                    <p className="text-[14px] font-medium text-[var(--fg)]">
                      {formatMoney(evaluation.newRemainingInCycleCents)}
                    </p>
                  </div>
                </div>
              </div>
            )}
          </CollapsibleSection>
        </div>

        <div className="flex shrink-0 justify-end gap-2 border-t-[0.5px] border-[var(--border)] px-5 py-3.5 sm:px-6">
          <Button
            type="button"
            variant="outline"
            onClick={() => setOpen(false)}
          >
            Fechar
          </Button>
        </div>
      </MotionSheet>
    </>
  );
}

"use client";

import {
  AlertTriangle,
  CalendarClock,
  CheckCircle2,
  HelpCircle,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  X,
} from "lucide-react";
import Link from "next/link";
import { useMemo, useState, useTransition } from "react";
import { toggleTransactionStatusAction } from "@/app/actions/transactions";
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

export interface UpcomingBillItem {
  id: string;
  description: string;
  date: string;
  amountCents: Cents;
  categoryName: string;
  categoryIcon: string;
  categoryColor: string;
  isMandatory: boolean;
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
    <div className="mt-3 space-y-1.5">
      <div className="flex items-center justify-between gap-2 text-[11px] tabular-nums text-[var(--fg-muted)]">
        <span className="inline-flex items-center gap-1">
          <CalendarClock className="h-3.5 w-3.5 text-[var(--accent)]" aria-hidden="true" />
          Ciclo: {formatIsoDateBr(cycleStartDate)} → {formatIsoDateBr(nextPayDate)}
        </span>
        <span className="font-semibold text-[var(--fg)]">
          Faltam {remainingDays} {remainingDays === 1 ? "dia" : "dias"}
        </span>
      </div>
      <div
        role="progressbar"
        aria-valuenow={progressPct}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-label="Tempo decorrido no ciclo até o próximo pagamento"
        className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--surface-muted)]"
      >
        <div
          className="h-full rounded-full bg-[var(--accent)] transition-all duration-300"
          style={{ width: `${Math.max(4, progressPct)}%` }}
        />
      </div>
      {pendingBillsInCycleCount > 0 && (
        <p className="text-[11px] tabular-nums text-[var(--fg-muted)]">
          Já desconta {pendingBillsInCycleCount}{" "}
          {pendingBillsInCycleCount === 1 ? "conta pendente" : "contas pendentes"} (
          {formatMoney(pendingBillsInCycleCents)}) até o próximo pagamento.
        </p>
      )}
    </div>
  );
}

export function UpcomingBillsCard({
  bills,
  todayIso,
}: {
  bills: UpcomingBillItem[];
  todayIso: string;
}) {
  const { formatMoney } = usePrivacy();
  const [paidIds, setPaidIds] = useState<Record<string, boolean>>({});
  const [lastMarked, setLastMarked] = useState<UpcomingBillItem | null>(null);
  const [isPending, startTransition] = useTransition();

  const visibleBills = bills.filter((b) => !paidIds[b.id]);

  function handleMarkPaid(bill: UpcomingBillItem) {
    setPaidIds((prev) => ({ ...prev, [bill.id]: true }));
    setLastMarked(bill);
    startTransition(async () => {
      const res = await toggleTransactionStatusAction(bill.id, "paid");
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
      await toggleTransactionStatusAction(target.id, "pending");
    });
  }

  if (bills.length === 0) return null;

  return (
    <section
      aria-label="Próximas contas a pagar"
      className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 shadow-xs sm:p-5"
    >
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-sm font-bold text-[var(--fg)]">
          Próximas contas
        </h2>
        <Link
          href="/lancamentos"
          className="text-xs font-semibold text-[var(--accent)] hover:underline"
        >
          Ver todas
        </Link>
      </div>

      {lastMarked && (
        <div className="anim-fade mt-2.5 flex items-center justify-between gap-2 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-700 dark:text-emerald-300">
          <span className="truncate">
            <strong>{lastMarked.description}</strong> marcada como paga.
          </span>
          <button
            type="button"
            disabled={isPending}
            onClick={handleUndo}
            className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-[var(--surface)] px-2 py-1 text-[11px] font-bold text-[var(--fg)] hover:bg-[var(--surface-muted)]"
          >
            <RotateCcw className="h-3 w-3" aria-hidden="true" />
            Desfazer
          </button>
        </div>
      )}

      {visibleBills.length === 0 ? (
        <p className="mt-3 text-xs text-[var(--fg-muted)]">
          Tudo em dia nas próximas contas!
        </p>
      ) : (
        <ul className="mt-3 divide-y divide-[var(--border)]">
          {visibleBills.map((bill) => {
            const isOverdue = bill.date < todayIso;
            const isToday = bill.date === todayIso;
            return (
              <li
                key={bill.id}
                className="flex items-center justify-between gap-2.5 py-2.5 first:pt-0 last:pb-0"
              >
                <div className="flex min-w-0 items-center gap-2.5">
                  <span
                    className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-xl"
                    style={{
                      backgroundColor: `${bill.categoryColor}1A`,
                      color: bill.categoryColor,
                    }}
                    aria-hidden="true"
                  >
                    <CategoryIcon
                      icon={bill.categoryIcon}
                      name={bill.categoryName}
                      className="h-4 w-4"
                    />
                  </span>
                  <div className="min-w-0">
                    <p className="truncate text-xs font-bold text-[var(--fg)] sm:text-sm">
                      {bill.description}
                    </p>
                    <p className="text-[11px] tabular-nums text-[var(--fg-muted)]">
                      <span
                        className={
                          isOverdue
                            ? "font-semibold text-[var(--danger)]"
                            : isToday
                              ? "font-semibold text-amber-600 dark:text-amber-400"
                              : ""
                        }
                      >
                        {isOverdue
                          ? `Atrasada · ${formatIsoDateBr(bill.date)}`
                          : isToday
                            ? "Vence hoje"
                            : formatIsoDateBr(bill.date)}
                      </span>
                      {" · "}
                      {bill.categoryName}
                    </p>
                  </div>
                </div>

                <div className="flex shrink-0 items-center gap-2">
                  <span className="text-xs font-bold tabular-nums text-[var(--danger)] sm:text-sm">
                    {formatMoney(bill.amountCents, { prefix: "-" })}
                  </span>
                  <button
                    type="button"
                    disabled={isPending}
                    onClick={() => handleMarkPaid(bill)}
                    title="Marcar como paga"
                    aria-label={`Marcar ${bill.description} como paga`}
                    className="inline-flex min-h-8 items-center gap-1 rounded-lg border border-[var(--border)] bg-[var(--bg)] px-2 text-[11px] font-semibold text-[var(--fg)] hover:border-emerald-500/60 hover:bg-emerald-500/10 hover:text-emerald-700 dark:hover:text-emerald-300"
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                    <span className="hidden sm:inline">Pagar</span>
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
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
        className="inline-flex min-h-9 items-center gap-1.5 rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 py-1.5 text-xs font-semibold text-[var(--fg)] hover:border-[var(--accent)] hover:text-[var(--accent)]"
      >
        <HelpCircle className="h-3.5 w-3.5 text-[var(--accent)]" aria-hidden="true" />
        Posso comprar?
      </button>

      {open && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="can-i-buy-title"
          className="glass-overlay anim-overlay fixed inset-0 z-[80] flex items-end justify-center p-0 sm:items-center sm:p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget) setOpen(false);
          }}
        >
          <div className="glass-panel anim-sheet flex w-full max-w-md flex-col overflow-hidden rounded-t-3xl shadow-2xl sm:rounded-2xl">
            <div className="shrink-0 border-b border-[var(--border)] px-5 pb-3.5 pt-3 sm:px-6 sm:pt-5">
              <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-[var(--border)] sm:hidden" />
              <div className="flex items-center justify-between gap-2">
                <h2
                  id="can-i-buy-title"
                  className="inline-flex items-center gap-2 text-base font-bold text-[var(--fg)]"
                >
                  <Sparkles className="h-4 w-4 text-[var(--accent)]" aria-hidden="true" />
                  Posso comprar?
                </h2>
                <button
                  type="button"
                  aria-label="Fechar"
                  onClick={() => setOpen(false)}
                  className="rounded-lg p-1.5 text-[var(--fg-muted)] hover:bg-[var(--surface-muted)]"
                >
                  <X className="h-5 w-5" aria-hidden="true" />
                </button>
              </div>
              <p className="mt-1 text-xs text-[var(--fg-muted)]">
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
                <span className="block text-xs font-semibold text-[var(--fg)]">
                  Parcelamento
                </span>
                <div className="flex flex-wrap gap-1.5">
                  {[1, 2, 3, 6, 10, 12].map((n) => (
                    <button
                      key={n}
                      type="button"
                      onClick={() => setInstallments(n)}
                      className={`min-h-8 rounded-lg px-3 text-xs font-semibold transition-colors ${
                        installments === n
                          ? "bg-[var(--accent)] text-[var(--accent-fg)]"
                          : "border border-[var(--border)] bg-[var(--bg)] text-[var(--fg-muted)] hover:text-[var(--fg)]"
                      }`}
                    >
                      {n === 1 ? "À vista" : `${n}x`}
                    </button>
                  ))}
                </div>
              </div>

              {evaluation && (
                <div
                  className={`anim-fade rounded-2xl border p-4 text-xs ${
                    evaluation.verdict === "safe"
                      ? "border-emerald-500/35 bg-emerald-500/10 text-emerald-800 dark:text-emerald-200"
                      : evaluation.verdict === "caution"
                        ? "border-amber-500/35 bg-amber-500/10 text-amber-800 dark:text-amber-200"
                        : "border-red-500/35 bg-red-500/10 text-red-800 dark:text-red-200"
                  }`}
                >
                  <div className="flex items-center gap-2 text-sm font-bold">
                    {evaluation.verdict === "safe" ? (
                      <ShieldCheck className="h-4 w-4 shrink-0" aria-hidden="true" />
                    ) : evaluation.verdict === "caution" ? (
                      <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
                    ) : (
                      <ShieldAlert className="h-4 w-4 shrink-0" aria-hidden="true" />
                    )}
                    <span>{evaluation.headline}</span>
                  </div>
                  <p className="mt-1.5 leading-relaxed opacity-90">
                    {evaluation.explanation}
                  </p>
                  <div className="mt-3 grid grid-cols-2 gap-2 border-t border-current/15 pt-2.5 tabular-nums">
                    <div>
                      <p className="text-[10px] opacity-80">
                        {installments === 1 ? "Valor" : `Parcela (${installments}x)`}
                      </p>
                      <p className="font-bold">
                        {formatMoney(evaluation.installmentAmountCents)}
                      </p>
                    </div>
                    <div>
                      <p className="text-[10px] opacity-80">Novo disponível/dia</p>
                      <p className="font-bold">
                        {formatMoney(evaluation.newAvailablePerDayCents)}
                      </p>
                    </div>
                  </div>
                </div>
              )}
            </div>

            <div className="shrink-0 flex justify-end gap-2 border-t border-[var(--border)] px-5 py-3.5 sm:px-6">
              <Button
                type="button"
                variant="outline"
                onClick={() => setOpen(false)}
              >
                Fechar
              </Button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

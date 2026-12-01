"use client";

import { useActionState, useMemo, useState, useTransition } from "react";
import {
  AlertTriangle,
  Calculator,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Link2,
  X,
} from "lucide-react";
import {
  linkLegacyTransactionsToCardAction,
  payCardStatementAction,
} from "@/app/actions/accounts";
import type { ActionResult } from "@/app/actions/auth";
import { MoneyValue } from "@/components/privacy/privacy-provider";
import { getEntityInitials } from "@/lib/finance/accounts";
import {
  computeCardStatementSummary,
  computeStatementMonth,
  simulateCardPurchase,
  type CardStatementStatus,
} from "@/lib/finance/credit-cards";
import { formatIsoDateBr } from "@/lib/finance/dates";
import { addYearMonths } from "@/lib/finance/forecast";
import { formatCentsToBrl, parseBrlToCents } from "@/lib/finance/money";

function centsToInput(cents: number): string {
  const abs = Math.abs(cents);
  const reais = Math.floor(abs / 100);
  const centavos = String(abs % 100).padStart(2, "0");
  return `${reais.toLocaleString("pt-BR")},${centavos}`;
}
import type {
  AccountRow,
  CreditCardRow,
  CreditCardStatementRow,
  TransactionRow,
} from "@/lib/supabase/types";

const STATUS_BADGE: Record<
  CardStatementStatus,
  { label: string; className: string }
> = {
  open: {
    label: "Aberta",
    className: "bg-sky-500/15 text-sky-600 dark:text-sky-400",
  },
  closed: {
    label: "Fechada",
    className: "bg-amber-500/15 text-amber-600 dark:text-amber-400",
  },
  paid: {
    label: "Paga",
    className: "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400",
  },
  overdue: {
    label: "Atrasada",
    className: "bg-rose-500/15 text-rose-600 dark:text-rose-400",
  },
};

function formatMonthLabel(ym: string): string {
  const [y, m] = ym.split("-");
  const names = [
    "jan",
    "fev",
    "mar",
    "abr",
    "mai",
    "jun",
    "jul",
    "ago",
    "set",
    "out",
    "nov",
    "dez",
  ];
  const idx = Math.max(0, Math.min(11, Number(m) - 1));
  return `${names[idx]}/${y.slice(2)}`;
}

interface CardDetailModalProps {
  planId: string;
  todayIso: string;
  initialStatementMonth: string;
  card: CreditCardRow;
  accounts: AccountRow[];
  statements: CreditCardStatementRow[];
  transactions: TransactionRow[];
  onClose: () => void;
}

export function CardDetailModal({
  planId,
  todayIso,
  initialStatementMonth,
  card,
  accounts,
  statements,
  transactions,
  onClose,
}: CardDetailModalProps) {
  const [statementMonth, setStatementMonth] = useState(initialStatementMonth);
  const [activeTool, setActiveTool] = useState<
    "none" | "pay" | "simulate" | "link"
  >("none");
  const [feedback, setFeedback] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  // Estado do simulador de compra no cartão
  const [simAmount, setSimAmount] = useState("");
  const [simInstallments, setSimInstallments] = useState("1");

  // Estado para vincular gastos antigos
  const [selectedLegacyIds, setSelectedLegacyIds] = useState<string[]>([]);

  const cardInput = useMemo(
    () => ({
      id: card.id,
      name: card.name,
      color: card.color,
      limitCents: card.limit_cents,
      personalLimitCents: card.personal_limit_cents,
      closingDay: card.closing_day,
      dueDay: card.due_day,
      last4: card.last4,
      isActive: card.is_active,
    }),
    [card],
  );

  const txInputs = useMemo(
    () =>
      transactions.map((t) => ({
        id: t.id,
        creditCardId: t.credit_card_id,
        statementMonth: t.statement_month,
        type: t.type,
        amountCents: t.amount_cents,
        date: t.date,
        status: t.status,
        statementPaymentId: t.statement_payment_id,
      })),
    [transactions],
  );

  const stmtInputs = useMemo(
    () =>
      statements.map((s) => ({
        id: s.id,
        creditCardId: s.credit_card_id,
        statementMonth: s.statement_month,
        status: s.status,
        paidAmountCents: s.paid_amount_cents,
        paidAt: s.paid_at,
        paidAccountId: s.paid_account_id,
      })),
    [statements],
  );

  const summary = useMemo(
    () =>
      computeCardStatementSummary(cardInput, statementMonth, txInputs, {
        referenceDateIso: todayIso,
        statements: stmtInputs,
      }),
    [cardInput, statementMonth, txInputs, todayIso, stmtInputs],
  );

  const statementTransactions = useMemo(
    () =>
      transactions.filter((tx) => {
        if (
          tx.credit_card_id !== card.id ||
          tx.type !== "expense" ||
          tx.statement_payment_id
        ) {
          return false;
        }
        const ym =
          tx.statement_month ?? computeStatementMonth(tx.date, card.closing_day);
        return ym === statementMonth;
      }),
    [transactions, card.id, card.closing_day, statementMonth],
  );

  const legacyExpenses = useMemo(
    () =>
      transactions
        .filter(
          (tx) =>
            tx.type === "expense" &&
            !tx.credit_card_id &&
            !tx.transfer_group_id &&
            !tx.statement_payment_id,
        )
        .slice(0, 60),
    [transactions],
  );

  const simulation = useMemo(() => {
    if (!simAmount.trim()) return null;
    try {
      const cents = parseBrlToCents(simAmount);
      if (cents <= 0) return null;
      return simulateCardPurchase({
        card: cardInput,
        amountCents: cents,
        installments: Math.max(1, Number(simInstallments) || 1),
        purchaseDateIso: todayIso,
        transactions: txInputs,
        statements: stmtInputs,
      });
    } catch {
      return null;
    }
  }, [simAmount, simInstallments, cardInput, todayIso, txInputs, stmtInputs]);

  const [payAmountInput, setPayAmountInput] = useState("");
  const [payFullMode, setPayFullMode] = useState(true);

  const [payState, payFormAction, payPending] = useActionState<
    ActionResult | null,
    FormData
  >(async (prev, fd) => {
    const res = await payCardStatementAction(prev, fd);
    if (res.ok) {
      setActiveTool("none");
      setFeedback(res.message ?? "Pagamento registrado.");
    }
    return res;
  }, null);

  function openPayPanel() {
    setPayFullMode(true);
    setPayAmountInput(
      centsToInput(
        summary.statementPendingCents > 0
          ? summary.statementPendingCents
          : summary.statementTotalCents,
      ),
    );
    setActiveTool(activeTool === "pay" ? "none" : "pay");
  }

  function handleLinkLegacy() {
    if (selectedLegacyIds.length === 0) return;
    startTransition(async () => {
      const res = await linkLegacyTransactionsToCardAction(
        planId,
        card.id,
        selectedLegacyIds,
      );
      if (res.ok) {
        setSelectedLegacyIds([]);
        setActiveTool("none");
      }
      if (res.message) setFeedback(res.message);
    });
  }

  const badge = STATUS_BADGE[summary.statementStatus];
  const progressPct = Math.min(100, Math.max(0, summary.limitUsagePct));

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/60 p-0 sm:items-center sm:p-4">
      <div className="card-surface flex max-h-[90vh] w-full max-w-xl flex-col rounded-t-2xl sm:rounded-2xl shadow-2xl">
        {/* Header colorido do cartão */}
        <div
          className="flex items-center justify-between gap-3 rounded-t-2xl px-5 py-4 text-white"
          style={{ backgroundColor: card.color }}
        >
          <div className="flex items-center gap-3 min-w-0">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white/20 text-xs font-bold backdrop-blur-xs">
              {getEntityInitials(card.name)}
            </span>
            <div className="min-w-0">
              <h2 className="truncate text-base font-bold">{card.name}</h2>
              <p className="text-xs text-white/85">
                Fecha dia {card.closing_day} · Vence dia {card.due_day}
                {card.last4 ? ` · Final ${card.last4}` : ""}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg bg-white/15 p-1.5 text-white hover:bg-white/25"
            aria-label="Fechar detalhes do cartão"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Corpo rolável */}
        <div className="flex-1 space-y-4 overflow-y-auto p-5">
          {feedback && (
            <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-700 dark:text-emerald-300">
              {feedback}
            </div>
          )}

          {/* Alertas de 80% / 100% */}
          {summary.effectiveAlertLevel !== "none" && (
            <div
              className={`flex items-start gap-2 rounded-xl border px-3 py-2.5 text-xs ${
                summary.effectiveAlertLevel === "exceeded_100"
                  ? "border-rose-500/40 bg-rose-500/10 text-rose-700 dark:text-rose-300"
                  : "border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-300"
              }`}
            >
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
              <div>
                <p className="font-semibold">
                  {summary.effectiveAlertLevel === "exceeded_100"
                    ? "Limite ou teto pessoal atingido (100%+)"
                    : "Atenção: uso acima de 80%"}
                </p>
                <p className="opacity-90">
                  Limite usado: {summary.limitUsagePct}%
                  {summary.personalLimitUsagePct !== null
                    ? ` · Teto pessoal da fatura: ${summary.personalLimitUsagePct}%`
                    : ""}
                </p>
              </div>
            </div>
          )}

          {/* Seletor de mês + Status da fatura */}
          <div className="flex items-center justify-between gap-2 rounded-xl border border-border/70 bg-surface-muted/40 px-3 py-2">
            <button
              type="button"
              onClick={() =>
                setStatementMonth((m) => addYearMonths(m, -1))
              }
              className="rounded-lg p-1.5 hover:bg-surface-muted"
              aria-label="Fatura anterior"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <div className="text-center">
              <div className="flex items-center justify-center gap-2">
                <span className="text-sm font-bold">
                  Fatura {formatMonthLabel(statementMonth)}
                </span>
                <span
                  className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${badge.className}`}
                >
                  {badge.label}
                </span>
              </div>
              <p className="text-[11px] text-muted">
                Vencimento: {formatIsoDateBr(summary.dueDateIso)}
              </p>
            </div>
            <button
              type="button"
              onClick={() =>
                setStatementMonth((m) => addYearMonths(m, 1))
              }
              className="rounded-lg p-1.5 hover:bg-surface-muted"
              aria-label="Próxima fatura"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>

          {/* Métricas de fatura e limite */}
          <div className="grid grid-cols-2 gap-2.5">
            <div className="rounded-xl border border-border/70 p-3">
              <p className="text-[11px] text-muted">Valor da fatura</p>
              <p className="mt-0.5 text-lg font-bold">
                <MoneyValue cents={summary.statementTotalCents} />
              </p>
              {summary.statementPaidCents > 0 && (
                <p className="text-[11px] text-emerald-600 dark:text-emerald-400">
                  Pago: <MoneyValue cents={summary.statementPaidCents} />
                </p>
              )}
            </div>
            <div className="rounded-xl border border-border/70 p-3">
              <p className="text-[11px] text-muted">Limite livre</p>
              <p
                className={`mt-0.5 text-lg font-bold ${
                  summary.availableLimitCents < 0 ? "text-rose-500" : ""
                }`}
              >
                <MoneyValue cents={summary.availableLimitCents} />
              </p>
              <p className="text-[11px] text-muted">
                de <MoneyValue cents={card.limit_cents} />
              </p>
            </div>
          </div>

          {/* Barra de uso do limite */}
          <div>
            <div className="mb-1 flex items-center justify-between text-[11px] text-muted">
              <span>
                Em aberto (todas as faturas):{" "}
                <MoneyValue cents={summary.usedLimitCents} />
              </span>
              <span>{summary.limitUsagePct}%</span>
            </div>
            <div className="h-2 w-full overflow-hidden rounded-full bg-surface-muted">
              <div
                className="h-full rounded-full transition-all duration-200"
                style={{
                  width: `${progressPct}%`,
                  backgroundColor:
                    summary.limitAlertLevel === "exceeded_100"
                      ? "#E11D48"
                      : summary.limitAlertLevel === "warning_80"
                        ? "#D97706"
                        : card.color,
                }}
              />
            </div>
            {summary.personalLimitCents !== null && (
              <p className="mt-1 text-[11px] text-muted">
                Teto pessoal mensal:{" "}
                <strong className="text-foreground">
                  <MoneyValue cents={summary.personalLimitCents} />
                </strong>{" "}
                ({summary.personalLimitUsagePct}%)
              </p>
            )}
          </div>

          {/* Ações do cartão */}
          <div className="flex flex-wrap gap-2">
            {summary.statementTotalCents > 0 &&
              summary.statementStatus !== "paid" && (
                <button
                  type="button"
                  onClick={openPayPanel}
                  className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-accent px-3.5 text-xs font-semibold text-accent-foreground"
                >
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  Marcar como paga
                </button>
              )}
            <button
              type="button"
              onClick={() =>
                setActiveTool(activeTool === "simulate" ? "none" : "simulate")
              }
              className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-border px-3 text-xs font-semibold hover:bg-surface-muted"
            >
              <Calculator className="h-3.5 w-3.5" />
              Simular compra
            </button>
            {legacyExpenses.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  setSelectedLegacyIds([]);
                  setActiveTool(activeTool === "link" ? "none" : "link");
                }}
                className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-border px-3 text-xs font-semibold hover:bg-surface-muted"
              >
                <Link2 className="h-3.5 w-3.5" />
                Vincular gastos
              </button>
            )}
          </div>

          {/* Painel Pagar Fatura */}
          {activeTool === "pay" && (
            <form
              action={payFormAction}
              className="space-y-3 rounded-xl border border-accent/30 bg-accent/5 p-3.5"
            >
              <input type="hidden" name="planId" value={planId} />
              <input type="hidden" name="cardId" value={card.id} />
              <input
                type="hidden"
                name="statementMonth"
                value={statementMonth}
              />
              <input
                type="hidden"
                name="isFullPayment"
                value={payFullMode ? "true" : "false"}
              />

              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold">Pagar fatura</span>
                <div className="flex gap-1.5 text-[11px]">
                  <button
                    type="button"
                    onClick={() => {
                      setPayFullMode(true);
                      setPayAmountInput(
                        centsToInput(summary.statementPendingCents),
                      );
                    }}
                    className={`rounded-lg px-2 py-1 font-semibold ${
                      payFullMode
                        ? "bg-accent text-accent-foreground"
                        : "border border-border"
                    }`}
                  >
                    Total
                  </button>
                  <button
                    type="button"
                    onClick={() => setPayFullMode(false)}
                    className={`rounded-lg px-2 py-1 font-semibold ${
                      !payFullMode
                        ? "bg-accent text-accent-foreground"
                        : "border border-border"
                    }`}
                  >
                    Parcial
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="mb-1 block text-[11px] text-muted">
                    Valor pago (R$)
                  </label>
                  <input
                    name="paidAmount"
                    required
                    inputMode="decimal"
                    value={payAmountInput}
                    onChange={(e) => {
                      setPayAmountInput(e.target.value);
                      setPayFullMode(false);
                    }}
                    className="h-9 w-full rounded-lg border border-border bg-surface px-2.5 text-sm"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] text-muted">
                    Data do pagamento
                  </label>
                  <input
                    type="date"
                    name="paidAt"
                    required
                    defaultValue={todayIso}
                    className="h-9 w-full rounded-lg border border-border bg-surface px-2.5 text-sm"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1 block text-[11px] text-muted">
                  Descontar de qual conta? (opcional)
                </label>
                <select
                  name="accountId"
                  defaultValue={accounts[0]?.id ?? ""}
                  className="h-9 w-full rounded-lg border border-border bg-surface px-2.5 text-sm"
                >
                  <option value="">Não descontar de nenhuma conta</option>
                  {accounts.map((acc) => (
                    <option key={acc.id} value={acc.id}>
                      {acc.name}
                    </option>
                  ))}
                </select>
                <p className="mt-1 text-[11px] text-muted">
                  Desconta da conta escolhida e libera seu limite sem duplicar
                  os gastos no orçamento.
                </p>
              </div>

              {payState && !payState.ok && payState.message && (
                <p className="text-xs text-rose-500">{payState.message}</p>
              )}

              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setActiveTool("none")}
                  className="h-8 rounded-lg border border-border px-3 text-xs font-semibold"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={payPending}
                  className="h-8 rounded-lg bg-accent px-3.5 text-xs font-semibold text-accent-foreground disabled:opacity-50"
                >
                  {payPending ? "Registrando..." : "Confirmar pagamento"}
                </button>
              </div>
            </form>
          )}

          {/* Painel Simulador de Compra no Cartão */}
          {activeTool === "simulate" && (
            <div className="space-y-3 rounded-xl border border-border bg-surface-muted/35 p-3.5">
              <p className="text-xs font-bold">Simular compra neste cartão</p>
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="mb-1 block text-[11px] text-muted">
                    Valor total (R$)
                  </label>
                  <input
                    inputMode="decimal"
                    value={simAmount}
                    onChange={(e) => setSimAmount(e.target.value)}
                    placeholder="Ex.: 600,00"
                    className="h-9 w-full rounded-lg border border-border bg-surface px-2.5 text-sm"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] text-muted">
                    Parcelas
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={48}
                    value={simInstallments}
                    onChange={(e) => setSimInstallments(e.target.value)}
                    className="h-9 w-full rounded-lg border border-border bg-surface px-2.5 text-sm"
                  />
                </div>
              </div>

              {simulation && (
                <div className="space-y-1.5 rounded-lg border border-border/70 bg-surface p-3 text-xs">
                  <p>
                    Entra na fatura{" "}
                    <strong>
                      {formatMonthLabel(simulation.firstStatementMonth)}
                    </strong>
                    {simulation.installments > 1
                      ? ` até ${formatMonthLabel(simulation.lastStatementMonth)} (${simulation.installments}x de ${formatCentsToBrl(simulation.installmentAmountCents)})`
                      : ` (${formatCentsToBrl(simulation.totalAmountCents)})`}
                    .
                  </p>
                  <p>
                    Limite livre após compra:{" "}
                    <strong
                      className={
                        simulation.exceedsCardLimit
                          ? "text-rose-500"
                          : "text-emerald-600 dark:text-emerald-400"
                      }
                    >
                      {formatCentsToBrl(
                        simulation.projectedAvailableLimitCents,
                      )}
                    </strong>
                  </p>
                  {simulation.exceedsCardLimit && (
                    <p className="font-semibold text-rose-500">
                      Ultrapassa o limite total do cartão.
                    </p>
                  )}
                  {simulation.exceedsPersonalLimit && (
                    <p className="font-semibold text-amber-600 dark:text-amber-400">
                      Ultrapassa seu teto pessoal na 1ª fatura.
                    </p>
                  )}
                </div>
              )}
            </div>
          )}

          {/* Painel Vincular Gastos Existentes ao Cartão */}
          {activeTool === "link" && (
            <div className="space-y-2.5 rounded-xl border border-border bg-surface-muted/35 p-3.5">
              <p className="text-xs font-bold">
                Vincular gastos já lançados a este cartão
              </p>
              <div className="max-h-44 space-y-1 overflow-y-auto pr-1">
                {legacyExpenses.map((tx) => {
                  const checked = selectedLegacyIds.includes(tx.id);
                  return (
                    <label
                      key={tx.id}
                      className="flex cursor-pointer items-center justify-between gap-2 rounded-lg border border-border/60 bg-surface px-2.5 py-1.5 text-xs"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={(e) => {
                            if (e.target.checked) {
                              setSelectedLegacyIds((p) => [...p, tx.id]);
                            } else {
                              setSelectedLegacyIds((p) =>
                                p.filter((id) => id !== tx.id),
                              );
                            }
                          }}
                        />
                        <span className="truncate">{tx.description}</span>
                      </div>
                      <span className="shrink-0 font-semibold">
                        {formatCentsToBrl(tx.amount_cents)}
                      </span>
                    </label>
                  );
                })}
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setActiveTool("none")}
                  className="h-8 rounded-lg border border-border px-3 text-xs font-semibold"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  disabled={isPending || selectedLegacyIds.length === 0}
                  onClick={handleLinkLegacy}
                  className="h-8 rounded-lg bg-accent px-3 text-xs font-semibold text-accent-foreground disabled:opacity-50"
                >
                  Vincular ({selectedLegacyIds.length})
                </button>
              </div>
            </div>
          )}

          {/* Lista de compras da fatura */}
          <div>
            <h3 className="mb-2 text-xs font-semibold text-muted">
              Compras na fatura ({statementTransactions.length})
            </h3>
            {statementTransactions.length === 0 ? (
              <p className="rounded-xl border border-dashed border-border py-5 text-center text-xs text-muted">
                Nenhuma compra lançada nesta fatura.
              </p>
            ) : (
              <div className="space-y-1.5">
                {statementTransactions.map((tx) => (
                  <div
                    key={tx.id}
                    className="flex items-center justify-between gap-2 rounded-xl border border-border/60 px-3 py-2 text-xs"
                  >
                    <div className="min-w-0">
                      <p className="truncate font-medium">{tx.description}</p>
                      <p className="text-[11px] text-muted">
                        {formatIsoDateBr(tx.date)}
                        {tx.installment_total && tx.installment_total > 1
                          ? ` · ${tx.installment_number}/${tx.installment_total}`
                          : ""}
                      </p>
                    </div>
                    <span className="shrink-0 font-semibold">
                      <MoneyValue cents={tx.amount_cents} />
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

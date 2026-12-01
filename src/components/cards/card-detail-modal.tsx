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
import { getReadableCardColors } from "@/lib/finance/color-contrast";
import {
  computeCardStatementSummary,
  computeStatementMonth,
  simulateCardPurchase,
  type CardStatementStatus,
} from "@/lib/finance/credit-cards";
import { formatIsoDateBr } from "@/lib/finance/dates";
import { addYearMonths } from "@/lib/finance/forecast";
import { formatCentsToBrl, parseBrlToCents } from "@/lib/finance/money";
import type {
  AccountRow,
  CreditCardRow,
  CreditCardStatementRow,
  TransactionRow,
} from "@/lib/supabase/types";

function centsToInput(cents: number): string {
  const abs = Math.abs(cents);
  const reais = Math.floor(abs / 100);
  const centavos = String(abs % 100).padStart(2, "0");
  return `${reais.toLocaleString("pt-BR")},${centavos}`;
}

const STATUS_BADGE: Record<
  CardStatementStatus,
  { label: string; className: string }
> = {
  open: {
    label: "Aberta",
    className: "bg-sky-500/15 text-sky-700 dark:text-sky-300",
  },
  closed: {
    label: "Fechada",
    className: "bg-amber-500/15 text-amber-700 dark:text-amber-300",
  },
  paid: {
    label: "Paga",
    className: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300",
  },
  overdue: {
    label: "Atrasada",
    className: "bg-rose-500/15 text-rose-700 dark:text-rose-300",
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

  const [simAmount, setSimAmount] = useState("");
  const [simInstallments, setSimInstallments] = useState("1");
  const [selectedLegacyIds, setSelectedLegacyIds] = useState<string[]>([]);

  const headerPalette = getReadableCardColors(card.color);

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
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Detalhes do cartão ${card.name}`}
      className="glass-overlay anim-overlay fixed inset-0 z-[80] flex items-end justify-center p-0 sm:items-center sm:p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="glass-panel anim-sheet flex w-full max-w-xl flex-col rounded-t-3xl shadow-2xl sm:rounded-2xl">
        {/* Header colorido do cartão com texto legível */}
        <div
          className="flex shrink-0 items-center justify-between gap-3 px-5 py-4"
          style={{
            backgroundColor: card.color,
            color: headerPalette.textColor,
          }}
        >
          <div className="flex min-w-0 items-center gap-3">
            <span
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-xs font-bold"
              style={{ backgroundColor: headerPalette.chipBg }}
            >
              {getEntityInitials(card.name)}
            </span>
            <div className="min-w-0">
              <h2 className="truncate text-base font-bold">{card.name}</h2>
              <p
                className="text-xs"
                style={{ color: headerPalette.mutedTextColor }}
              >
                Fecha dia {card.closing_day} · Vence dia {card.due_day}
                {card.last4 ? ` · Final ${card.last4}` : ""}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 transition hover:opacity-80"
            style={{ backgroundColor: headerPalette.chipBg }}
            aria-label="Fechar detalhes do cartão"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Corpo com rolagem interna */}
        <div className="flex-1 space-y-4 overflow-y-auto p-5 pb-6 text-[var(--fg)]">
          {feedback && (
            <div className="rounded-xl border border-emerald-500/35 bg-emerald-500/12 px-3 py-2 text-xs font-medium text-emerald-700 dark:text-emerald-300">
              {feedback}
            </div>
          )}

          {/* Alertas de 80% / 100% */}
          {summary.effectiveAlertLevel !== "none" && (
            <div
              className={`flex items-start gap-2 rounded-xl border px-3 py-2.5 text-xs ${
                summary.effectiveAlertLevel === "exceeded_100"
                  ? "border-rose-500/40 bg-rose-500/12 text-rose-700 dark:text-rose-300"
                  : "border-amber-500/40 bg-amber-500/12 text-amber-800 dark:text-amber-300"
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
          <div className="flex items-center justify-between gap-2 rounded-xl border border-[var(--border)] bg-[var(--bg)]/80 px-3 py-2">
            <button
              type="button"
              onClick={() => setStatementMonth((m) => addYearMonths(m, -1))}
              className="rounded-lg p-1.5 text-[var(--fg)] hover:bg-[var(--surface-muted)]"
              aria-label="Fatura anterior"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <div className="text-center">
              <div className="flex items-center justify-center gap-2">
                <span className="text-sm font-bold text-[var(--fg)]">
                  Fatura {formatMonthLabel(statementMonth)}
                </span>
                <span
                  className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${badge.className}`}
                >
                  {badge.label}
                </span>
              </div>
              <p className="text-[11px] text-[var(--fg-muted)]">
                Vencimento: {formatIsoDateBr(summary.dueDateIso)}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setStatementMonth((m) => addYearMonths(m, 1))}
              className="rounded-lg p-1.5 text-[var(--fg)] hover:bg-[var(--surface-muted)]"
              aria-label="Próxima fatura"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>

          {/* Métricas de fatura e limite */}
          <div className="grid grid-cols-2 gap-2.5">
            <div className="rounded-xl border border-[var(--border)] bg-[var(--bg)]/75 p-3">
              <p className="text-[11px] text-[var(--fg-muted)]">
                Valor da fatura
              </p>
              <p className="mt-0.5 text-lg font-bold text-[var(--fg)] tabular-nums">
                <MoneyValue cents={summary.statementTotalCents} />
              </p>
              {summary.statementPaidCents > 0 && (
                <p className="text-[11px] text-[var(--success)]">
                  Pago: <MoneyValue cents={summary.statementPaidCents} />
                </p>
              )}
            </div>
            <div className="rounded-xl border border-[var(--border)] bg-[var(--bg)]/75 p-3">
              <p className="text-[11px] text-[var(--fg-muted)]">
                Limite disponível
              </p>
              <p
                className={`mt-0.5 text-lg font-bold tabular-nums ${
                  summary.availableLimitCents < 0
                    ? "text-[var(--danger)]"
                    : "text-[var(--success)]"
                }`}
              >
                <MoneyValue cents={summary.availableLimitCents} />
              </p>
              <p className="text-[11px] text-[var(--fg-muted)]">
                de <MoneyValue cents={card.limit_cents} />
              </p>
            </div>
          </div>

          {/* Barra de limite usado e disponível */}
          <div className="rounded-xl border border-[var(--border)] bg-[var(--bg)]/70 p-3">
            <div className="mb-1.5 flex items-center justify-between text-[11px] text-[var(--fg-muted)] tabular-nums">
              <span>
                Usado:{" "}
                <strong className="text-[var(--fg)]">
                  <MoneyValue cents={summary.usedLimitCents} />
                </strong>{" "}
                ({summary.limitUsagePct}%)
              </span>
              <span>
                Livre:{" "}
                <strong className="text-[var(--fg)]">
                  <MoneyValue cents={summary.availableLimitCents} />
                </strong>
              </span>
            </div>
            <div className="h-2.5 w-full overflow-hidden rounded-full bg-[var(--surface-muted)]">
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
              <p className="mt-1.5 text-[11px] text-[var(--fg-muted)]">
                Teto pessoal mensal:{" "}
                <strong className="text-[var(--fg)]">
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
                  className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-[var(--accent)] px-3.5 text-xs font-semibold text-[var(--accent-fg)]"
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
              className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 text-xs font-semibold text-[var(--fg)] hover:bg-[var(--surface-muted)]"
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
                className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 text-xs font-semibold text-[var(--fg)] hover:bg-[var(--surface-muted)]"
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
              className="space-y-3 rounded-xl border border-[var(--accent)]/40 bg-[var(--bg)] p-3.5"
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
                <span className="text-xs font-bold text-[var(--fg)]">
                  Pagar fatura
                </span>
                <div className="flex gap-1.5 text-[11px]">
                  <button
                    type="button"
                    onClick={() => {
                      setPayFullMode(true);
                      setPayAmountInput(
                        centsToInput(summary.statementPendingCents),
                      );
                    }}
                    className={`rounded-lg px-2.5 py-1 font-semibold ${
                      payFullMode
                        ? "bg-[var(--accent)] text-[var(--accent-fg)]"
                        : "border border-[var(--border)] text-[var(--fg)]"
                    }`}
                  >
                    Total
                  </button>
                  <button
                    type="button"
                    onClick={() => setPayFullMode(false)}
                    className={`rounded-lg px-2.5 py-1 font-semibold ${
                      !payFullMode
                        ? "bg-[var(--accent)] text-[var(--accent-fg)]"
                        : "border border-[var(--border)] text-[var(--fg)]"
                    }`}
                  >
                    Parcial
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="mb-1 block text-[11px] font-medium text-[var(--fg-muted)]">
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
                    className="h-10 w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 text-sm text-[var(--fg)]"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-medium text-[var(--fg-muted)]">
                    Data do pagamento
                  </label>
                  <input
                    type="date"
                    name="paidAt"
                    required
                    defaultValue={todayIso}
                    className="h-10 w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 text-sm text-[var(--fg)]"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1 block text-[11px] font-medium text-[var(--fg-muted)]">
                  Descontar de qual conta? (opcional)
                </label>
                <select
                  name="accountId"
                  defaultValue={accounts[0]?.id ?? ""}
                  className="h-10 w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 text-sm text-[var(--fg)]"
                >
                  <option value="">Não descontar de nenhuma conta</option>
                  {accounts.map((acc) => (
                    <option key={acc.id} value={acc.id}>
                      {acc.name}
                    </option>
                  ))}
                </select>
                <p className="mt-1 text-[11px] text-[var(--fg-muted)]">
                  Desconta da conta escolhida e libera seu limite sem duplicar
                  despesas no mês.
                </p>
              </div>

              {payState && !payState.ok && payState.message && (
                <p className="text-xs font-medium text-[var(--danger)]">
                  {payState.message}
                </p>
              )}

              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setActiveTool("none")}
                  className="h-9 rounded-xl border border-[var(--border)] px-3 text-xs font-semibold text-[var(--fg)]"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={payPending}
                  className="h-9 rounded-xl bg-[var(--accent)] px-3.5 text-xs font-semibold text-[var(--accent-fg)] disabled:opacity-50"
                >
                  {payPending ? "Registrando..." : "Confirmar pagamento"}
                </button>
              </div>
            </form>
          )}

          {/* Painel Simulador de Compra no Cartão */}
          {activeTool === "simulate" && (
            <div className="space-y-3 rounded-xl border border-[var(--border)] bg-[var(--bg)] p-3.5">
              <p className="text-xs font-bold text-[var(--fg)]">
                Simular compra neste cartão
              </p>
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="mb-1 block text-[11px] font-medium text-[var(--fg-muted)]">
                    Valor total (R$)
                  </label>
                  <input
                    inputMode="decimal"
                    value={simAmount}
                    onChange={(e) => setSimAmount(e.target.value)}
                    placeholder="Ex.: 600,00"
                    className="h-10 w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 text-sm text-[var(--fg)]"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-medium text-[var(--fg-muted)]">
                    Parcelas
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={48}
                    value={simInstallments}
                    onChange={(e) => setSimInstallments(e.target.value)}
                    className="h-10 w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 text-sm text-[var(--fg)]"
                  />
                </div>
              </div>

              {simulation && (
                <div className="space-y-1.5 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-3 text-xs text-[var(--fg)]">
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
                          ? "text-[var(--danger)]"
                          : "text-[var(--success)]"
                      }
                    >
                      {formatCentsToBrl(
                        simulation.projectedAvailableLimitCents,
                      )}
                    </strong>
                  </p>
                  {simulation.exceedsCardLimit && (
                    <p className="font-semibold text-[var(--danger)]">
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
            <div className="space-y-2.5 rounded-xl border border-[var(--border)] bg-[var(--bg)] p-3.5">
              <p className="text-xs font-bold text-[var(--fg)]">
                Vincular gastos já lançados a este cartão
              </p>
              <div className="max-h-44 space-y-1.5 overflow-y-auto pr-1">
                {legacyExpenses.map((tx) => {
                  const checked = selectedLegacyIds.includes(tx.id);
                  return (
                    <label
                      key={tx.id}
                      className="flex cursor-pointer items-center justify-between gap-2 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2.5 py-2 text-xs text-[var(--fg)]"
                    >
                      <div className="flex min-w-0 items-center gap-2">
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
                      <span className="shrink-0 font-semibold tabular-nums">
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
                  className="h-9 rounded-xl border border-[var(--border)] px-3 text-xs font-semibold text-[var(--fg)]"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  disabled={isPending || selectedLegacyIds.length === 0}
                  onClick={handleLinkLegacy}
                  className="h-9 rounded-xl bg-[var(--accent)] px-3.5 text-xs font-semibold text-[var(--accent-fg)] disabled:opacity-50"
                >
                  Vincular ({selectedLegacyIds.length})
                </button>
              </div>
            </div>
          )}

          {/* Lista de compras da fatura */}
          <div>
            <h3 className="mb-2 text-xs font-semibold text-[var(--fg-muted)]">
              Compras na fatura ({statementTransactions.length})
            </h3>
            {statementTransactions.length === 0 ? (
              <p className="rounded-xl border border-dashed border-[var(--border)] py-5 text-center text-xs text-[var(--fg-muted)]">
                Nenhuma compra lançada nesta fatura.
              </p>
            ) : (
              <div className="space-y-1.5">
                {statementTransactions.map((tx) => (
                  <div
                    key={tx.id}
                    className="flex items-center justify-between gap-2 rounded-xl border border-[var(--border)] bg-[var(--bg)]/75 px-3 py-2 text-xs"
                  >
                    <div className="min-w-0">
                      <p className="truncate font-medium text-[var(--fg)]">
                        {tx.description}
                      </p>
                      <p className="text-[11px] text-[var(--fg-muted)]">
                        {formatIsoDateBr(tx.date)}
                        {tx.installment_total && tx.installment_total > 1
                          ? ` · ${tx.installment_number}/${tx.installment_total}`
                          : ""}
                      </p>
                    </div>
                    <span className="shrink-0 font-semibold text-[var(--fg)] tabular-nums">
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

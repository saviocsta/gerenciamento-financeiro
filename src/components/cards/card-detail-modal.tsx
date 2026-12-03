"use client";

import { useActionState, useMemo, useState, useTransition } from "react";
import {
  AlertTriangle,
  Calculator,
  CalendarClock,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  FilePlus2,
  Link2,
  RotateCcw,
  X,
} from "lucide-react";
import {
  linkLegacyTransactionsToCardAction,
  payCardStatementAction,
  saveCardCreditAction,
  saveManualCardStatementAction,
} from "@/app/actions/accounts";
import type { ActionResult } from "@/app/actions/auth";
import {
  AnimatedProgressBar,
  CollapsibleSection,
  DirectionalSlide,
  FloatingToast,
  MotionSheet,
} from "@/components/motion/primitives";
import {
  MoneyValue,
  usePrivacy,
} from "@/components/privacy/privacy-provider";
import { getEntityInitials } from "@/lib/finance/accounts";
import { getReadableCardColors } from "@/lib/finance/color-contrast";
import {
  computeCardStatementSummary,
  formatStatementMonthPt,
  getStatementDates,
  isCardCreditTx,
  isCardSubscriptionTx,
  isIncludedInManualStatementTx,
  isManualCardStatementTx,
  resolveTransactionStatementMonth,
  simulateCardPurchase,
  type CardStatementStatus,
} from "@/lib/finance/credit-cards";
import { formatIsoDateBr } from "@/lib/finance/dates";
import { addYearMonths } from "@/lib/finance/forecast";
import { parseBrlToCents } from "@/lib/finance/money";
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

interface CardDetailModalProps {
  open?: boolean;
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
  open = true,
  planId,
  todayIso,
  initialStatementMonth,
  card,
  accounts,
  statements,
  transactions,
  onClose,
}: CardDetailModalProps) {
  const { formatMoney } = usePrivacy();
  const [statementMonth, setStatementMonth] = useState(initialStatementMonth);
  const [monthDir, setMonthDir] = useState<1 | -1 | 0>(0);
  const [activeTool, setActiveTool] = useState<
    "none" | "pay" | "manual" | "credit" | "simulate" | "link"
  >("none");
  const [feedback, setFeedback] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  const [manualMonth, setManualMonth] = useState(initialStatementMonth);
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
        notes: t.notes,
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

  const { statementItems, futureSubscriptionsInMonth } = useMemo(() => {
    const items: TransactionRow[] = [];
    const futureSubs: TransactionRow[] = [];

    for (const tx of transactions) {
      if (tx.credit_card_id !== card.id || tx.statement_payment_id) {
        continue;
      }
      const isCredit = isCardCreditTx({ notes: tx.notes });
      if (!isCredit && tx.type !== "expense") {
        continue;
      }
      const ym = resolveTransactionStatementMonth(
        { statementMonth: tx.statement_month, date: tx.date, notes: tx.notes },
        { closingDay: card.closing_day, dueDay: card.due_day },
      );
      if (ym !== statementMonth) continue;

      if (isCredit) {
        items.push(tx);
        continue;
      }

      const isSub = isCardSubscriptionTx({ notes: tx.notes });
      if (isSub && tx.status === "pending" && tx.date > todayIso) {
        futureSubs.push(tx);
      } else {
        items.push(tx);
      }
    }

    return { statementItems: items, futureSubscriptionsInMonth: futureSubs };
  }, [transactions, card.id, card.closing_day, card.due_day, statementMonth, todayIso]);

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

  const manualDuePreview = useMemo(() => {
    if (!/^\d{4}-\d{2}$/.test(manualMonth)) return null;
    try {
      return getStatementDates(manualMonth, card.closing_day, card.due_day);
    } catch {
      return null;
    }
  }, [manualMonth, card.closing_day, card.due_day]);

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

  const [manualState, manualFormAction, manualPending] = useActionState<
    ActionResult | null,
    FormData
  >(async (prev, fd) => {
    const res = await saveManualCardStatementAction(prev, fd);
    if (res.ok) {
      setStatementMonth(manualMonth);
      setActiveTool("none");
      setFeedback(res.message ?? "Fatura registrada.");
    }
    return res;
  }, null);

  const [creditState, creditFormAction, creditPending] = useActionState<
    ActionResult | null,
    FormData
  >(async (prev, fd) => {
    const res = await saveCardCreditAction(prev, fd);
    if (res.ok) {
      setActiveTool("none");
      setFeedback(res.message ?? "Estorno aplicado na fatura.");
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
    <>
      <FloatingToast
        message={feedback}
        variant="success"
        onDismiss={() => setFeedback(null)}
      />
      <MotionSheet
        open={open}
        onClose={onClose}
        ariaLabel={`Detalhes do cartão ${card.name}`}
        maxWidthClass="max-w-xl"
        panelClassName="!bg-[var(--bg)] !border-[0.5px] !border-[var(--border)] !backdrop-blur-none"
      >
        {/* Header colorido fixo */}
        <div
          className="flex shrink-0 items-center justify-between gap-3 px-5 py-4"
          style={{
            backgroundColor: card.color,
            color: headerPalette.textColor,
          }}
        >
          <div className="flex min-w-0 items-center gap-3">
            <span
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[12px] text-[13px] font-medium"
              style={{ backgroundColor: headerPalette.chipBg }}
            >
              {getEntityInitials(card.name)}
            </span>
            <div className="min-w-0">
              <h2 className="truncate text-[16px] font-medium">{card.name}</h2>
              <p
                className="text-[12px] font-normal"
                style={{ color: headerPalette.mutedTextColor }}
              >
                Fecha dia {card.closing_day} · vence dia {card.due_day}
                {card.last4 ? ` · Final ${card.last4}` : ""}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="inline-flex h-8 w-8 items-center justify-center rounded-full transition hover:opacity-85"
            style={{ backgroundColor: headerPalette.chipBg }}
            aria-label="Fechar detalhes do cartão"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Corpo com rolagem interna travada (não rola o fundo) */}
        <div className="panel-scroll-body space-y-4 p-4 pb-6 text-[var(--fg)] sm:p-5">
          {/* Alertas de 80% / 100% */}
          {summary.effectiveAlertLevel !== "none" && (
            <div
              className={`flex items-start gap-2 rounded-[16px] border-[0.5px] px-3.5 py-2.5 text-[12px] ${
                summary.effectiveAlertLevel === "exceeded_100"
                  ? "border-[var(--danger)]/40 bg-[var(--danger)]/12 text-[var(--danger)]"
                  : "border-[var(--warning)]/40 bg-[var(--warning)]/12 text-[var(--warning)]"
              }`}
            >
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
              <div>
                <p className="font-medium">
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

          {/* Seletor de mês (definido pela data de vencimento) + Status */}
          <div className="flex items-center justify-between gap-2 rounded-full border-[0.5px] border-[var(--border)] bg-[var(--surface)] px-2 py-1.5">
            <button
              type="button"
              onClick={() => {
                setMonthDir(-1);
                setStatementMonth((m) => addYearMonths(m, -1));
              }}
              className="inline-flex h-8 w-8 items-center justify-center rounded-full text-[var(--fg-muted)] hover:bg-[var(--surface-muted)] hover:text-[var(--fg)]"
              aria-label="Fatura anterior"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <div className="text-center">
              <div className="flex items-center justify-center gap-2">
                <span className="text-[14px] font-medium text-[var(--fg)]">
                  Fatura de {formatStatementMonthPt(statementMonth)}
                </span>
                <span
                  className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${badge.className}`}
                >
                  {badge.label}
                </span>
              </div>
              <p className="text-[11px] font-normal text-[var(--fg-muted)]">
                Fecha em {formatIsoDateBr(summary.closingDateIso)} · vence em{" "}
                {formatIsoDateBr(summary.dueDateIso)}
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                setMonthDir(1);
                setStatementMonth((m) => addYearMonths(m, 1));
              }}
              className="inline-flex h-8 w-8 items-center justify-center rounded-full text-[var(--fg-muted)] hover:bg-[var(--surface-muted)] hover:text-[var(--fg)]"
              aria-label="Próxima fatura"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>

          {/* Barra de limite usado e disponível */}
          <div className="rounded-[20px] border-[0.5px] border-[var(--border)] bg-[var(--surface)] p-3.5">
            <div className="mb-1.5 flex items-center justify-between text-[12px] text-[var(--fg-muted)] tabular-nums">
              <span>
                Usado:{" "}
                <span className="font-medium text-[var(--fg)]">
                  <MoneyValue cents={summary.usedLimitCents} />
                </span>{" "}
                ({summary.limitUsagePct}%)
              </span>
              <span>
                Livre:{" "}
                <span className="font-medium text-[var(--fg)]">
                  <MoneyValue cents={summary.availableLimitCents} />
                </span>
              </span>
            </div>
            <AnimatedProgressBar
              percent={progressPct}
              ariaLabel="Uso do limite total do cartão"
              trackClassName="h-1.5"
              fillClassName="bg-transparent"
              fillStyle={{
                backgroundColor:
                  summary.limitAlertLevel === "exceeded_100"
                    ? "var(--danger)"
                    : summary.limitAlertLevel === "warning_80"
                      ? "var(--warning)"
                      : card.color,
              }}
            />
            {summary.personalLimitCents !== null && (
              <p className="mt-1.5 text-[12px] text-[var(--fg-muted)]">
                Teto pessoal mensal:{" "}
                <span className="font-medium text-[var(--fg)]">
                  <MoneyValue cents={summary.personalLimitCents} />
                </span>{" "}
                ({summary.personalLimitUsagePct}%)
              </p>
            )}
          </div>

          <DirectionalSlide
            slideKey={statementMonth}
            direction={monthDir}
            distance={18}
            className="space-y-4"
          >
          {/* Métricas de fatura e limite */}
          <div className="grid grid-cols-2 gap-2.5">
            <div className="rounded-[20px] border-[0.5px] border-[var(--border)] bg-[var(--surface)] p-3.5">
              <p className="text-[12px] font-normal text-[var(--fg-muted)]">
                Fatura de {formatStatementMonthPt(statementMonth)}
              </p>
              <p className="mt-0.5 text-[22px] font-medium text-[var(--fg)] tabular-nums">
                <MoneyValue cents={summary.statementTotalCents} />
              </p>
              {summary.statementPaidCents > 0 && (
                <p className="text-[12px] text-[var(--success)]">
                  Pago: <MoneyValue cents={summary.statementPaidCents} />
                </p>
              )}
            </div>
            <div className="rounded-[20px] border-[0.5px] border-[var(--border)] bg-[var(--surface)] p-3.5">
              <p className="text-[12px] font-normal text-[var(--fg-muted)]">
                Limite disponível
              </p>
              <p
                className={`mt-0.5 text-[22px] font-medium tabular-nums ${
                  summary.availableLimitCents < 0
                    ? "text-[var(--danger)]"
                    : "text-[var(--success)]"
                }`}
              >
                <MoneyValue cents={summary.availableLimitCents} />
              </p>
              <p className="text-[12px] text-[var(--fg-muted)]">
                de <MoneyValue cents={card.limit_cents} />
              </p>
            </div>
          </div>

          {/* Ações do cartão */}
          <div className="flex flex-wrap gap-2">
            {summary.statementTotalCents > 0 &&
              summary.statementStatus !== "paid" && (
                <button
                  type="button"
                  onClick={openPayPanel}
                  className="inline-flex h-10 items-center gap-1.5 rounded-full bg-[var(--fab-bg)] px-4 text-[13px] font-medium text-[var(--fab-fg)] transition-opacity hover:brightness-110"
                >
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  Marcar como paga
                </button>
              )}
            <button
              type="button"
              onClick={() => {
                setManualMonth(statementMonth);
                setActiveTool(activeTool === "manual" ? "none" : "manual");
              }}
              className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 text-xs font-semibold text-[var(--fg)] hover:bg-[var(--surface-muted)]"
            >
              <FilePlus2 className="h-3.5 w-3.5" />
              Informar fatura
            </button>
            <button
              type="button"
              onClick={() =>
                setActiveTool(activeTool === "credit" ? "none" : "credit")
              }
              className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 text-xs font-semibold text-[var(--fg)] hover:bg-[var(--surface-muted)]"
            >
              <RotateCcw className="h-3.5 w-3.5 text-[var(--success)]" />
              Estorno / Crédito
            </button>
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

          {/* Painel Informar Fatura Futura */}
          <CollapsibleSection open={activeTool === "manual"}>
            <form
              action={manualFormAction}
              className="space-y-3 rounded-xl border border-[var(--accent)]/40 bg-[var(--bg)] p-3.5"
            >
              <input type="hidden" name="planId" value={planId} />
              <input type="hidden" name="cardId" value={card.id} />

              <div>
                <p className="text-xs font-bold text-[var(--fg)]">
                  Informar valor de fatura · {card.name}
                </p>
                <p className="mt-0.5 text-[11px] text-[var(--fg-muted)]">
                  Informe só o mês de vencimento e o valor. O vencimento é
                  calculado pelos dados do cartão e a fatura nunca muda de mês.
                </p>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="mb-1 block text-[11px] font-medium text-[var(--fg-muted)]">
                    Mês de vencimento
                  </label>
                  <input
                    type="month"
                    name="statementMonth"
                    required
                    value={manualMonth}
                    onChange={(e) => setManualMonth(e.target.value)}
                    className="h-10 w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 text-sm text-[var(--fg)]"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-medium text-[var(--fg-muted)]">
                    Valor da fatura (R$)
                  </label>
                  <input
                    name="amount"
                    required
                    inputMode="decimal"
                    placeholder="Ex.: 450,00"
                    className="h-10 w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 text-sm text-[var(--fg)]"
                  />
                </div>
              </div>

              {manualDuePreview && (
                <p className="text-[11px] text-[var(--accent)] font-medium">
                  Fatura de {formatStatementMonthPt(manualMonth)} · Vencimento
                  calculado: {formatIsoDateBr(manualDuePreview.dueDateIso)}
                </p>
              )}

              {manualState && !manualState.ok && manualState.message && (
                <p className="text-xs font-medium text-[var(--danger)]">
                  {manualState.message}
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
                  disabled={manualPending}
                  className="h-9 rounded-xl bg-[var(--accent)] px-3.5 text-xs font-semibold text-[var(--accent-fg)] disabled:opacity-50"
                >
                  {manualPending ? "Salvando..." : "Salvar fatura"}
                </button>
              </div>
            </form>
          </CollapsibleSection>

          {/* Painel Pagar Fatura */}
          <CollapsibleSection open={activeTool === "pay"}>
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
                  Pagar fatura de {formatStatementMonthPt(statementMonth)}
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
          </CollapsibleSection>

          {/* Painel Estorno / Crédito na Fatura */}
          <CollapsibleSection open={activeTool === "credit"}>
            <form
              action={creditFormAction}
              className="space-y-3 rounded-xl border border-[var(--border)] bg-[var(--bg)] p-3.5"
            >
              <input type="hidden" name="planId" value={planId} />
              <input type="hidden" name="cardId" value={card.id} />
              <input type="hidden" name="statementMonth" value={statementMonth} />
              <div>
                <p className="text-xs font-bold text-[var(--fg)]">
                  Estorno ou crédito na fatura de{" "}
                  {formatStatementMonthPt(statementMonth)}
                </p>
                <p className="mt-0.5 text-[11px] text-[var(--fg-muted)]">
                  Abate o valor desta fatura e libera seu limite sem duplicar como renda na conta bancária.
                </p>
              </div>
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-[11px] font-medium text-[var(--fg-muted)]">
                    Descrição
                  </label>
                  <input
                    name="description"
                    placeholder="Ex.: Estorno loja, Cashback"
                    defaultValue="Estorno na fatura"
                    required
                    className="h-10 w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 text-sm text-[var(--fg)]"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-medium text-[var(--fg-muted)]">
                    Valor do crédito (R$)
                  </label>
                  <input
                    name="amount"
                    inputMode="decimal"
                    placeholder="Ex.: 50,00"
                    required
                    className="h-10 w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 text-sm text-[var(--fg)]"
                  />
                </div>
              </div>

              {creditState && !creditState.ok && creditState.message && (
                <p className="text-xs font-medium text-[var(--danger)]">
                  {creditState.message}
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
                  disabled={creditPending}
                  className="h-9 rounded-xl bg-[var(--accent)] px-3.5 text-xs font-semibold text-[var(--accent-fg)] disabled:opacity-50"
                >
                  {creditPending ? "Aplicando..." : "Aplicar na fatura"}
                </button>
              </div>
            </form>
          </CollapsibleSection>

          {/* Painel Simulador de Compra no Cartão (respeitando Ocultar Valores) */}
          <CollapsibleSection open={activeTool === "simulate"}>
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
                    Entra na fatura de{" "}
                    <strong>
                      {formatStatementMonthPt(simulation.firstStatementMonth)}
                    </strong>
                    {simulation.installments > 1
                      ? ` até ${formatStatementMonthPt(simulation.lastStatementMonth)} (${simulation.installments}x de ${formatMoney(simulation.installmentAmountCents)})`
                      : ` (${formatMoney(simulation.totalAmountCents)})`}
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
                      {formatMoney(simulation.projectedAvailableLimitCents)}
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
          </CollapsibleSection>

          {/* Painel Vincular Gastos Existentes ao Cartão */}
          <CollapsibleSection open={activeTool === "link"}>
            <div className="space-y-2.5 rounded-xl border border-[var(--border)] bg-[var(--bg)] p-3.5">
              <p className="text-xs font-bold text-[var(--fg)]">
                Vincular gastos já lançados a este cartão
              </p>
              <div className="max-h-44 space-y-1.5 overflow-y-auto overscroll-contain pr-1">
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
                        {formatMoney(tx.amount_cents)}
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
          </CollapsibleSection>

          {/* Lista de compras / fatura comprometida no limite */}
          <div>
            <h3 className="mb-2 text-xs font-semibold text-[var(--fg-muted)]">
              Itens na fatura de {formatStatementMonthPt(statementMonth)} (
              {statementItems.length})
            </h3>
            {statementItems.length === 0 ? (
              <p className="rounded-xl border border-dashed border-[var(--border)] py-5 text-center text-xs text-[var(--fg-muted)]">
                Nenhuma compra lançada nesta fatura.
              </p>
            ) : (
              <div className="space-y-1.5">
                {statementItems.map((tx) => {
                  const isManual = isManualCardStatementTx({ notes: tx.notes });
                  const isIncluded = isIncludedInManualStatementTx({
                    notes: tx.notes,
                  });
                  const isCredit = isCardCreditTx({ notes: tx.notes });
                  const isSub = isCardSubscriptionTx({ notes: tx.notes });
                  const subDay = Number(tx.date.slice(8, 10)) || 1;
                  return (
                    <div
                      key={tx.id}
                      className="flex items-center justify-between gap-2 rounded-xl border border-[var(--border)] bg-[var(--bg)]/75 px-3 py-2 text-xs"
                    >
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <p className="truncate font-medium text-[var(--fg)]">
                            {tx.description}
                          </p>
                          {isCredit && (
                            <span className="rounded-full bg-[var(--success)]/15 px-1.5 py-0.5 text-[10px] font-semibold text-[var(--success)]">
                              Estorno / Crédito
                            </span>
                          )}
                          {isSub && (
                            <span className="rounded-full bg-[var(--active-surface)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--accent)]">
                              Assinatura · todo dia {subDay}
                            </span>
                          )}
                          {isManual && (
                            <span className="rounded-full bg-[var(--accent)]/15 px-1.5 py-0.5 text-[10px] font-semibold text-[var(--accent)]">
                              Fatura informada
                            </span>
                          )}
                          {isIncluded && (
                            <span className="rounded-full bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-amber-700 dark:text-amber-300">
                              Já incluída na fatura
                            </span>
                          )}
                        </div>
                        <p className="text-[11px] text-[var(--fg-muted)]">
                          {formatIsoDateBr(tx.date)}
                          {!isSub && tx.installment_total && tx.installment_total > 1
                            ? ` · ${tx.installment_number}/${tx.installment_total}`
                            : ""}
                        </p>
                      </div>
                      <span
                        className={`shrink-0 font-semibold tabular-nums ${
                          isCredit
                            ? "text-[var(--success)]"
                            : isIncluded
                              ? "text-[var(--fg-muted)] line-through"
                              : "text-[var(--fg)]"
                        }`}
                      >
                        <MoneyValue
                          cents={tx.amount_cents}
                          prefix={isCredit ? "-" : undefined}
                        />
                      </span>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Assinaturas futuras previstas neste mês (não ocupam limite até o dia da cobrança) */}
          {futureSubscriptionsInMonth.length > 0 && (
            <div>
              <div className="mb-2 flex items-center gap-1.5 text-xs font-semibold text-[var(--fg-muted)]">
                <CalendarClock className="h-3.5 w-3.5 text-[var(--accent)]" />
                <span>
                  Assinaturas previstas em{" "}
                  {formatStatementMonthPt(statementMonth)} (
                  {futureSubscriptionsInMonth.length})
                </span>
              </div>
              <p className="mb-2 text-[11px] text-[var(--fg-muted)]">
                Só ocupam o limite do cartão quando o dia da cobrança chegar.
              </p>
              <div className="space-y-1.5">
                {futureSubscriptionsInMonth.map((tx) => (
                  <div
                    key={tx.id}
                    className="flex items-center justify-between gap-2 rounded-xl border border-dashed border-[var(--border)] bg-[var(--bg)]/50 px-3 py-2 text-xs"
                  >
                    <div className="min-w-0">
                      <p className="truncate font-medium text-[var(--fg)]">
                        {tx.description}
                      </p>
                      <p className="text-[11px] text-[var(--fg-muted)]">
                        Cobra em {formatIsoDateBr(tx.date)} · Previsão
                      </p>
                    </div>
                    <span className="shrink-0 font-semibold text-[var(--fg)] tabular-nums">
                      <MoneyValue cents={tx.amount_cents} />
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
          </DirectionalSlide>
        </div>
      </MotionSheet>
    </>
  );
}

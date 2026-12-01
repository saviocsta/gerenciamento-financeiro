/**
 * Cálculos determinísticos de faturas, limite, teto pessoal, alertas (80%/100%),
 * simulação de compra e melhor cartão do dia em centavos inteiros.
 */

import {
  daysInMonth,
  diffDaysIso,
  formatPartsToIso,
  parseIsoParts,
} from "./business-days";
import { addYearMonths } from "./forecast";
import { assertSafeCents, type Cents } from "./money";

export type CardStatementStatus = "open" | "closed" | "paid" | "overdue";
export type CardAlertLevel = "none" | "warning_80" | "exceeded_100";

export interface CardSummaryInput {
  id: string;
  name: string;
  color: string;
  limitCents: Cents;
  personalLimitCents?: Cents | null;
  closingDay: number;
  dueDay: number;
  last4?: string | null;
  isActive?: boolean;
}

export interface CardTransactionInput {
  id: string;
  creditCardId: string | null;
  statementMonth: string | null;
  type: "income" | "expense" | "savings";
  amountCents: Cents;
  date: string;
  status: "paid" | "pending";
  statementPaymentId?: string | null;
}

export interface CardStatementRecordInput {
  id: string;
  creditCardId: string;
  statementMonth: string; // YYYY-MM
  status: CardStatementStatus;
  paidAmountCents: Cents;
  paidAt: string | null;
  paidAccountId: string | null;
}

export interface CardStatementSummary {
  card: CardSummaryInput;
  statementMonth: string; // YYYY-MM
  closingDateIso: string;
  dueDateIso: string;
  statementStatus: CardStatementStatus;
  statementTotalCents: Cents;
  statementPaidCents: Cents;
  statementPendingCents: Cents;
  usedLimitCents: Cents;
  availableLimitCents: Cents;
  limitUsagePct: number;
  personalLimitCents: Cents | null;
  personalLimitUsagePct: number | null;
  limitAlertLevel: CardAlertLevel;
  personalAlertLevel: CardAlertLevel;
  effectiveAlertLevel: CardAlertLevel;
  transactionCount: number;
  statementRecordId: string | null;
  paidAccountId: string | null;
  paidAt: string | null;
}

export interface CardPurchaseSimulationResult {
  cardId: string;
  cardName: string;
  totalAmountCents: Cents;
  installments: number;
  installmentAmountCents: Cents;
  firstStatementMonth: string;
  lastStatementMonth: string;
  schedule: { statementMonth: string; amountCents: Cents }[];
  currentUsedLimitCents: Cents;
  projectedUsedLimitCents: Cents;
  projectedAvailableLimitCents: Cents;
  exceedsCardLimit: boolean;
  exceedsPersonalLimit: boolean;
  alertLevel: CardAlertLevel;
}

export interface BestCardRecommendation {
  card: CardSummaryInput;
  statementMonth: string;
  dueDateIso: string;
  daysUntilDue: number;
  availableLimitCents: Cents;
  reason: string;
}

function resolveAlertLevel(usagePct: number | null): CardAlertLevel {
  if (usagePct === null) return "none";
  if (usagePct >= 100) return "exceeded_100";
  if (usagePct >= 80) return "warning_80";
  return "none";
}

function maxAlertLevel(a: CardAlertLevel, b: CardAlertLevel): CardAlertLevel {
  const rank: Record<CardAlertLevel, number> = {
    none: 0,
    warning_80: 1,
    exceeded_100: 2,
  };
  return rank[a] >= rank[b] ? a : b;
}

/**
 * Determina a competência (YYYY-MM) da fatura para uma compra no cartão.
 * Compras feitas após o dia de fechamento entram na fatura do mês seguinte.
 */
export function computeStatementMonth(
  purchaseDateIso: string,
  closingDay: number,
): string {
  const { year, month, day } = parseIsoParts(purchaseDateIso);
  const clampedClosing = Math.min(closingDay, daysInMonth(year, month));

  if (day <= clampedClosing) {
    return `${year}-${String(month).padStart(2, "0")}`;
  }

  const nextMonthDate = new Date(Date.UTC(year, month, 1));
  return `${nextMonthDate.getUTCFullYear()}-${String(nextMonthDate.getUTCMonth() + 1).padStart(2, "0")}`;
}

/**
 * Calcula a data de fechamento e vencimento da fatura para uma competência YYYY-MM.
 */
export function getStatementDates(
  statementMonth: string,
  closingDay: number,
  dueDay: number,
): { closingDateIso: string; dueDateIso: string } {
  const match = /^(\d{4})-(\d{2})$/.exec(statementMonth);
  if (!match) {
    throw new Error(`Competência de fatura inválida: ${statementMonth}`);
  }
  const year = Number(match[1]);
  const month = Number(match[2]);

  const closingDateIso = formatPartsToIso(
    year,
    month,
    Math.min(closingDay, daysInMonth(year, month)),
  );

  // Se o vencimento for menor que o fechamento (ex.: fecha dia 25, vence dia 05), vence no mês seguinte
  if (dueDay < closingDay) {
    const nextDt = new Date(Date.UTC(year, month, 1));
    const nextYear = nextDt.getUTCFullYear();
    const nextMonth = nextDt.getUTCMonth() + 1;
    return {
      closingDateIso,
      dueDateIso: formatPartsToIso(
        nextYear,
        nextMonth,
        Math.min(dueDay, daysInMonth(nextYear, nextMonth)),
      ),
    };
  }

  return {
    closingDateIso,
    dueDateIso: formatPartsToIso(
      year,
      month,
      Math.min(dueDay, daysInMonth(year, month)),
    ),
  };
}

/**
 * Determina o status da fatura (aberta, fechada, paga ou atrasada).
 */
export function resolveStatementStatus(params: {
  statementTotalCents: Cents;
  statementPaidCents: Cents;
  closingDateIso: string;
  dueDateIso: string;
  referenceDateIso: string;
  explicitStatus?: CardStatementStatus | null;
}): CardStatementStatus {
  const {
    statementTotalCents,
    statementPaidCents,
    closingDateIso,
    dueDateIso,
    referenceDateIso,
    explicitStatus,
  } = params;

  if (statementTotalCents > 0 && statementPaidCents >= statementTotalCents) {
    return "paid";
  }

  if (explicitStatus === "paid" && statementTotalCents === 0) {
    return "paid";
  }

  if (statementTotalCents === 0) {
    return referenceDateIso <= closingDateIso ? "open" : "closed";
  }

  if (referenceDateIso > dueDateIso) {
    return "overdue";
  }

  if (referenceDateIso > closingDateIso) {
    return "closed";
  }

  return "open";
}

export function computeCardStatementSummary(
  card: CardSummaryInput,
  statementMonth: string,
  transactions: readonly CardTransactionInput[],
  options?: {
    referenceDateIso?: string;
    statements?: readonly CardStatementRecordInput[];
  },
): CardStatementSummary {
  const { closingDateIso, dueDateIso } = getStatementDates(
    statementMonth,
    card.closingDay,
    card.dueDay,
  );

  const referenceDateIso =
    options?.referenceDateIso ?? `${statementMonth}-01`;
  const statements = options?.statements ?? [];

  const statementRecordByMonth = new Map<string, CardStatementRecordInput>();
  for (const st of statements) {
    if (st.creditCardId === card.id) {
      statementRecordByMonth.set(st.statementMonth, st);
    }
  }

  // Agrupa compras por competência da fatura para calcular limite utilizado com precisão
  // (descontando pagamentos totais ou parciais já registrados nas faturas)
  const pendingByMonth = new Map<string, Cents>();
  let statementTotalCents = 0;
  let statementTxPaidCents = 0;
  let statementTxPendingCents = 0;
  let transactionCount = 0;

  for (const tx of transactions) {
    if (tx.creditCardId !== card.id || tx.type !== "expense") continue;
    // Nunca contar o próprio lançamento de pagamento da fatura como compra no cartão
    if (tx.statementPaymentId) continue;

    const txStatement =
      tx.statementMonth ?? computeStatementMonth(tx.date, card.closingDay);

    if (tx.status === "pending") {
      pendingByMonth.set(
        txStatement,
        assertSafeCents((pendingByMonth.get(txStatement) ?? 0) + tx.amountCents),
      );
    }

    if (txStatement === statementMonth) {
      transactionCount += 1;
      statementTotalCents = assertSafeCents(statementTotalCents + tx.amountCents);
      if (tx.status === "paid") {
        statementTxPaidCents = assertSafeCents(statementTxPaidCents + tx.amountCents);
      } else {
        statementTxPendingCents = assertSafeCents(
          statementTxPendingCents + tx.amountCents,
        );
      }
    }
  }

  // Limite ocupado = soma de todas as compras/parcelas pendentes em todas as faturas,
  // abatendo pagamentos parciais/totais registrados na tabela credit_card_statements
  let usedLimitCents = 0;
  for (const [ym, monthPendingCents] of pendingByMonth.entries()) {
    const rec = statementRecordByMonth.get(ym);
    const recPaid = rec ? Math.max(0, rec.paidAmountCents) : 0;
    const remainingForMonth = Math.max(0, monthPendingCents - recPaid);
    usedLimitCents = assertSafeCents(usedLimitCents + remainingForMonth);
  }

  const currentRecord = statementRecordByMonth.get(statementMonth) ?? null;
  const statementPaidCents = assertSafeCents(
    Math.min(
      statementTotalCents,
      Math.max(
        statementTxPaidCents,
        currentRecord?.paidAmountCents ?? 0,
      ),
    ),
  );
  const statementPendingCents = assertSafeCents(
    Math.max(0, statementTotalCents - statementPaidCents),
  );

  const statementStatus = resolveStatementStatus({
    statementTotalCents,
    statementPaidCents,
    closingDateIso,
    dueDateIso,
    referenceDateIso,
    explicitStatus: currentRecord?.status ?? null,
  });

  const availableLimitCents = assertSafeCents(card.limitCents - usedLimitCents);
  const limitUsagePct =
    card.limitCents > 0
      ? Math.round((usedLimitCents / card.limitCents) * 100)
      : 0;

  const personalLimitCents =
    card.personalLimitCents != null && card.personalLimitCents > 0
      ? card.personalLimitCents
      : null;

  // Teto pessoal acompanha a fatura do mês selecionado (ou limite usado quando maior)
  const personalLimitUsagePct =
    personalLimitCents !== null
      ? Math.round((statementTotalCents / personalLimitCents) * 100)
      : null;

  const limitAlertLevel = resolveAlertLevel(
    card.limitCents > 0 ? limitUsagePct : null,
  );
  const personalAlertLevel = resolveAlertLevel(personalLimitUsagePct);
  const effectiveAlertLevel = maxAlertLevel(limitAlertLevel, personalAlertLevel);

  return {
    card,
    statementMonth,
    closingDateIso,
    dueDateIso,
    statementStatus,
    statementTotalCents,
    statementPaidCents,
    statementPendingCents,
    usedLimitCents,
    availableLimitCents,
    limitUsagePct,
    personalLimitCents,
    personalLimitUsagePct,
    limitAlertLevel,
    personalAlertLevel,
    effectiveAlertLevel,
    transactionCount,
    statementRecordId: currentRecord?.id ?? null,
    paidAccountId: currentRecord?.paidAccountId ?? null,
    paidAt: currentRecord?.paidAt ?? null,
  };
}

/**
 * Simula uma compra (à vista ou parcelada) em um cartão de crédito,
 * mostrando em quais faturas as parcelas cairão e o impacto no limite e no teto pessoal.
 */
export function simulateCardPurchase(params: {
  card: CardSummaryInput;
  amountCents: Cents;
  installments: number;
  purchaseDateIso: string;
  transactions: readonly CardTransactionInput[];
  statements?: readonly CardStatementRecordInput[];
}): CardPurchaseSimulationResult {
  const safeAmount = assertSafeCents(Math.max(0, params.amountCents));
  const safeInstallments = Math.max(
    1,
    Math.min(48, Math.floor(params.installments)),
  );

  const firstStatementMonth = computeStatementMonth(
    params.purchaseDateIso,
    params.card.closingDay,
  );

  const baseInstallment = Math.floor(safeAmount / safeInstallments);
  const remainder = safeAmount - baseInstallment * safeInstallments;

  const schedule: { statementMonth: string; amountCents: Cents }[] = [];
  for (let i = 0; i < safeInstallments; i += 1) {
    const ym = addYearMonths(firstStatementMonth, i);
    const cents = assertSafeCents(
      i === 0 ? baseInstallment + remainder : baseInstallment,
    );
    schedule.push({ statementMonth: ym, amountCents: cents });
  }

  const currentSummary = computeCardStatementSummary(
    params.card,
    firstStatementMonth,
    params.transactions,
    {
      referenceDateIso: params.purchaseDateIso,
      statements: params.statements,
    },
  );

  const projectedUsedLimitCents = assertSafeCents(
    currentSummary.usedLimitCents + safeAmount,
  );
  const projectedAvailableLimitCents = assertSafeCents(
    params.card.limitCents - projectedUsedLimitCents,
  );

  const firstInstallmentCents = schedule[0]?.amountCents ?? 0;
  const projectedFirstStatementCents = assertSafeCents(
    currentSummary.statementTotalCents + firstInstallmentCents,
  );

  const exceedsCardLimit =
    params.card.limitCents > 0 && projectedUsedLimitCents > params.card.limitCents;
  const exceedsPersonalLimit =
    currentSummary.personalLimitCents !== null &&
    projectedFirstStatementCents > currentSummary.personalLimitCents;

  const projectedLimitPct =
    params.card.limitCents > 0
      ? Math.round((projectedUsedLimitCents / params.card.limitCents) * 100)
      : null;
  const projectedPersonalPct =
    currentSummary.personalLimitCents !== null
      ? Math.round(
          (projectedFirstStatementCents / currentSummary.personalLimitCents) *
            100,
        )
      : null;

  return {
    cardId: params.card.id,
    cardName: params.card.name,
    totalAmountCents: safeAmount,
    installments: safeInstallments,
    installmentAmountCents: firstInstallmentCents,
    firstStatementMonth,
    lastStatementMonth:
      schedule[schedule.length - 1]?.statementMonth ?? firstStatementMonth,
    schedule,
    currentUsedLimitCents: currentSummary.usedLimitCents,
    projectedUsedLimitCents,
    projectedAvailableLimitCents,
    exceedsCardLimit,
    exceedsPersonalLimit,
    alertLevel: maxAlertLevel(
      resolveAlertLevel(projectedLimitPct),
      resolveAlertLevel(projectedPersonalPct),
    ),
  };
}

/**
 * Escolhe o "Melhor cartão do dia": cartão ativo com maior prazo até o vencimento
 * para uma compra feita em `referenceDateIso` (priorizando cartões com limite disponível).
 */
export function pickBestCardForToday(params: {
  cards: readonly CardSummaryInput[];
  transactions: readonly CardTransactionInput[];
  statements?: readonly CardStatementRecordInput[];
  referenceDateIso: string;
}): BestCardRecommendation | null {
  const activeCards = params.cards.filter((c) => c.isActive !== false);
  if (activeCards.length === 0) return null;

  const candidates = activeCards.map((card) => {
    const statementMonth = computeStatementMonth(
      params.referenceDateIso,
      card.closingDay,
    );
    const summary = computeCardStatementSummary(
      card,
      statementMonth,
      params.transactions,
      {
        referenceDateIso: params.referenceDateIso,
        statements: params.statements,
      },
    );
    const daysUntilDue = Math.max(
      0,
      diffDaysIso(params.referenceDateIso, summary.dueDateIso),
    );
    return {
      card,
      statementMonth,
      dueDateIso: summary.dueDateIso,
      daysUntilDue,
      availableLimitCents: summary.availableLimitCents,
      hasAvailableLimit:
        card.limitCents === 0 || summary.availableLimitCents > 0,
    };
  });

  candidates.sort((a, b) => {
    if (a.hasAvailableLimit !== b.hasAvailableLimit) {
      return a.hasAvailableLimit ? -1 : 1;
    }
    if (b.daysUntilDue !== a.daysUntilDue) {
      return b.daysUntilDue - a.daysUntilDue;
    }
    return b.availableLimitCents - a.availableLimitCents;
  });

  const best = candidates[0];
  if (!best) return null;

  return {
    card: best.card,
    statementMonth: best.statementMonth,
    dueDateIso: best.dueDateIso,
    daysUntilDue: best.daysUntilDue,
    availableLimitCents: best.availableLimitCents,
    reason:
      best.daysUntilDue === 1
        ? "1 dia até o vencimento"
        : `${best.daysUntilDue} dias até o vencimento`,
  };
}

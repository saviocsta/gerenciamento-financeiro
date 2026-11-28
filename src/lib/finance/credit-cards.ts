/**
 * Cálculos determinísticos de faturas e limite de cartões de crédito em centavos inteiros.
 */

import { daysInMonth, formatPartsToIso, parseIsoParts } from "./business-days";
import { assertSafeCents, type Cents } from "./money";

export interface CardSummaryInput {
  id: string;
  name: string;
  color: string;
  limitCents: Cents;
  closingDay: number;
  dueDay: number;
  last4?: string | null;
}

export interface CardTransactionInput {
  id: string;
  creditCardId: string | null;
  statementMonth: string | null;
  type: "income" | "expense" | "savings";
  amountCents: Cents;
  date: string;
  status: "paid" | "pending";
}

export interface CardStatementSummary {
  card: CardSummaryInput;
  statementMonth: string; // YYYY-MM
  closingDateIso: string;
  dueDateIso: string;
  statementTotalCents: Cents;
  statementPaidCents: Cents;
  statementPendingCents: Cents;
  usedLimitCents: Cents;
  availableLimitCents: Cents;
  limitUsagePct: number;
  transactionCount: number;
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

export function computeCardStatementSummary(
  card: CardSummaryInput,
  statementMonth: string,
  transactions: readonly CardTransactionInput[],
): CardStatementSummary {
  const { closingDateIso, dueDateIso } = getStatementDates(
    statementMonth,
    card.closingDay,
    card.dueDay,
  );

  let statementTotalCents = 0;
  let statementPaidCents = 0;
  let statementPendingCents = 0;
  let usedLimitCents = 0;
  let transactionCount = 0;

  for (const tx of transactions) {
    if (tx.creditCardId !== card.id || tx.type !== "expense") continue;

    const txStatement =
      tx.statementMonth ?? computeStatementMonth(tx.date, card.closingDay);

    if (tx.status === "pending") {
      usedLimitCents = assertSafeCents(usedLimitCents + tx.amountCents);
    }

    if (txStatement === statementMonth) {
      transactionCount += 1;
      statementTotalCents = assertSafeCents(statementTotalCents + tx.amountCents);
      if (tx.status === "paid") {
        statementPaidCents = assertSafeCents(statementPaidCents + tx.amountCents);
      } else {
        statementPendingCents = assertSafeCents(
          statementPendingCents + tx.amountCents,
        );
      }
    }
  }

  const availableLimitCents = assertSafeCents(card.limitCents - usedLimitCents);
  const limitUsagePct =
    card.limitCents > 0
      ? Math.round((usedLimitCents / card.limitCents) * 100)
      : 0;

  return {
    card,
    statementMonth,
    closingDateIso,
    dueDateIso,
    statementTotalCents,
    statementPaidCents,
    statementPendingCents,
    usedLimitCents,
    availableLimitCents,
    limitUsagePct,
    transactionCount,
  };
}

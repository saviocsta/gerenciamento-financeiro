/**
 * Motor puro do Calendário Financeiro Mensal em centavos inteiros.
 *
 * Agrupa por dia do mês:
 * - Entradas automáticas (Salário, Adiantamento, 13º, Férias)
 * - Faturas consolidadas de cartão na data de vencimento real (`dueDateIso`)
 * - Lançamentos manuais (contas, entradas, guardado, compras no cartão e assinaturas)
 *
 * Calcula o saldo projetado dia a dia sem duplicar compras no cartão (que entram via fatura).
 */

import { isNeutralForBudgetTotals } from "@/lib/finance/accounts";
import {
  daysInMonth,
  formatPartsToIso,
  parseIsoParts,
} from "@/lib/finance/business-days";
import {
  isCardPurchaseTx,
  isCardSubscriptionTx,
  type CardStatementBillEntry,
} from "@/lib/finance/credit-cards";
import { assertSafeCents, type Cents } from "@/lib/finance/money";

export interface CalendarIncomeEventInput {
  id: string;
  label: string;
  adjustedDate: string;
  amountCents: Cents;
  eventType: string;
}

export interface CalendarTransactionInput {
  id: string;
  type: "income" | "expense" | "savings";
  description: string;
  amountCents: Cents;
  date: string;
  status: "paid" | "pending";
  categoryId: string | null;
  creditCardId: string | null;
  statementPaymentId: string | null;
  transferGroupId: string | null;
  isCltPayrollLoan: boolean;
  notes: string;
}

export type CalendarDayItemKind =
  | "auto_income"
  | "card_statement"
  | "transaction";

export interface CalendarDayItem {
  id: string;
  kind: CalendarDayItemKind;
  title: string;
  subtitle?: string;
  amountCents: Cents;
  direction: "in" | "out" | "card_info";
  isSubscription?: boolean;
  isCardStatement?: boolean;
  transactionId?: string;
  href?: string;
}

export interface CalendarDayCell {
  dateIso: string;
  dayNumber: number;
  isToday: boolean;
  incomeCents: Cents;
  outflowCents: Cents;
  cardPurchasesCents: Cents;
  endOfDayBalanceCents: Cents;
  hasIncome: boolean;
  hasOutflow: boolean;
  hasCardStatementDue: boolean;
  hasSubscription: boolean;
  items: CalendarDayItem[];
}

export interface MonthlyCalendarModel {
  month: string; // YYYY-MM
  year: number;
  monthNumber: number;
  leadingEmptySlots: number; // 0 = Domingo .. 6 = Sábado
  days: CalendarDayCell[];
}

export function buildMonthlyCalendarModel(params: {
  month: string;
  todayIso: string;
  openingBalanceCents: Cents;
  transactions: readonly CalendarTransactionInput[];
  automaticIncomeEvents: readonly CalendarIncomeEventInput[];
  statementBills: readonly CardStatementBillEntry[];
  registeredCardIds: ReadonlySet<string>;
  categoryNames?: ReadonlyMap<string, string>;
  cardNames?: ReadonlyMap<string, string>;
}): MonthlyCalendarModel {
  const safeMonth = /^\d{4}-\d{2}$/.test(params.month)
    ? params.month
    : params.todayIso.slice(0, 7);
  const { year, month: monthNumber } = parseIsoParts(`${safeMonth}-01`);
  const totalDays = daysInMonth(year, monthNumber);
  const firstWeekday = new Date(Date.UTC(year, monthNumber - 1, 1)).getUTCDay();

  const daysByIso = new Map<string, CalendarDayCell>();
  const orderedDays: CalendarDayCell[] = [];

  for (let d = 1; d <= totalDays; d += 1) {
    const dateIso = formatPartsToIso(year, monthNumber, d);
    const cell: CalendarDayCell = {
      dateIso,
      dayNumber: d,
      isToday: dateIso === params.todayIso,
      incomeCents: 0,
      outflowCents: 0,
      cardPurchasesCents: 0,
      endOfDayBalanceCents: params.openingBalanceCents,
      hasIncome: false,
      hasOutflow: false,
      hasCardStatementDue: false,
      hasSubscription: false,
      items: [],
    };
    daysByIso.set(dateIso, cell);
    orderedDays.push(cell);
  }

  // 1) Entradas automáticas (Salário, 13º, Férias)
  for (const ev of params.automaticIncomeEvents) {
    const cell = daysByIso.get(ev.adjustedDate);
    if (!cell || ev.amountCents <= 0) continue;
    cell.incomeCents = assertSafeCents(cell.incomeCents + ev.amountCents);
    cell.hasIncome = true;
    cell.items.push({
      id: `auto:${ev.id}`,
      kind: "auto_income",
      title: ev.label,
      subtitle: "Salário e Renda",
      amountCents: ev.amountCents,
      direction: "in",
    });
  }

  // 2) Faturas consolidadas na data de vencimento real
  for (const bill of params.statementBills) {
    const cell = daysByIso.get(bill.dueDateIso);
    if (!cell || bill.totalCents <= 0) continue;
    cell.outflowCents = assertSafeCents(cell.outflowCents + bill.totalCents);
    cell.hasCardStatementDue = true;
    cell.hasOutflow = true;
    cell.items.push({
      id: bill.id,
      kind: "card_statement",
      title: bill.description,
      subtitle:
        bill.status === "paid"
          ? "Fatura paga"
          : `Vence neste dia · ${bill.transactionCount} ${bill.transactionCount === 1 ? "item" : "itens"}`,
      amountCents: bill.totalCents,
      direction: "out",
      isCardStatement: true,
      href: "/categorias?aba=cartoes",
    });
  }

  // 3) Lançamentos do mês
  for (const tx of params.transactions) {
    const cell = daysByIso.get(tx.date);
    if (!cell) continue;
    if (tx.transferGroupId || tx.statementPaymentId) continue;

    const isNeutral = isNeutralForBudgetTotals({
      transferGroupId: tx.transferGroupId,
      statementPaymentId: tx.statementPaymentId,
      notes: tx.notes,
    });
    const isCardExpense =
      tx.type === "expense" &&
      Boolean(tx.creditCardId) &&
      params.registeredCardIds.has(tx.creditCardId!);
    const isSub = isCardSubscriptionTx({ notes: tx.notes });
    const isCardPurchase = isCardPurchaseTx({
      creditCardId: tx.creditCardId,
      type: tx.type,
      statementPaymentId: tx.statementPaymentId,
      notes: tx.notes,
    });

    if (isSub) {
      cell.hasSubscription = true;
    }

    const catName = tx.categoryId
      ? params.categoryNames?.get(tx.categoryId)
      : undefined;
    const cardName = tx.creditCardId
      ? params.cardNames?.get(tx.creditCardId)
      : undefined;

    if (tx.type === "income" && !isNeutral) {
      cell.incomeCents = assertSafeCents(cell.incomeCents + tx.amountCents);
      cell.hasIncome = true;
      cell.items.push({
        id: tx.id,
        kind: "transaction",
        title: tx.description,
        subtitle: catName ?? "Entrada",
        amountCents: tx.amountCents,
        direction: "in",
        transactionId: tx.id,
      });
    } else if (isCardExpense) {
      // Compra no cartão aparece informativamente no dia, sem descontar do caixa antes do vencimento da fatura
      if (isCardPurchase) {
        cell.cardPurchasesCents = assertSafeCents(
          cell.cardPurchasesCents + tx.amountCents,
        );
        cell.items.push({
          id: tx.id,
          kind: "transaction",
          title: tx.description,
          subtitle: isSub
            ? `Assinatura · ${cardName ?? "Cartão"}`
            : `No cartão · ${cardName ?? "Cartão"}`,
          amountCents: tx.amountCents,
          direction: "card_info",
          isSubscription: isSub,
          transactionId: tx.id,
        });
      }
    } else if (!tx.isCltPayrollLoan && !isNeutral) {
      cell.outflowCents = assertSafeCents(cell.outflowCents + tx.amountCents);
      cell.hasOutflow = true;
      cell.items.push({
        id: tx.id,
        kind: "transaction",
        title: tx.description,
        subtitle: isSub
          ? `Assinatura · ${catName ?? "Assinaturas"}`
          : tx.type === "savings"
            ? "Guardado"
            : (catName ?? "Conta"),
        amountCents: tx.amountCents,
        direction: "out",
        isSubscription: isSub,
        transactionId: tx.id,
      });
    }
  }

  // 4) Saldo acumulado dia a dia
  let running = params.openingBalanceCents;
  for (const cell of orderedDays) {
    running = assertSafeCents(running + cell.incomeCents - cell.outflowCents);
    cell.endOfDayBalanceCents = running;
  }

  return {
    month: safeMonth,
    year,
    monthNumber,
    leadingEmptySlots: firstWeekday,
    days: orderedDays,
  };
}

/**
 * Cálculos determinísticos de faturas, limite, teto pessoal, alertas (80%/100%),
 * assinaturas (previsão vs limite), faturas manuais sem duplicidade,
 * simulação de compra e melhor cartão do dia em centavos inteiros.
 *
 * Regra unificada em todo o app:
 * - O mês da fatura (`statementMonth`, YYYY-MM) é SEMPRE definido pela DATA DE VENCIMENTO.
 * - Compras e parcelas entram na fatura conforme o dia de fechamento e vencem no mês correspondente.
 * - Faturas informadas manualmente ficam travadas no mês de vencimento informado e nunca são reclassificadas pelo fechamento.
 * - Assinaturas só ocupam limite quando o dia da cobrança chegar; cobranças futuras aparecem como previsão por mês.
 * - Compras marcadas como "já incluídas na fatura manual" não somam duas vezes no cartão nem no saldo global.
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

export const MANUAL_STATEMENT_TAG = "[fatura-manual]";
export const SUBSCRIPTION_TAG = "[assinatura]";
export const INCLUDED_IN_STATEMENT_TAG = "[incluida-na-fatura]";
export const PIX_CREDIT_TAG = "[pix-no-credito]";
export const CARD_CREDIT_TAG = "[estorno-cartao]";

/**
 * Regra do dia exato do fechamento do cartão:
 * - `true` (padrão): compra feita no próprio dia de fechamento (`day <= closingDay`)
 *   ainda entra na fatura que fecha nesse dia; a partir do dia seguinte (`day > closingDay`)
 *   vai para a próxima fatura.
 * - `false`: compra feita no dia de fechamento (`day >= closingDay`) já entra na próxima fatura.
 */
export const DEFAULT_CLOSING_DAY_INCLUDES_PURCHASE = true;

export interface StatementMonthRuleOptions {
  closingDayIncludesPurchase?: boolean;
}

const SHORT_MONTHS_PT = [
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
] as const;

/**
 * Formata YYYY-MM como "jan/27", "mar/27", "dez/26" (nunca exibe "2027-03" na UI).
 */
export function formatStatementMonthPt(ym: string): string {
  const m = /^(\d{4})-(\d{2})$/.exec(ym);
  if (!m) return ym;
  const idx = Math.max(0, Math.min(11, Number(m[2]) - 1));
  return `${SHORT_MONTHS_PT[idx]}/${m[1].slice(2)}`;
}

export function isManualCardStatementTx(tx: {
  notes?: string | null;
  isManualStatement?: boolean;
}): boolean {
  if (tx.isManualStatement) return true;
  return Boolean(tx.notes && tx.notes.includes(MANUAL_STATEMENT_TAG));
}

export function isCardSubscriptionTx(tx: {
  notes?: string | null;
  isSubscription?: boolean;
  recurrenceKind?: "recurring" | "installment" | null;
}): boolean {
  if (tx.isSubscription) return true;
  if (tx.recurrenceKind === "recurring") return true;
  return Boolean(tx.notes && tx.notes.includes(SUBSCRIPTION_TAG));
}

export function isIncludedInManualStatementTx(tx: {
  notes?: string | null;
  includedInManualStatement?: boolean;
}): boolean {
  if (tx.includedInManualStatement) return true;
  return Boolean(tx.notes && tx.notes.includes(INCLUDED_IN_STATEMENT_TAG));
}

export function isPixCreditTx(tx: { notes?: string | null }): boolean {
  return Boolean(tx.notes && tx.notes.includes(PIX_CREDIT_TAG));
}

export function isCardCreditTx(tx: { notes?: string | null }): boolean {
  return Boolean(tx.notes && tx.notes.includes(CARD_CREDIT_TAG));
}

export function stripCardMetaTags(notes: string | null | undefined): string {
  if (!notes) return "";
  return notes
    .replaceAll(MANUAL_STATEMENT_TAG, "")
    .replaceAll(SUBSCRIPTION_TAG, "")
    .replaceAll(INCLUDED_IN_STATEMENT_TAG, "")
    .replaceAll(PIX_CREDIT_TAG, "")
    .replaceAll(CARD_CREDIT_TAG, "")
    .replace(/\s{2,}/g, " ")
    .trim();
}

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
  notes?: string | null;
  isManualStatement?: boolean;
  isSubscription?: boolean;
  includedInManualStatement?: boolean;
  recurrenceKind?: "recurring" | "installment" | null;
}

export interface CardStatementRecordInput {
  id: string;
  creditCardId: string;
  statementMonth: string; // YYYY-MM (mês de vencimento)
  status: CardStatementStatus;
  paidAmountCents: Cents;
  paidAt: string | null;
  paidAccountId: string | null;
}

export interface CardStatementSummary {
  card: CardSummaryInput;
  statementMonth: string; // YYYY-MM (mês de vencimento)
  closingDateIso: string;
  dueDateIso: string;
  statementStatus: CardStatementStatus;
  /** Total efetivo da fatura (excluindo compras marcadas como já incluídas em fatura manual) */
  statementTotalCents: Cents;
  statementPaidCents: Cents;
  statementPendingCents: Cents;
  /** Assinaturas futuras previstas nesta fatura cujo dia da cobrança ainda não chegou */
  subscriptionForecastInMonthCents: Cents;
  /** Total de assinaturas futuras em todos os meses (não consomem limite hoje) */
  totalFutureSubscriptionsCents: Cents;
  /** Quantidade de faturas manuais registradas nesta competência */
  hasManualStatementInMonth: boolean;
  /** Limite efetivamente ocupado hoje (parcelas + faturas manuais + compras + assinaturas já cobradas) */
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
 * Formata YYYY-MM-DD como "DD/MM" (ex.: "2026-12-25" -> "25/12").
 */
export function formatShortDayMonthPt(isoDate: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate);
  if (!m) return isoDate;
  return `${m[3]}/${m[2]}`;
}

/**
 * Formata texto claro de qual fatura uma compra entra, com datas de fechamento e vencimento.
 * Exemplo (fecha 25, vence 01, jan/27):
 *   "Entra na fatura de jan/27 · fecha 25/12 · vence 01/01"
 */
export function formatStatementEntryLabel(
  statementMonth: string,
  closingDay: number,
  dueDay: number,
): string {
  const { closingDateIso, dueDateIso } = getStatementDates(
    statementMonth,
    closingDay,
    dueDay,
  );
  return `Entra na fatura de ${formatStatementMonthPt(statementMonth)} · fecha ${formatShortDayMonthPt(closingDateIso)} · vence ${formatShortDayMonthPt(dueDateIso)}`;
}

/**
 * Retorna true quando o lançamento é uma compra/assinatura/parcela individual no cartão de crédito
 * (ou seja, NÃO é conta a pagar avulsa, nem pagamento de fatura, nem fatura manual consolidada).
 */
export function isCardPurchaseTx(tx: {
  creditCardId?: string | null;
  credit_card_id?: string | null;
  type: "income" | "expense" | "savings";
  statementPaymentId?: string | null;
  statement_payment_id?: string | null;
  notes?: string | null;
  isManualStatement?: boolean;
}): boolean {
  const cardId = tx.creditCardId ?? tx.credit_card_id;
  const stmtPayId = tx.statementPaymentId ?? tx.statement_payment_id;
  if (!cardId || tx.type !== "expense" || stmtPayId) return false;
  return !isManualCardStatementTx(tx);
}

/**
 * Determina a competência (YYYY-MM) da fatura para uma compra no cartão,
 * definida sempre pela DATA DE VENCIMENTO da fatura.
 *
 * Regra do dia exato de fechamento (configurável em `options.closingDayIncludesPurchase`):
 * - `true` (padrão): `day <= closingDay` entra na fatura atual; `day > closingDay` entra na próxima.
 * - `false`: `day < closingDay` entra na fatura atual; `day >= closingDay` entra na próxima.
 *
 * Exemplo 1 (PicPay: fecha 14, vence 20 — dueDay >= closingDay):
 *   - Compra em 2027-01-14 (<= 14) -> fecha 14/01, vence 20/01 -> "2027-01" (jan/27)
 *   - Compra em 2027-01-15 (> 14)  -> fecha 14/02, vence 20/02 -> "2027-02" (fev/27)
 * Exemplo 2 (Nubank: fecha 25, vence 01 — dueDay < closingDay):
 *   - Compra em 2026-12-25 (<= 25) -> fecha 25/12, vence 01/01/2027 -> "2027-01" (jan/27)
 *   - Compra em 2026-12-26 (> 25)  -> fecha 25/01/2027, vence 01/02/2027 -> "2027-02" (fev/27)
 */
export function computeStatementMonth(
  purchaseDateIso: string,
  closingDay: number,
  dueDay?: number,
  options?: StatementMonthRuleOptions,
): string {
  const { year, month, day } = parseIsoParts(purchaseDateIso);
  const clampedClosing = Math.min(closingDay, daysInMonth(year, month));
  const includeClosingDay =
    options?.closingDayIncludesPurchase ?? DEFAULT_CLOSING_DAY_INCLUDES_PURCHASE;

  const fitsCurrentClosing = includeClosingDay
    ? day <= clampedClosing
    : day < clampedClosing;

  let closingYm: string;
  if (fitsCurrentClosing) {
    closingYm = `${year}-${String(month).padStart(2, "0")}`;
  } else {
    const nextMonthDate = new Date(Date.UTC(year, month, 1));
    closingYm = `${nextMonthDate.getUTCFullYear()}-${String(nextMonthDate.getUTCMonth() + 1).padStart(2, "0")}`;
  }

  // Se o vencimento é menor que o fechamento (ex.: fecha 25, vence 01), a fatura vence no mês seguinte
  if (dueDay !== undefined && dueDay < closingDay) {
    return addYearMonths(closingYm, 1);
  }

  return closingYm;
}

/**
 * Calcula a data de fechamento e a data de vencimento da fatura para uma competência YYYY-MM,
 * onde `statementMonth` representa sempre o MÊS DE VENCIMENTO da fatura.
 *
 * Exemplo 1 (PicPay: fecha 14, vence 20), statementMonth = "2027-01":
 *   - closingDateIso = "2027-01-14", dueDateIso = "2027-01-20"
 * Exemplo 2 (Nubank: fecha 25, vence 01), statementMonth = "2027-01":
 *   - closingDateIso = "2026-12-25", dueDateIso = "2027-01-01" (virada de ano!)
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

  const dueDateIso = formatPartsToIso(
    year,
    month,
    Math.min(dueDay, daysInMonth(year, month)),
  );

  // Se vence antes do fechamento (ex.: fecha 25, vence 01), o fechamento aconteceu no mês anterior
  if (dueDay < closingDay) {
    const prevYm = addYearMonths(statementMonth, -1);
    const prevYear = Number(prevYm.slice(0, 4));
    const prevMonth = Number(prevYm.slice(5, 7));
    return {
      closingDateIso: formatPartsToIso(
        prevYear,
        prevMonth,
        Math.min(closingDay, daysInMonth(prevYear, prevMonth)),
      ),
      dueDateIso,
    };
  }

  return {
    closingDateIso: formatPartsToIso(
      year,
      month,
      Math.min(closingDay, daysInMonth(year, month)),
    ),
    dueDateIso,
  };
}

/**
 * Resolve o mês de fatura efetivo de uma transação de cartão:
 * - Faturas manuais mantêm estritamente o `statementMonth` informado (nunca reclassificadas pelo fechamento).
 * - Demais compras usam `statementMonth` salvo ou calculam por fechamento + vencimento.
 */
export function resolveTransactionStatementMonth(
  tx: Pick<CardTransactionInput, "statementMonth" | "date" | "notes" | "isManualStatement">,
  card: Pick<CardSummaryInput, "closingDay" | "dueDay">,
): string {
  if (tx.statementMonth && /^\d{4}-\d{2}$/.test(tx.statementMonth)) {
    return tx.statementMonth;
  }
  if (isManualCardStatementTx(tx)) {
    return tx.date.slice(0, 7);
  }
  return computeStatementMonth(tx.date, card.closingDay, card.dueDay);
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

  // Agrupa pendências por competência da fatura para calcular limite ocupado com exatidão
  const pendingByMonth = new Map<string, Cents>();
  const creditByMonth = new Map<string, Cents>();
  let statementTotalCents = 0;
  let statementCreditsCents = 0;
  let statementTxPaidCents = 0;
  let subscriptionForecastInMonthCents = 0;
  let totalFutureSubscriptionsCents = 0;
  let hasManualStatementInMonth = false;
  let transactionCount = 0;

  for (const tx of transactions) {
    if (tx.creditCardId !== card.id) continue;
    // Nunca contar o próprio lançamento de pagamento da fatura como compra no cartão
    if (tx.statementPaymentId) continue;

    // Estorno / crédito / cashback na fatura do cartão: abate o total da fatura e libera limite
    if (isCardCreditTx(tx)) {
      const txStatement = resolveTransactionStatementMonth(tx, card);
      creditByMonth.set(
        txStatement,
        assertSafeCents((creditByMonth.get(txStatement) ?? 0) + tx.amountCents),
      );
      if (txStatement === statementMonth) {
        transactionCount += 1;
        statementCreditsCents = assertSafeCents(
          statementCreditsCents + tx.amountCents,
        );
      }
      continue;
    }

    if (tx.type !== "expense") continue;

    const txStatement = resolveTransactionStatementMonth(tx, card);
    const isManual = isManualCardStatementTx(tx);
    const isSubscription = isCardSubscriptionTx(tx);
    const isFutureSubscription =
      isSubscription && tx.status === "pending" && tx.date > referenceDateIso;
    const isIncludedInManual = isIncludedInManualStatementTx(tx);

    if (txStatement === statementMonth) {
      transactionCount += 1;
      if (isManual) {
        hasManualStatementInMonth = true;
      }
    }

    // Compra marcada como "já incluída na fatura manual" não soma duas vezes
    if (isIncludedInManual) {
      continue;
    }

    // Assinatura futura cujo dia de cobrança ainda não chegou: entra em previsão, NÃO ocupa limite hoje
    if (isFutureSubscription) {
      totalFutureSubscriptionsCents = assertSafeCents(
        totalFutureSubscriptionsCents + tx.amountCents,
      );
      if (txStatement === statementMonth) {
        subscriptionForecastInMonthCents = assertSafeCents(
          subscriptionForecastInMonthCents + tx.amountCents,
        );
        statementTotalCents = assertSafeCents(
          statementTotalCents + tx.amountCents,
        );
      }
      continue;
    }

    if (tx.status === "pending") {
      pendingByMonth.set(
        txStatement,
        assertSafeCents((pendingByMonth.get(txStatement) ?? 0) + tx.amountCents),
      );
    }

    if (txStatement === statementMonth) {
      statementTotalCents = assertSafeCents(statementTotalCents + tx.amountCents);
      if (tx.status === "paid") {
        statementTxPaidCents = assertSafeCents(statementTxPaidCents + tx.amountCents);
      }
    }
  }

  // Abate estornos/créditos da fatura selecionada (sem ficar negativo)
  statementTotalCents = assertSafeCents(
    Math.max(0, statementTotalCents - statementCreditsCents),
  );

  // Limite ocupado hoje = compras + parcelas + faturas manuais pendentes + assinaturas já cobradas,
  // abatendo estornos/créditos e pagamentos parciais/totais registrados na tabela credit_card_statements
  let usedLimitCents = 0;
  for (const [ym, monthPendingCents] of pendingByMonth.entries()) {
    const rec = statementRecordByMonth.get(ym);
    const recPaid = rec ? Math.max(0, rec.paidAmountCents) : 0;
    const monthCredits = creditByMonth.get(ym) ?? 0;
    const remainingForMonth = Math.max(
      0,
      monthPendingCents - monthCredits - recPaid,
    );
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
    subscriptionForecastInMonthCents,
    totalFutureSubscriptionsCents,
    hasManualStatementInMonth,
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
 * mostrando em quais faturas (por vencimento) as parcelas cairão e o impacto no limite e no teto pessoal.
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
    params.card.dueDay,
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
      card.dueDay,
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

export interface CardStatementBillEntry {
  id: string;
  cardId: string;
  cardName: string;
  cardColor: string;
  closingDay: number;
  dueDay: number;
  statementMonth: string; // YYYY-MM (mês de vencimento)
  closingDateIso: string;
  dueDateIso: string;
  description: string;
  totalCents: Cents;
  paidCents: Cents;
  pendingCents: Cents;
  status: "paid" | "pending";
  statementStatus: CardStatementStatus;
  transactionCount: number;
}

/**
 * Consolida as faturas de cada cartão por competência (YYYY-MM de vencimento),
 * retornando valor total, valor pago, valor pendente e data de vencimento real.
 *
 * Usado em "Próximas contas", "Disponível por dia" e previsões para que
 * compras individuais no cartão nunca entrem como contas avulsas nem marquem "Atrasada".
 */
export function buildCardStatementBills(params: {
  cards: readonly CardSummaryInput[];
  transactions: readonly CardTransactionInput[];
  statements?: readonly CardStatementRecordInput[];
  referenceDateIso: string;
}): CardStatementBillEntry[] {
  const { cards, transactions, statements = [], referenceDateIso } = params;
  if (cards.length === 0) return [];

  const cardById = new Map(cards.map((c) => [c.id, c]));
  const monthsByCard = new Map<string, Set<string>>();

  const registerMonth = (cardId: string, ym: string) => {
    if (!/^\d{4}-\d{2}$/.test(ym)) return;
    let set = monthsByCard.get(cardId);
    if (!set) {
      set = new Set<string>();
      monthsByCard.set(cardId, set);
    }
    set.add(ym);
  };

  for (const tx of transactions) {
    if (!tx.creditCardId || tx.type !== "expense" || tx.statementPaymentId) {
      continue;
    }
    const card = cardById.get(tx.creditCardId);
    if (!card) continue;
    const ym = resolveTransactionStatementMonth(tx, card);
    registerMonth(card.id, ym);
  }

  for (const st of statements) {
    if (!cardById.has(st.creditCardId)) continue;
    registerMonth(st.creditCardId, st.statementMonth);
  }

  const bills: CardStatementBillEntry[] = [];

  for (const card of cards) {
    const months = monthsByCard.get(card.id);
    if (!months || months.size === 0) continue;

    for (const ym of Array.from(months).sort()) {
      const summary = computeCardStatementSummary(card, ym, transactions, {
        referenceDateIso,
        statements,
      });
      if (summary.statementTotalCents <= 0) continue;

      bills.push({
        id: `card-statement:${card.id}:${ym}`,
        cardId: card.id,
        cardName: card.name,
        cardColor: card.color,
        closingDay: card.closingDay,
        dueDay: card.dueDay,
        statementMonth: ym,
        closingDateIso: summary.closingDateIso,
        dueDateIso: summary.dueDateIso,
        description: `Fatura ${card.name} (${formatStatementMonthPt(ym)})`,
        totalCents: summary.statementTotalCents,
        paidCents: summary.statementPaidCents,
        pendingCents: summary.statementPendingCents,
        status: summary.statementPendingCents <= 0 ? "paid" : "pending",
        statementStatus: summary.statementStatus,
        transactionCount: summary.transactionCount,
      });
    }
  }

  return bills.sort(
    (a, b) =>
      a.dueDateIso.localeCompare(b.dueDateIso) ||
      a.cardName.localeCompare(b.cardName, "pt-BR"),
  );
}

export interface BudgetCycleTransaction {
  id: string;
  type: "income" | "expense" | "savings";
  amountCents: Cents;
  date: string;
  status: "paid" | "pending";
  isCltPayrollLoan?: boolean;
  isNeutralTransferOrCardPayment?: boolean;
  installmentTotal?: number | null;
}

/**
 * Monta a lista de movimentações para o "Disponível por dia" e previsões:
 * - Remove despesas individuais feitas em cartões cadastrados (compras, assinaturas e faturas manuais avulsas);
 * - Substitui pela fatura consolidada de cada cartão, posicionada na data de vencimento (`dueDateIso`).
 */
export function buildBudgetTransactionsWithCardStatements(params: {
  cards: readonly CardSummaryInput[];
  transactions: readonly (CardTransactionInput & {
    isCltPayrollLoan?: boolean;
    isNeutralTransferOrCardPayment?: boolean;
    installmentTotal?: number | null;
  })[];
  statements?: readonly CardStatementRecordInput[];
  referenceDateIso: string;
}): {
  budgetTransactions: BudgetCycleTransaction[];
  statementBills: CardStatementBillEntry[];
} {
  const cardIds = new Set(params.cards.map((c) => c.id));
  const statementBills = buildCardStatementBills({
    cards: params.cards,
    transactions: params.transactions,
    statements: params.statements,
    referenceDateIso: params.referenceDateIso,
  });

  const nonCardTransactions: BudgetCycleTransaction[] = [];
  for (const tx of params.transactions) {
    // Despesas vinculadas a um cartão entram via fatura consolidada (nunca na data da compra)
    if (tx.type === "expense" && tx.creditCardId && cardIds.has(tx.creditCardId)) {
      continue;
    }
    nonCardTransactions.push({
      id: tx.id,
      type: tx.type,
      amountCents: tx.amountCents,
      date: tx.date,
      status: tx.status,
      isCltPayrollLoan: tx.isCltPayrollLoan,
      isNeutralTransferOrCardPayment: tx.isNeutralTransferOrCardPayment,
      installmentTotal: tx.installmentTotal,
    });
  }

  const billTransactions: BudgetCycleTransaction[] = statementBills.map(
    (bill) => ({
      id: bill.id,
      type: "expense",
      amountCents: bill.totalCents,
      date: bill.dueDateIso,
      status: bill.status,
      isCltPayrollLoan: false,
      isNeutralTransferOrCardPayment: false,
      installmentTotal: null,
    }),
  );

  return {
    budgetTransactions: [...nonCardTransactions, ...billTransactions],
    statementBills,
  };
}

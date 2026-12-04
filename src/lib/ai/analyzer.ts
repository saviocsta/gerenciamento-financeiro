/**
 * Pré-agregador determinístico de diagnóstico financeiro para a camada de IA.
 * Regra permanente: a IA nunca calcula números do zero — ela recebe apenas
 * resultados exatos em centavos gerados pelo motor financeiro testado.
 */

import {
  filterTransactionsRespectingAccountBalanceDates,
  isNeutralForBudgetTotals,
  resolvePlanBalanceBase,
} from "@/lib/finance/accounts";
import { computeCategoryBudgetStatus } from "@/lib/finance/categories";
import {
  buildBudgetTransactionsWithCardStatements,
  computeCardStatementSummary,
  computeStatementMonth,
} from "@/lib/finance/credit-cards";
import {
  addYearMonths,
  calculateMonthlyForecast,
  parseYearMonth,
} from "@/lib/finance/forecast";
import {
  formatCentsToBrl,
  parseBrlToCents,
  sumCents,
  type Cents,
} from "@/lib/finance/money";
import {
  buildEffectivePayEvents,
  calculatePayCycleSummary,
  resolveScheduleAmountsForMonth,
} from "@/lib/finance/pay-cycles";
import { stripAccents } from "@/lib/import-export/parse";
import { mapPayScheduleRowToResolved } from "@/lib/supabase/pay-schedule-mapper";
import type {
  AccountRow,
  CategoryRow,
  CreditCardRow,
  CreditCardStatementRow,
  GoalRow,
  HolidayRow,
  PayEventRow,
  PayScheduleRow,
  PlanRow,
  TransactionRow,
} from "@/lib/supabase/types";

export interface SavingsSuggestion {
  id: string;
  title: string;
  rationale: string;
  monthlySavingsCents: Cents;
  sixMonthSavingsCents: Cents;
  categoryId?: string;
}

export type ProposedAiAction =
  | {
      kind: "set_category_limit";
      label: string;
      categoryId: string;
      categoryName: string;
      monthlyLimitCents: Cents;
    }
  | {
      kind: "create_goal";
      label: string;
      name: string;
      targetCents: Cents;
      monthlyContributionCents: Cents;
    };

export interface DigestMonthExpenseItem {
  description: string;
  amountCents: Cents;
  categoryName: string;
  isMandatory: boolean;
  status: "paid" | "pending";
  isFixedInstallment: boolean;
  date: string;
  installmentLabel: string | null;
}

export interface DigestMonthSummary {
  month: string;
  openingBalanceCents: Cents;
  payInflowsCents: Cents;
  otherInflowsCents: Cents;
  totalOutflowsCents: Cents;
  savingsCents: Cents;
  netMonthCents: Cents;
  closingBalanceCents: Cents;
  topExpenses: DigestMonthExpenseItem[];
}

export interface DigestRecurringExpenseSummary {
  description: string;
  categoryName: string;
  isMandatory: boolean;
  isInstallment: boolean;
  totalCents: Cents;
  pendingTotalCents: Cents;
  monthlyAvgCents: Cents;
  occurrences: number;
  months: string[];
}

export interface DigestCreditCardSummary {
  id: string;
  name: string;
  limitCents: Cents;
  usedLimitCents: Cents;
  availableLimitCents: Cents;
  personalLimitCents: Cents | null;
  closingDay: number;
  dueDay: number;
  nextStatementMonth: string;
  nextStatementPendingCents: Cents;
}

export interface PlanFinancialDigest {
  planId: string;
  planName: string;
  referenceDate: string;
  currentMonth: string;
  inAccountsTodayCents: Cents;
  creditCards: DigestCreditCardSummary[];
  cycle: {
    cycleStartDate: string;
    cycleEndDate: string;
    nextPayDate: string;
    remainingDays: number;
    openingBalanceCents: Cents;
    totalInflowsCents: Cents;
    totalOutflowsCents: Cents;
    remainingCents: Cents;
    availablePerDayCents: Cents;
  };
  currentMonthTotals: {
    incomeCents: Cents;
    expenseCents: Cents;
    savingsCents: Cents;
    netCents: Cents;
    mandatoryExpenseCents: Cents;
    discretionaryExpenseCents: Cents;
    pendingBillsCents: Cents;
  };
  topExpenseCategories: {
    categoryId: string;
    name: string;
    spentCents: Cents;
    monthlyLimitCents: Cents | null;
    usagePct: number | null;
    level: string;
  }[];
  budgetAlerts: {
    categoryId: string;
    name: string;
    spentCents: Cents;
    monthlyLimitCents: Cents;
    usagePct: number;
    exceeded: boolean;
  }[];
  forecast6m: {
    negativeMonths: { month: string; closingBalanceCents: Cents }[];
    lowestBalanceMonth: { month: string; closingBalanceCents: Cents } | null;
    finalBalanceCents: Cents;
  };
  /** Projeção detalhada mês a mês para os próximos 12 meses (com despesas reais de cada mês) */
  monthlyBreakdown: DigestMonthSummary[];
  /** Maiores gastos recorrentes/parcelados/relevantes nos próximos 6 meses */
  topExpensesInHorizon: DigestRecurringExpenseSummary[];
  /** Resumo das regras de salário ativas, empréstimos CLT e aumentos programados */
  activeSchedules: {
    name: string;
    frequency: string;
    currentMonthNetCents: Cents;
    loans: {
      label: string;
      totalCents: Cents;
      startMonth: string | null;
      endMonth: string | null;
    }[];
    salaryAdjustments: {
      label: string;
      effectiveMonth: string;
      netBeforeLoansCents: Cents;
    }[];
  }[];
  /** Metas financeiras ativas */
  activeGoals: {
    name: string;
    targetCents: Cents;
    currentCents: Cents;
    monthlyContributionCents: Cents;
  }[];
  activeGoalsCount: number;
  savingsSuggestions: SavingsSuggestion[];
}

const INVESTMENT_KEYWORDS = [
  "onde investir",
  "qual acao",
  "quais acoes",
  "comprar acoes",
  "fundo imobiliario",
  "fiis",
  "fii",
  "criptomoeda",
  "bitcoin",
  "ethereum",
  "tesouro direto",
  "tesouro selic",
  "cdb",
  "lci",
  "lca",
  "bolsa de valores",
  "ibovespa",
  "carteira de investimentos",
  "recomendacao de investimento",
  "recomendar investimento",
  "qual investimento",
  "melhor investimento",
  "renda variavel",
  "day trade",
  "corretora",
  "etf",
  "bdr",
];

export const INVESTMENT_REFUSAL_MESSAGE =
  "Não faço recomendações de investimentos (como ações, FIIs, criptomoedas, CDBs, Tesouro ou fundos). Posso ajudar apenas com a organização do seu orçamento, controle de gastos, previsões de saldo, limites de categorias e metas de economia neste planejamento.";

export function containsInvestmentAdviceRequest(message: string): boolean {
  const norm = stripAccents(message);
  return INVESTMENT_KEYWORDS.some((kw) => norm.includes(kw));
}

function formatYmBr(ym: string): string {
  const [y, m] = ym.split("-");
  if (!y || !m) return ym;
  return `${m}/${y}`;
}

/**
 * Identifica se um lançamento corresponde a parcela fixa / financiamento já assumido
 * (não faz sentido sugerir "cortar 20%" de uma parcela de moto/financiamento em andamento).
 */
export function isFixedInstallmentExpense(tx: {
  description: string;
  installment_total?: number | null;
  installment_number?: number | null;
}): boolean {
  if ((tx.installment_total ?? 0) > 1 || (tx.installment_number ?? 0) > 0) {
    return true;
  }
  const norm = stripAccents(tx.description);
  if (/\b\d{1,3}\s*\/\s*\d{1,3}\b/.test(norm)) return true;
  if (
    norm.includes("parcela") ||
    norm.includes("financiamento") ||
    norm.includes("consorcio") ||
    norm.includes("emprestimo") ||
    norm.includes("consignado")
  ) {
    return true;
  }
  return false;
}

export function buildPlanFinancialDigest(params: {
  plan: PlanRow;
  todayIso: string;
  schedules: PayScheduleRow[];
  payEvents: PayEventRow[];
  holidays: HolidayRow[];
  categories: CategoryRow[];
  transactions: TransactionRow[];
  goals: GoalRow[];
  accounts?: AccountRow[];
  creditCards?: CreditCardRow[];
  creditCardStatements?: CreditCardStatementRow[];
}): PlanFinancialDigest {
  const currentMonth = params.todayIso.slice(0, 7);
  const categoryNameById = new Map(params.categories.map((c) => [c.id, c.name]));

  const scheduleInputs = params.schedules.map(mapPayScheduleRowToResolved);

  const eventInputs = params.payEvents.map((e) => ({
    id: e.id,
    payScheduleId: e.pay_schedule_id,
    referenceMonth: e.reference_month,
    eventType: e.event_type,
    label: e.label,
    scheduledDate: e.scheduled_date,
    adjustedDate: e.adjusted_date,
    amountCents: e.amount_cents,
    status: e.status,
    notes: e.notes,
  }));

  const accountInputs = (params.accounts ?? []).map((a) => ({
    id: a.id,
    name: a.name,
    color: a.color,
    initialBalanceCents: a.initial_balance_cents,
    balanceDate: a.balance_date,
    isActive: a.is_active,
    sortOrder: a.sort_order,
  }));

  const balanceBase = resolvePlanBalanceBase({
    planInitialBalanceCents: params.plan.initial_balance_cents,
    planInitialBalanceDate: params.plan.initial_balance_date,
    accounts: accountInputs,
    transactions: params.transactions.map((t) => ({
      id: t.id,
      accountId: t.account_id,
      creditCardId: t.credit_card_id,
      type: t.type,
      amountCents: t.amount_cents,
      date: t.date,
      status: t.status,
      transferGroupId: t.transfer_group_id,
      statementPaymentId: t.statement_payment_id,
    })),
  });

  const effectiveTransactions = filterTransactionsRespectingAccountBalanceDates(
    params.transactions,
    accountInputs,
  );

  const cardInputs = (params.creditCards ?? []).map((c) => ({
    id: c.id,
    name: c.name,
    color: c.color,
    limitCents: c.limit_cents,
    personalLimitCents: c.personal_limit_cents,
    closingDay: c.closing_day,
    dueDay: c.due_day,
    last4: c.last4,
    isActive: c.is_active,
  }));
  const cardTxInputs = effectiveTransactions.map((t) => ({
    id: t.id,
    creditCardId: t.credit_card_id,
    statementMonth: t.statement_month,
    type: t.type,
    amountCents: t.amount_cents,
    date: t.date,
    status: t.status,
    statementPaymentId: t.statement_payment_id,
    notes: t.notes,
    isCltPayrollLoan: t.is_clt_payroll_loan,
    isNeutralTransferOrCardPayment: isNeutralForBudgetTotals(t),
    installmentTotal: t.installment_total,
  }));
  const statementInputs = (params.creditCardStatements ?? []).map((s) => ({
    id: s.id,
    creditCardId: s.credit_card_id,
    statementMonth: s.statement_month,
    status: s.status,
    paidAmountCents: s.paid_amount_cents,
    paidAt: s.paid_at,
    paidAccountId: s.paid_account_id,
  }));

  const { budgetTransactions: txInputs } =
    buildBudgetTransactionsWithCardStatements({
      cards: cardInputs,
      transactions: cardTxInputs,
      statements: statementInputs,
      referenceDateIso: params.todayIso,
    });

  const creditCardsDigest: DigestCreditCardSummary[] = cardInputs
    .filter((c) => c.isActive !== false)
    .map((card) => {
      const nextStmtYm = computeStatementMonth(
        params.todayIso,
        card.closingDay,
        card.dueDay,
      );
      const summary = computeCardStatementSummary(
        card,
        nextStmtYm,
        cardTxInputs,
        {
          referenceDateIso: params.todayIso,
          statements: statementInputs,
        },
      );
      return {
        id: card.id,
        name: card.name,
        limitCents: card.limitCents,
        usedLimitCents: summary.usedLimitCents,
        availableLimitCents: summary.availableLimitCents,
        personalLimitCents: summary.personalLimitCents,
        closingDay: card.closingDay,
        dueDay: card.dueDay,
        nextStatementMonth: nextStmtYm,
        nextStatementPendingCents: summary.statementPendingCents,
      };
    });

  const holidayInputs = params.holidays.map((h) => ({
    date: h.date,
    name: h.name,
    scope: h.scope,
    isRecurringAnnual: h.is_recurring_annual,
  }));

  const cycle = calculatePayCycleSummary({
    initialBalanceCents: balanceBase.initialBalanceCents,
    initialBalanceDate: balanceBase.initialBalanceDate,
    referenceDate: params.todayIso,
    schedules: scheduleInputs,
    manualEvents: eventInputs,
    transactions: txInputs,
    customHolidays: holidayInputs,
  });

  // Projeção de 12 meses (usamos os 6 primeiros para forecast6m e todos para monthlyBreakdown)
  const forecast12m = calculateMonthlyForecast({
    initialBalanceCents: balanceBase.initialBalanceCents,
    initialBalanceDate: balanceBase.initialBalanceDate,
    startMonth: currentMonth,
    endMonth: addYearMonths(currentMonth, 11),
    schedules: scheduleInputs,
    manualEvents: eventInputs,
    transactions: txInputs,
    customHolidays: holidayInputs,
    todayIso: params.todayIso,
  });

  const first6Months = forecast12m.months.slice(0, 6);
  const negativeMonths6m = first6Months.filter((m) => m.closingBalanceCents < 0);
  const lowestBalance6m = first6Months.reduce<(typeof first6Months)[number] | null>(
    (lowest, cur) =>
      !lowest || cur.closingBalanceCents < lowest.closingBalanceCents
        ? cur
        : lowest,
    null,
  );
  const finalBalance6m =
    first6Months.at(-1)?.closingBalanceCents ?? balanceBase.initialBalanceCents;

  // Entradas automáticas do mês atual (salário + 13º + férias + extras)
  const currentMonthPayEvents = buildEffectivePayEvents(
    scheduleInputs,
    eventInputs,
    [parseYearMonth(currentMonth)],
    holidayInputs,
  );
  const autoIncomeCurrentMonth = sumCents(
    currentMonthPayEvents
      .filter((ev) => ev.amountCents > 0)
      .map((ev) => ev.amountCents),
  );

  const monthTx = params.transactions.filter(
    (t) => t.date.slice(0, 7) === currentMonth,
  );
  const manualIncomeCents = sumCents(
    monthTx.filter((t) => t.type === "income").map((t) => t.amount_cents),
  );
  const incomeCents = manualIncomeCents + autoIncomeCurrentMonth;

  const expenseTx = monthTx.filter(
    (t) => t.type === "expense" && !t.is_clt_payroll_loan,
  );
  const expenseCents = sumCents(expenseTx.map((t) => t.amount_cents));
  const savingsCents = sumCents(
    monthTx.filter((t) => t.type === "savings").map((t) => t.amount_cents),
  );
  const mandatoryExpenseCents = sumCents(
    expenseTx.filter((t) => t.is_mandatory).map((t) => t.amount_cents),
  );
  const discretionaryExpenseCents = expenseCents - mandatoryExpenseCents;
  const pendingBillsCents = sumCents(
    expenseTx
      .filter((t) => t.status === "pending")
      .map((t) => t.amount_cents),
  );

  // Gastos por categoria no mês atual
  const spentByCat = new Map<string, Cents>();
  const discretionaryByCat = new Map<string, Cents>();
  for (const tx of expenseTx) {
    if (!tx.category_id) continue;
    spentByCat.set(
      tx.category_id,
      (spentByCat.get(tx.category_id) ?? 0) + tx.amount_cents,
    );
    // Sugestões de corte neste mês devem considerar apenas gastos ainda pendentes,
    // opcionais e que não sejam parcelas fixas / financiamentos já assumidos.
    if (
      tx.status === "pending" &&
      !tx.is_mandatory &&
      !isFixedInstallmentExpense(tx)
    ) {
      discretionaryByCat.set(
        tx.category_id,
        (discretionaryByCat.get(tx.category_id) ?? 0) + tx.amount_cents,
      );
    }
  }

  const catDetails = params.categories
    .map((cat) => {
      const spent = spentByCat.get(cat.id) ?? 0;
      const budget = computeCategoryBudgetStatus({
        spentCents: spent,
        monthlyLimitCents: cat.monthly_limit_cents,
        alertThresholdPct: cat.alert_threshold_pct,
      });
      return {
        categoryId: cat.id,
        name: cat.name,
        spentCents: spent,
        monthlyLimitCents: cat.monthly_limit_cents,
        usagePct: budget.usagePct,
        level: budget.level,
      };
    })
    .filter((c) => c.spentCents > 0)
    .sort((a, b) => b.spentCents - a.spentCents);

  const budgetAlerts = catDetails
    .filter(
      (c) =>
        c.monthlyLimitCents !== null &&
        c.usagePct !== null &&
        (c.level === "warning_80" || c.level === "exceeded"),
    )
    .map((c) => ({
      categoryId: c.categoryId,
      name: c.name,
      spentCents: c.spentCents,
      monthlyLimitCents: c.monthlyLimitCents as number,
      usagePct: c.usagePct as number,
      exceeded: c.level === "exceeded",
    }));

  // Monta breakdown mês a mês (12 meses) com as maiores despesas reais de cada mês
  const monthlyBreakdown: DigestMonthSummary[] = forecast12m.months.map((m) => {
    const mExpenses = params.transactions
      .filter(
        (t) =>
          t.date.slice(0, 7) === m.month &&
          t.type === "expense" &&
          !t.is_clt_payroll_loan,
      )
      .sort((a, b) => b.amount_cents - a.amount_cents)
      .slice(0, 15)
      .map((t) => ({
        description: t.description,
        amountCents: t.amount_cents,
        categoryName:
          (t.category_id ? categoryNameById.get(t.category_id) : null) ??
          "Sem categoria",
        isMandatory: t.is_mandatory,
        status: t.status,
        isFixedInstallment: isFixedInstallmentExpense(t),
        date: t.date,
        installmentLabel:
          t.installment_number && t.installment_total
            ? `${t.installment_number}/${t.installment_total}`
            : null,
      }));

    return {
      month: m.month,
      openingBalanceCents: m.openingBalanceCents,
      payInflowsCents: m.payInflowsCents,
      otherInflowsCents: m.txInflowsCents,
      totalOutflowsCents: m.totalExpensesCents,
      savingsCents: m.totalSavingsCents,
      netMonthCents: m.netChangeCents,
      closingBalanceCents: m.closingBalanceCents,
      topExpenses: mExpenses,
    };
  });

  // Agrupa maiores despesas nos próximos 6 meses (currentMonth .. +5)
  const horizonEnd6m = addYearMonths(currentMonth, 5);
  const groupedHorizon = new Map<
    string,
    {
      description: string;
      categoryName: string;
      isMandatory: boolean;
      isInstallment: boolean;
      totalCents: Cents;
      pendingTotalCents: Cents;
      occurrences: number;
      months: Set<string>;
    }
  >();

  for (const tx of params.transactions) {
    if (tx.type !== "expense" || tx.is_clt_payroll_loan) continue;
    const ym = tx.date.slice(0, 7);
    if (ym < currentMonth || ym > horizonEnd6m) continue;
    const key = stripAccents(tx.description).replace(/\s*\(\d+\/\d+\)\s*/g, "").trim();
    const existing = groupedHorizon.get(key);
    const catName =
      (tx.category_id ? categoryNameById.get(tx.category_id) : null) ??
      "Sem categoria";
    const txIsInstallment = isFixedInstallmentExpense(tx);
    const pendingAdd = tx.status === "pending" ? tx.amount_cents : 0;
    if (existing) {
      existing.totalCents += tx.amount_cents;
      existing.pendingTotalCents += pendingAdd;
      existing.occurrences += 1;
      existing.months.add(ym);
      if (!tx.is_mandatory) existing.isMandatory = false;
      if (txIsInstallment) existing.isInstallment = true;
    } else {
      groupedHorizon.set(key, {
        description: tx.description.replace(/\s*\(\d+\/\d+\)\s*$/g, "").trim(),
        categoryName: catName,
        isMandatory: tx.is_mandatory,
        isInstallment: txIsInstallment,
        totalCents: tx.amount_cents,
        pendingTotalCents: pendingAdd,
        occurrences: 1,
        months: new Set([ym]),
      });
    }
  }

  const topExpensesInHorizon: DigestRecurringExpenseSummary[] = Array.from(
    groupedHorizon.values(),
  )
    .map((item) => {
      const monthsArr = Array.from(item.months).sort();
      return {
        description: item.description,
        categoryName: item.categoryName,
        isMandatory: item.isMandatory,
        isInstallment: item.isInstallment,
        totalCents: item.totalCents,
        pendingTotalCents: item.pendingTotalCents,
        monthlyAvgCents: Math.round(
          item.totalCents / Math.max(1, monthsArr.length),
        ),
        occurrences: item.occurrences,
        months: monthsArr,
      };
    })
    .sort((a, b) => b.totalCents - a.totalCents)
    .slice(0, 12);

  // Sugestões concretas de economia com valores reais em centavos
  const savingsSuggestions: SavingsSuggestion[] = [];

  for (const alert of budgetAlerts) {
    if (alert.exceeded) {
      const excessCents = alert.spentCents - alert.monthlyLimitCents;
      if (excessCents > 0) {
        savingsSuggestions.push({
          id: `cap-${alert.categoryId}`,
          title: `Trazer "${alert.name}" de volta ao limite`,
          rationale: `Você gastou ${formatCentsToBrl(alert.spentCents)} sobre o limite de ${formatCentsToBrl(alert.monthlyLimitCents)}. Respeitar o teto nos próximos meses economiza ${formatCentsToBrl(excessCents)}/mês.`,
          monthlySavingsCents: excessCents,
          sixMonthSavingsCents: excessCents * 6,
          categoryId: alert.categoryId,
        });
      }
    }
  }

  // Redução de 15% nas 2 maiores categorias com gastos não obrigatórios no mês atual
  const discretionaryTop = Array.from(discretionaryByCat.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 2);

  for (const [catId, discCents] of discretionaryTop) {
    const save15 = Math.round(discCents * 0.15);
    if (save15 < 1000) continue;
    const catName =
      params.categories.find((c) => c.id === catId)?.name ?? "Categoria";
    savingsSuggestions.push({
      id: `trim-${catId}`,
      title: `Reduzir 15% nos gastos opcionais de "${catName}"`,
      rationale: `Você registrou ${formatCentsToBrl(discCents)} em gastos não obrigatórios em "${catName}" neste mês. Um corte moderado de 15% libera ${formatCentsToBrl(save15)}/mês (${formatCentsToBrl(save15 * 6)} em 6 meses).`,
      monthlySavingsCents: save15,
      sixMonthSavingsCents: save15 * 6,
      categoryId: catId,
    });
  }

  // Se o usuário marcou quase tudo como obrigatório, sugere foco nas maiores contas variáveis
  // ainda pendentes do horizonte (ignorando sempre gastos já pagos e parcelas fixas assumidas)
  if (savingsSuggestions.length < 2 && topExpensesInHorizon.length > 0) {
    const cardOrVariable = topExpensesInHorizon.filter((item) => {
      if (item.isInstallment || item.pendingTotalCents <= 0) return false;
      const catNorm = stripAccents(item.categoryName);
      return (
        !item.isMandatory ||
        catNorm.includes("lazer") ||
        catNorm.includes("alimenta") ||
        catNorm.includes("compras")
      );
    });
    for (const item of cardOrVariable.slice(0, 2)) {
      const trim20 = Math.round(
        (item.pendingTotalCents / Math.max(1, item.months.length)) * 0.2,
      );
      if (trim20 < 1000) continue;
      savingsSuggestions.push({
        id: `horizon-${stripAccents(item.description).slice(0, 20)}`,
        title: `Segurar gastos em "${item.description}" (${item.categoryName})`,
        rationale: `"${item.description}" ainda soma ${formatCentsToBrl(item.pendingTotalCents)} a pagar nos próximos meses. Reduzir 20% ou evitar novas compras aí libera cerca de ${formatCentsToBrl(trim20)}/mês.`,
        monthlySavingsCents: trim20,
        sixMonthSavingsCents: trim20 * 6,
      });
    }
  }

  if (negativeMonths6m.length > 0 && lowestBalance6m && lowestBalance6m.closingBalanceCents < 0) {
    const deficit = Math.abs(lowestBalance6m.closingBalanceCents);
    const monthsUntil = Math.max(
      1,
      first6Months.findIndex((m) => m.month === lowestBalance6m.month) + 1,
    );
    const monthlyAdjust = Math.ceil(deficit / monthsUntil);
    savingsSuggestions.push({
      id: "cover-deficit",
      title: `Zerar saldo negativo previsto em ${formatYmBr(lowestBalance6m.month)}`,
      rationale: `A projeção indica saldo de ${formatCentsToBrl(lowestBalance6m.closingBalanceCents)} em ${formatYmBr(lowestBalance6m.month)}. Economizar ou reforçar a renda em ${formatCentsToBrl(monthlyAdjust)}/mês pelos próximos ${monthsUntil} mês(es) evita ficar no vermelho.`,
      monthlySavingsCents: monthlyAdjust,
      sixMonthSavingsCents: monthlyAdjust * 6,
    });
  }

  const activeSchedules = scheduleInputs
    .filter((s) => s.isActive)
    .map((s) => {
      const currentResolved = resolveScheduleAmountsForMonth(s, currentMonth);
      return {
        name: s.name,
        frequency: s.frequency,
        currentMonthNetCents: currentResolved.monthlyNetCents,
        loans: (s.cltLoans ?? []).map((l) => ({
          label: l.label,
          totalCents: l.totalCents,
          startMonth: l.startMonth,
          endMonth: l.endMonth,
        })),
        salaryAdjustments: (s.salaryAdjustments ?? []).map((a) => ({
          label: a.label,
          effectiveMonth: a.effectiveMonth,
          netBeforeLoansCents: a.netBeforeLoansCents,
        })),
      };
    });

  const activeGoals = params.goals
    .filter((g) => g.status === "active")
    .map((g) => ({
      name: g.name,
      targetCents: g.target_cents,
      currentCents: g.current_cents,
      monthlyContributionCents: g.monthly_contribution_cents,
    }));

  return {
    planId: params.plan.id,
    planName: params.plan.name,
    referenceDate: params.todayIso,
    currentMonth,
    inAccountsTodayCents: balanceBase.inAccountsTodayCents,
    creditCards: creditCardsDigest,
    cycle: {
      cycleStartDate: cycle.cycleStartDate,
      cycleEndDate: cycle.cycleEndDate,
      nextPayDate: cycle.nextPayDate,
      remainingDays: cycle.remainingDays,
      openingBalanceCents: cycle.openingBalanceCents,
      totalInflowsCents: cycle.totalInflowsCents,
      totalOutflowsCents: cycle.totalOutflowsCents,
      remainingCents: cycle.remainingCents,
      availablePerDayCents: cycle.availablePerDayCents,
    },
    currentMonthTotals: {
      incomeCents,
      expenseCents,
      savingsCents,
      netCents: incomeCents - expenseCents - savingsCents,
      mandatoryExpenseCents,
      discretionaryExpenseCents,
      pendingBillsCents,
    },
    topExpenseCategories: catDetails.slice(0, 8),
    budgetAlerts,
    forecast6m: {
      negativeMonths: negativeMonths6m.map((m) => ({
        month: m.month,
        closingBalanceCents: m.closingBalanceCents,
      })),
      lowestBalanceMonth:
        lowestBalance6m && lowestBalance6m.closingBalanceCents < 0
          ? {
              month: lowestBalance6m.month,
              closingBalanceCents: lowestBalance6m.closingBalanceCents,
            }
          : null,
      finalBalanceCents: finalBalance6m,
    },
    monthlyBreakdown,
    topExpensesInHorizon,
    activeSchedules,
    activeGoals,
    activeGoalsCount: activeGoals.length,
    savingsSuggestions: savingsSuggestions.slice(0, 4),
  };
}

/**
 * Detecta solicitações de alteração estruturada no chat para apresentar
 * um cartão de confirmação explícita (nunca executa sozinho).
 */
export function detectProposedActionFromPrompt(
  message: string,
  categories: readonly CategoryRow[],
): ProposedAiAction | null {
  const norm = stripAccents(message);

  // 1) "definir limite de Alimentação para 800" / "limite Alimentação R$ 800,00"
  if (norm.includes("limite")) {
    const amountMatch = /(?:r\$\s*)?(\d{1,3}(?:\.\d{3})+(?:,\d{1,2})?|\d+(?:[.,]\d{1,2})?)\b/.exec(
      message,
    );
    if (amountMatch) {
      let cents = 0;
      try {
        cents = Math.abs(parseBrlToCents(amountMatch[1]));
      } catch {
        cents = 0;
      }
      if (cents > 0) {
        const matchedCat = categories.find((c) =>
          norm.includes(stripAccents(c.name)),
        );
        if (matchedCat) {
          return {
            kind: "set_category_limit",
            label: `Definir limite mensal de "${matchedCat.name}" para ${formatCentsToBrl(cents)}`,
            categoryId: matchedCat.id,
            categoryName: matchedCat.name,
            monthlyLimitCents: cents,
          };
        }
      }
    }
  }

  // 2) "criar meta Viagem de 5000"
  if (norm.includes("criar meta") || norm.includes("nova meta")) {
    const amountMatch = /(?:r\$\s*)?(\d{1,3}(?:\.\d{3})+(?:,\d{1,2})?|\d+(?:[.,]\d{1,2})?)\b/.exec(
      message,
    );
    if (amountMatch) {
      let targetCents = 0;
      try {
        targetCents = Math.abs(parseBrlToCents(amountMatch[1]));
      } catch {
        targetCents = 0;
      }
      if (targetCents > 0) {
        const nameMatch = /meta\s+(?:de\s+|para\s+)?([a-zA-ZÀ-ÿ0-9\s]{2,40}?)(?:\s+(?:de|no valor|r\$|\d)|$)/i.exec(
          message,
        );
        const goalName = (nameMatch?.[1] ?? "Nova meta financeira").trim();
        const monthlyContributionCents = Math.max(
          100,
          Math.round(targetCents / 12),
        );
        return {
          kind: "create_goal",
          label: `Criar meta "${goalName}" com objetivo de ${formatCentsToBrl(targetCents)}`,
          name: goalName,
          targetCents,
          monthlyContributionCents,
        };
      }
    }
  }

  return null;
}

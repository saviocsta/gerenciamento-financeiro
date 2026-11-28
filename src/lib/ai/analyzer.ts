/**
 * Pré-agregador determinístico de diagnóstico financeiro para a camada de IA.
 * Regra permanente: a IA nunca calcula números do zero — ela recebe apenas
 * resultados exatos em centavos gerados pelo motor financeiro testado.
 */

import { computeCategoryBudgetStatus } from "@/lib/finance/categories";
import { addYearMonths, calculateMonthlyForecast } from "@/lib/finance/forecast";
import { formatCentsToBrl, parseBrlToCents, sumCents, type Cents } from "@/lib/finance/money";
import { calculatePayCycleSummary } from "@/lib/finance/pay-cycles";
import { stripAccents } from "@/lib/import-export/parse";
import type {
  CategoryRow,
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

export interface PlanFinancialDigest {
  planId: string;
  planName: string;
  referenceDate: string;
  currentMonth: string;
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
  "swing trade",
];

export const INVESTMENT_REFUSAL_MESSAGE =
  "O Meu Bolso é uma ferramenta de organização e planejamento financeiro pessoal e não faz recomendações de investimentos (como ações, FIIs, renda fixa específica ou criptomoedas). Posso ajudar você a organizar seu orçamento, reduzir despesas, acompanhar metas ou evitar meses no negativo.";

export function containsInvestmentAdviceRequest(message: string): boolean {
  const norm = stripAccents(message);
  return INVESTMENT_KEYWORDS.some((kw) => norm.includes(kw));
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
}): PlanFinancialDigest {
  const currentMonth = params.todayIso.slice(0, 7);

  const scheduleInputs = params.schedules.map((s) => ({
    id: s.id,
    name: s.name,
    frequency: s.frequency,
    ruleType: s.rule_type,
    dayValue: s.day_value,
    secondDayValue: s.second_day_value,
    customDays: s.custom_days,
    countSaturday: s.count_saturday,
    anticipateNonBusinessDay: s.anticipate_non_business_day,
    postponeIfSaturday: s.postpone_if_saturday,
    defaultAmountCents: s.default_amount_cents,
    q1NetCents: s.q1_net_cents,
    q2NetCents: s.q2_net_cents,
    cltLoanEndMonth: s.clt_loan_end_month,
    cltLoanTotalCents: s.clt_loan_total_cents,
    cltLoanQ1Cents: s.clt_loan_q1_cents,
    cltLoanQ2Cents: s.clt_loan_q2_cents,
    isActive: s.is_active,
    effectiveFrom: s.effective_from,
    effectiveTo: s.effective_to,
  }));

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

  const txInputs = params.transactions.map((t) => ({
    id: t.id,
    type: t.type,
    amountCents: t.amount_cents,
    date: t.date,
    status: t.status,
  }));

  const holidayInputs = params.holidays.map((h) => ({
    date: h.date,
    name: h.name,
    scope: h.scope,
    isRecurringAnnual: h.is_recurring_annual,
  }));

  const cycle = calculatePayCycleSummary({
    initialBalanceCents: params.plan.initial_balance_cents,
    initialBalanceDate: params.plan.initial_balance_date,
    referenceDate: params.todayIso,
    schedules: scheduleInputs,
    manualEvents: eventInputs,
    transactions: txInputs,
    customHolidays: holidayInputs,
  });

  const forecast = calculateMonthlyForecast({
    initialBalanceCents: params.plan.initial_balance_cents,
    initialBalanceDate: params.plan.initial_balance_date,
    startMonth: currentMonth,
    endMonth: addYearMonths(currentMonth, 5),
    schedules: scheduleInputs,
    manualEvents: eventInputs,
    transactions: params.transactions.map((t) => ({
      id: t.id,
      type: t.type,
      amountCents: t.amount_cents,
      date: t.date,
      status: t.status,
      installmentTotal: t.installment_total,
    })),
    customHolidays: holidayInputs,
  });

  const monthTx = params.transactions.filter(
    (t) => t.date.slice(0, 7) === currentMonth,
  );
  const incomeCents = sumCents(
    monthTx.filter((t) => t.type === "income").map((t) => t.amount_cents),
  );
  const expenseTx = monthTx.filter((t) => t.type === "expense");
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
    if (!tx.is_mandatory) {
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

  // Redução de 15% nas 2 maiores categorias com gastos não obrigatórios
  const discretionaryTop = Array.from(discretionaryByCat.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 2);

  for (const [catId, discCents] of discretionaryTop) {
    const save15 = Math.round(discCents * 0.15);
    if (save15 < 1000) continue; // ignora valores abaixo de R$ 10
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

  if (forecast.negativeMonths.length > 0 && forecast.lowestBalanceMonth) {
    const deficit = Math.abs(forecast.lowestBalanceMonth.closingBalanceCents);
    const monthsUntil = Math.max(
      1,
      forecast.months.findIndex(
        (m) => m.month === forecast.lowestBalanceMonth?.month,
      ) + 1,
    );
    const monthlyAdjust = Math.ceil(deficit / monthsUntil);
    savingsSuggestions.push({
      id: "cover-deficit",
      title: `Zerar saldo negativo previsto em ${forecast.lowestBalanceMonth.month}`,
      rationale: `A projeção indica saldo de ${formatCentsToBrl(forecast.lowestBalanceMonth.closingBalanceCents)} em ${forecast.lowestBalanceMonth.month}. Economizar ou reforçar a renda em ${formatCentsToBrl(monthlyAdjust)}/mês evita ficar no vermelho.`,
      monthlySavingsCents: monthlyAdjust,
      sixMonthSavingsCents: monthlyAdjust * 6,
    });
  }

  return {
    planId: params.plan.id,
    planName: params.plan.name,
    referenceDate: params.todayIso,
    currentMonth,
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
    topExpenseCategories: catDetails.slice(0, 6),
    budgetAlerts,
    forecast6m: {
      negativeMonths: forecast.negativeMonths.map((m) => ({
        month: m.month,
        closingBalanceCents: m.closingBalanceCents,
      })),
      lowestBalanceMonth: forecast.lowestBalanceMonth
        ? {
            month: forecast.lowestBalanceMonth.month,
            closingBalanceCents: forecast.lowestBalanceMonth.closingBalanceCents,
          }
        : null,
      finalBalanceCents: forecast.finalBalanceCents,
    },
    activeGoalsCount: params.goals.filter((g) => g.status === "active").length,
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

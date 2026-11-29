/**
 * Motor determinístico de rolagem de saldo mês a mês, previsão até qualquer data
 * ou última parcela, metas financeiras e simulador "e se?".
 * Todos os valores em centavos inteiros.
 */

import { type HolidayEntry } from "./business-days";
import { assertSafeCents, type Cents } from "./money";
import {
  buildEffectivePayEvents,
  type CycleTransactionItem,
  type PayEventItem,
  type ResolvedPayScheduleInput,
} from "./pay-cycles";

export interface ScenarioAdjustments {
  monthlyIncomeDeltaCents?: Cents;
  monthlyExpenseDeltaCents?: Cents;
  expenseReductionPct?: number; // 0..90
  oneTimeExpenseCents?: Cents;
  oneTimeExpenseMonth?: string; // YYYY-MM
  newInstallmentAmountCents?: Cents;
  newInstallmentCount?: number;
  newInstallmentStartMonth?: string; // YYYY-MM
}

export interface MonthlyForecastPoint {
  month: string; // YYYY-MM
  openingBalanceCents: Cents;
  payInflowsCents: Cents;
  txInflowsCents: Cents;
  totalInflowsCents: Cents;
  totalExpensesCents: Cents;
  totalSavingsCents: Cents;
  netChangeCents: Cents;
  closingBalanceCents: Cents;
  isNegative: boolean;
}

export interface ForecastResult {
  startMonth: string;
  endMonth: string;
  lastInstallmentMonth: string | null;
  months: MonthlyForecastPoint[];
  negativeMonths: MonthlyForecastPoint[];
  lowestBalanceMonth: MonthlyForecastPoint | null;
  finalBalanceCents: Cents;
}

export function parseYearMonth(ym: string): { year: number; month: number } {
  const m = /^(\d{4})-(\d{2})$/.exec(ym);
  if (!m) throw new Error(`Mês inválido (YYYY-MM): ${ym}`);
  return { year: Number(m[1]), month: Number(m[2]) };
}

export function formatYearMonth(year: number, month: number): string {
  return `${year}-${String(month).padStart(2, "0")}`;
}

export function addYearMonths(ym: string, delta: number): string {
  const { year, month } = parseYearMonth(ym);
  const total = year * 12 + (month - 1) + delta;
  return formatYearMonth(Math.floor(total / 12), (total % 12) + 1);
}

export function enumerateYearMonths(
  startYm: string,
  endYm: string,
): { year: number; month: number; ym: string }[] {
  const start = parseYearMonth(startYm);
  const end = parseYearMonth(endYm);
  const startIdx = start.year * 12 + (start.month - 1);
  const endIdx = end.year * 12 + (end.month - 1);
  if (endIdx < startIdx) return [];

  // Limite de segurança: até 420 meses (35 anos = limite de parcelamento)
  const cappedEndIdx = Math.min(endIdx, startIdx + 420);
  const list: { year: number; month: number; ym: string }[] = [];
  for (let idx = startIdx; idx <= cappedEndIdx; idx += 1) {
    const year = Math.floor(idx / 12);
    const month = (idx % 12) + 1;
    list.push({ year, month, ym: formatYearMonth(year, month) });
  }
  return list;
}

/**
 * Descobre o mês (YYYY-MM) da última parcela ou lançamento futuro cadastrado.
 */
export function findLastInstallmentMonth(
  transactions: readonly { date: string; installmentTotal?: number | null }[],
): string | null {
  let latest: string | null = null;
  for (const tx of transactions) {
    if ((tx.installmentTotal ?? 0) > 1) {
      const ym = tx.date.slice(0, 7);
      if (!latest || ym > latest) {
        latest = ym;
      }
    }
  }
  return latest;
}

/**
 * Calcula a previsão mês a mês com rolagem automática de saldo (positivo ou negativo).
 */
export function calculateMonthlyForecast(params: {
  initialBalanceCents: Cents;
  initialBalanceDate: string;
  startMonth: string; // YYYY-MM
  endMonth: string; // YYYY-MM
  schedules: readonly ResolvedPayScheduleInput[];
  manualEvents: readonly PayEventItem[];
  transactions: readonly (CycleTransactionItem & {
    installmentTotal?: number | null;
  })[];
  customHolidays?: readonly HolidayEntry[];
  scenario?: ScenarioAdjustments;
}): ForecastResult {
  const {
    initialBalanceCents,
    initialBalanceDate,
    startMonth,
    endMonth,
    schedules,
    manualEvents,
    transactions,
    customHolidays = [],
    scenario,
  } = params;

  assertSafeCents(initialBalanceCents);
  const monthList = enumerateYearMonths(startMonth, endMonth);
  const lastInstallmentMonth = findLastInstallmentMonth(transactions);

  if (monthList.length === 0) {
    return {
      startMonth,
      endMonth,
      lastInstallmentMonth,
      months: [],
      negativeMonths: [],
      lowestBalanceMonth: null,
      finalBalanceCents: initialBalanceCents,
    };
  }

  // Saldo rolado até o início de startMonth (considerando movimentações entre initialBalanceDate e startMonth-01)
  const firstMonthStartIso = `${startMonth}-01`;
  let runningBalance = initialBalanceCents;

  if (initialBalanceDate < firstMonthStartIso) {
    // Eventos de pagamento ocorridos entre initialBalanceDate e primeiro dia de startMonth
    const preMonths = enumerateYearMonths(
      initialBalanceDate.slice(0, 7),
      addYearMonths(startMonth, -1),
    );
    const prePayEvents = buildEffectivePayEvents(
      schedules,
      manualEvents,
      preMonths,
      customHolidays,
    );
    for (const ev of prePayEvents) {
      if (
        ev.adjustedDate >= initialBalanceDate &&
        ev.adjustedDate < firstMonthStartIso
      ) {
        runningBalance = assertSafeCents(runningBalance + ev.amountCents);
      }
    }
    for (const tx of transactions) {
      if (tx.isCltPayrollLoan) continue;
      if (tx.date >= initialBalanceDate && tx.date < firstMonthStartIso) {
        if (tx.type === "income") {
          runningBalance = assertSafeCents(runningBalance + tx.amountCents);
        } else {
          runningBalance = assertSafeCents(runningBalance - tx.amountCents);
        }
      }
    }
  }

  const allPayEvents = buildEffectivePayEvents(
    schedules,
    manualEvents,
    monthList,
    customHolidays,
  );

  // Pré-indexação por mês
  const payByMonth = new Map<string, number>();
  for (const ev of allPayEvents) {
    const ym = ev.adjustedDate.slice(0, 7);
    if (ev.adjustedDate >= initialBalanceDate) {
      payByMonth.set(
        ym,
        assertSafeCents((payByMonth.get(ym) ?? 0) + ev.amountCents),
      );
    }
  }

  const txIncomeByMonth = new Map<string, number>();
  const txExpenseByMonth = new Map<string, number>();
  const txSavingsByMonth = new Map<string, number>();

  for (const tx of transactions) {
    if (tx.isCltPayrollLoan) continue;
    if (tx.date < initialBalanceDate) continue;
    const ym = tx.date.slice(0, 7);
    if (tx.type === "income") {
      txIncomeByMonth.set(
        ym,
        assertSafeCents((txIncomeByMonth.get(ym) ?? 0) + tx.amountCents),
      );
    } else if (tx.type === "savings") {
      txSavingsByMonth.set(
        ym,
        assertSafeCents((txSavingsByMonth.get(ym) ?? 0) + tx.amountCents),
      );
    } else {
      txExpenseByMonth.set(
        ym,
        assertSafeCents((txExpenseByMonth.get(ym) ?? 0) + tx.amountCents),
      );
    }
  }

  // Pré-calcula parcelas simuladas ("e se?")
  const simulatedInstallmentMonths = new Map<string, number>();
  if (
    scenario?.newInstallmentAmountCents &&
    scenario.newInstallmentAmountCents > 0 &&
    scenario.newInstallmentCount &&
    scenario.newInstallmentCount > 0 &&
    scenario.newInstallmentStartMonth
  ) {
    const count = Math.min(420, scenario.newInstallmentCount);
    for (let i = 0; i < count; i += 1) {
      const targetYm = addYearMonths(scenario.newInstallmentStartMonth, i);
      simulatedInstallmentMonths.set(
        targetYm,
        assertSafeCents(
          (simulatedInstallmentMonths.get(targetYm) ?? 0) +
            scenario.newInstallmentAmountCents,
        ),
      );
    }
  }

  const months: MonthlyForecastPoint[] = [];

  for (const { ym } of monthList) {
    const openingBalanceCents = runningBalance;
    const payInflowsCents = payByMonth.get(ym) ?? 0;
    const baseTxInflows = txIncomeByMonth.get(ym) ?? 0;
    const scenarioIncomeDelta = scenario?.monthlyIncomeDeltaCents ?? 0;
    const txInflowsCents = assertSafeCents(
      Math.max(0, baseTxInflows + scenarioIncomeDelta),
    );
    const totalInflowsCents = assertSafeCents(payInflowsCents + txInflowsCents);

    let totalExpensesCents = txExpenseByMonth.get(ym) ?? 0;
    if (scenario?.expenseReductionPct && scenario.expenseReductionPct > 0) {
      const clampedPct = Math.min(90, Math.max(0, scenario.expenseReductionPct));
      const reduction = Math.round((totalExpensesCents * clampedPct) / 100);
      totalExpensesCents = assertSafeCents(
        Math.max(0, totalExpensesCents - reduction),
      );
    }
    if (scenario?.monthlyExpenseDeltaCents) {
      totalExpensesCents = assertSafeCents(
        Math.max(0, totalExpensesCents + scenario.monthlyExpenseDeltaCents),
      );
    }
    if (
      scenario?.oneTimeExpenseCents &&
      scenario.oneTimeExpenseMonth === ym
    ) {
      totalExpensesCents = assertSafeCents(
        totalExpensesCents + scenario.oneTimeExpenseCents,
      );
    }
    if (simulatedInstallmentMonths.has(ym)) {
      totalExpensesCents = assertSafeCents(
        totalExpensesCents + simulatedInstallmentMonths.get(ym)!,
      );
    }

    const totalSavingsCents = txSavingsByMonth.get(ym) ?? 0;
    const netChangeCents = assertSafeCents(
      totalInflowsCents - totalExpensesCents - totalSavingsCents,
    );
    const closingBalanceCents = assertSafeCents(
      openingBalanceCents + netChangeCents,
    );

    months.push({
      month: ym,
      openingBalanceCents,
      payInflowsCents,
      txInflowsCents,
      totalInflowsCents,
      totalExpensesCents,
      totalSavingsCents,
      netChangeCents,
      closingBalanceCents,
      isNegative: closingBalanceCents < 0,
    });

    // Rolagem automática (positiva ou negativa) para o mês seguinte
    runningBalance = closingBalanceCents;
  }

  const negativeMonths = months.filter((m) => m.isNegative);
  let lowestBalanceMonth: MonthlyForecastPoint | null = null;
  for (const m of months) {
    if (
      !lowestBalanceMonth ||
      m.closingBalanceCents < lowestBalanceMonth.closingBalanceCents
    ) {
      lowestBalanceMonth = m;
    }
  }

  return {
    startMonth,
    endMonth,
    lastInstallmentMonth,
    months,
    negativeMonths,
    lowestBalanceMonth,
    finalBalanceCents: runningBalance,
  };
}

/**
 * Calcula o saldo acumulado de TODOS os meses anteriores ao mês selecionado (`targetMonth`),
 * garantindo que lançamentos e entradas (salário/13º) cadastrados no mês anterior sejam
 * considerados mesmo quando o plano foi criado no fim do mês.
 */
export function calculatePreviousMonthsCarryoverCents(params: {
  targetMonth: string; // YYYY-MM
  initialBalanceCents: Cents;
  initialBalanceDate: string; // YYYY-MM-DD
  schedules: readonly ResolvedPayScheduleInput[];
  manualEvents: readonly PayEventItem[];
  transactions: readonly (CycleTransactionItem & {
    installmentTotal?: number | null;
  })[];
  customHolidays?: readonly HolidayEntry[];
}): Cents {
  const {
    targetMonth,
    initialBalanceCents,
    initialBalanceDate,
    schedules,
    manualEvents,
    transactions,
    customHolidays = [],
  } = params;

  if (!/^\d{4}-\d{2}$/.test(targetMonth)) return 0;

  const prevMonth = addYearMonths(targetMonth, -1);

  // Descobre o mês mais antigo com movimentação real anterior ao targetMonth
  const candidateMonths: string[] = [];
  const considerYm = (ym: string) => {
    if (!/^\d{4}-\d{2}$/.test(ym) || ym >= targetMonth) return;
    candidateMonths.push(ym);
  };

  for (const tx of transactions) {
    if (tx.isCltPayrollLoan) continue;
    considerYm(tx.date.slice(0, 7));
  }
  for (const ev of manualEvents) {
    considerYm(ev.adjustedDate.slice(0, 7));
    considerYm(ev.referenceMonth);
  }
  if (initialBalanceCents !== 0) {
    considerYm(initialBalanceDate.slice(0, 7));
  }

  // Se houver regra de salário ativa válida antes de targetMonth
  for (const s of schedules) {
    if (!s.isActive) continue;
    if (s.effectiveFrom) {
      considerYm(s.effectiveFrom.slice(0, 7));
    }
  }

  let balance = 0;

  // Soma saldo inicial se a data do saldo inicial for de um mês anterior ao targetMonth
  if (initialBalanceDate.slice(0, 7) < targetMonth) {
    balance = assertSafeCents(balance + initialBalanceCents);
  }

  const earliestYm =
    candidateMonths.length > 0 ? candidateMonths.sort()[0]! : null;

  if (!earliestYm) {
    return balance;
  }

  // Limite de segurança de até 120 meses para trás
  const minAllowed = addYearMonths(targetMonth, -120);
  const startYm = earliestYm < minAllowed ? minAllowed : earliestYm;
  const prevMonths = enumerateYearMonths(startYm, prevMonth);

  const payEvents = buildEffectivePayEvents(
    schedules,
    manualEvents,
    prevMonths,
    customHolidays,
  );

  for (const ev of payEvents) {
    if (ev.amountCents <= 0) continue;
    const ym = ev.adjustedDate.slice(0, 7);
    if (ym >= startYm && ym < targetMonth) {
      balance = assertSafeCents(balance + ev.amountCents);
    }
  }

  for (const tx of transactions) {
    if (tx.isCltPayrollLoan) continue;
    const ym = tx.date.slice(0, 7);
    if (ym >= startYm && ym < targetMonth) {
      if (tx.type === "income") {
        balance = assertSafeCents(balance + tx.amountCents);
      } else {
        balance = assertSafeCents(balance - tx.amountCents);
      }
    }
  }

  return balance;
}

export interface GoalProgressResult {
  progressPct: number;
  remainingCents: Cents;
  monthsUntilTarget: number | null;
  requiredMonthlyCents: Cents | null;
  estimatedCompletionMonth: string | null;
}

export function calculateGoalProgress(params: {
  targetCents: Cents;
  currentCents: Cents;
  monthlyContributionCents: Cents;
  targetDate?: string | null;
  referenceMonth: string; // YYYY-MM
}): GoalProgressResult {
  const target = assertSafeCents(params.targetCents);
  const current = assertSafeCents(params.currentCents);
  const monthly = assertSafeCents(params.monthlyContributionCents);

  const remainingCents = assertSafeCents(Math.max(0, target - current));
  const progressPct =
    target > 0 ? Math.min(100, Math.round((current / target) * 100)) : 0;

  let monthsUntilTarget: number | null = null;
  let requiredMonthlyCents: Cents | null = null;

  if (params.targetDate) {
    const ref = parseYearMonth(params.referenceMonth);
    const tgt = parseYearMonth(params.targetDate.slice(0, 7));
    const diff = (tgt.year - ref.year) * 12 + (tgt.month - ref.month);
    monthsUntilTarget = Math.max(1, diff);
    requiredMonthlyCents =
      remainingCents === 0
        ? 0
        : assertSafeCents(Math.ceil(remainingCents / monthsUntilTarget));
  }

  let estimatedCompletionMonth: string | null = null;
  if (remainingCents === 0) {
    estimatedCompletionMonth = params.referenceMonth;
  } else if (monthly > 0) {
    const monthsNeeded = Math.ceil(remainingCents / monthly);
    estimatedCompletionMonth = addYearMonths(
      params.referenceMonth,
      Math.min(420, monthsNeeded),
    );
  }

  return {
    progressPct,
    remainingCents,
    monthsUntilTarget,
    requiredMonthlyCents,
    estimatedCompletionMonth,
  };
}

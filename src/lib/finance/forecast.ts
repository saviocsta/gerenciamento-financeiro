/**
 * Motor determinístico de rolagem de saldo mês a mês, previsão até qualquer data
 * ou última parcela, metas financeiras e simulador "e se?".
 * Todos os valores em centavos inteiros.
 */

import { type HolidayEntry } from "./business-days";
import { assertSafeCents, type Cents } from "./money";
import {
  buildEffectivePayEvents,
  isUnconfirmedPastExpectedEvent,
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
 * Resolve a data efetiva de corte (YYYY-MM-DD) para acumular saldo histórico:
 * - Quando o usuário informou um saldo inicial diferente de zero (`initialBalanceCents !== 0`),
 *   respeita estritamente `initialBalanceDate` para não somar movimentações anteriores duas vezes.
 * - Quando `initialBalanceCents === 0` (padrão de plano recém-criado sem saldo de corte),
 *   inclui automaticamente lançamentos e eventos anteriores cadastrados pelo usuário
 *   (ex.: 13º e contas de novembro cadastrados após criar o plano no fim do mês).
 */
export function resolveEffectiveBalanceStartDate(params: {
  initialBalanceCents: Cents;
  initialBalanceDate: string;
  anchorDate: string; // YYYY-MM-DD (ex.: primeiro dia de startMonth ou cycleStartDate)
  schedules: readonly ResolvedPayScheduleInput[];
  manualEvents: readonly PayEventItem[];
  transactions: readonly CycleTransactionItem[];
}): string {
  const {
    initialBalanceCents,
    initialBalanceDate,
    anchorDate,
    schedules,
    manualEvents,
    transactions,
  } = params;

  if (initialBalanceCents !== 0) {
    return initialBalanceDate;
  }

  let earliest = initialBalanceDate;
  const anchorYm = anchorDate.slice(0, 7);
  const minAllowedIso = /^\d{4}-\d{2}$/.test(anchorYm)
    ? `${addYearMonths(anchorYm, -120)}-01`
    : "2000-01-01";

  const consider = (iso: string | null | undefined) => {
    if (!iso || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return;
    const clamped = iso < minAllowedIso ? minAllowedIso : iso;
    if (clamped < earliest) {
      earliest = clamped;
    }
  };

  for (const tx of transactions) {
    if (tx.isCltPayrollLoan || tx.isNeutralTransferOrCardPayment) continue;
    consider(tx.date);
  }
  for (const ev of manualEvents) {
    if (isUnconfirmedPastExpectedEvent(ev, anchorDate)) continue;
    consider(ev.adjustedDate);
  }
  for (const s of schedules) {
    if (!s.isActive) continue;
    consider(s.effectiveFrom);
  }

  return earliest;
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
  /** Data de referência (YYYY-MM-DD) usada para filtrar eventos manuais "Previsto" já vencidos no passado */
  todayIso?: string;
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
    todayIso,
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

  // Saldo rolado até o início de startMonth (considerando movimentações entre effectiveStartDate e startMonth-01)
  const firstMonthStartIso = `${startMonth}-01`;
  const realizationCutoffIso =
    todayIso && todayIso > firstMonthStartIso ? todayIso : firstMonthStartIso;
  const effectiveStartDate = resolveEffectiveBalanceStartDate({
    initialBalanceCents,
    initialBalanceDate,
    anchorDate: realizationCutoffIso,
    schedules,
    manualEvents,
    transactions,
  });

  let runningBalance = initialBalanceCents;

  if (effectiveStartDate < firstMonthStartIso) {
    // Eventos de pagamento ocorridos entre effectiveStartDate e primeiro dia de startMonth
    const preMonths = enumerateYearMonths(
      effectiveStartDate.slice(0, 7),
      addYearMonths(startMonth, -1),
    );
    const prePayEvents = buildEffectivePayEvents(
      schedules,
      manualEvents,
      preMonths,
      customHolidays,
    );
    for (const ev of prePayEvents) {
      if (isUnconfirmedPastExpectedEvent(ev, realizationCutoffIso)) continue;
      if (
        ev.adjustedDate >= effectiveStartDate &&
        ev.adjustedDate < firstMonthStartIso
      ) {
        runningBalance = assertSafeCents(runningBalance + ev.amountCents);
      }
    }
    for (const tx of transactions) {
      if (tx.isCltPayrollLoan || tx.isNeutralTransferOrCardPayment) continue;
      if (tx.date >= effectiveStartDate && tx.date < firstMonthStartIso) {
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
    if (isUnconfirmedPastExpectedEvent(ev, todayIso)) continue;
    const ym = ev.adjustedDate.slice(0, 7);
    if (ev.adjustedDate >= effectiveStartDate) {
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
    if (tx.isCltPayrollLoan || tx.isNeutralTransferOrCardPayment) continue;
    if (tx.date < effectiveStartDate) continue;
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
  todayIso?: string;
}): Cents {
  const {
    targetMonth,
    initialBalanceCents,
    initialBalanceDate,
    schedules,
    manualEvents,
    transactions,
    customHolidays = [],
    todayIso,
  } = params;

  if (!/^\d{4}-\d{2}$/.test(targetMonth)) return 0;

  const targetMonthStartIso = `${targetMonth}-01`;
  const effectiveTodayIso = todayIso ?? targetMonthStartIso;
  const effectiveStartDate = resolveEffectiveBalanceStartDate({
    initialBalanceCents,
    initialBalanceDate,
    anchorDate: targetMonthStartIso,
    schedules,
    manualEvents,
    transactions,
  });

  if (effectiveStartDate >= targetMonthStartIso) {
    return 0;
  }

  let balance =
    initialBalanceDate < targetMonthStartIso ? assertSafeCents(initialBalanceCents) : 0;

  const prevMonth = addYearMonths(targetMonth, -1);
  const startYm = effectiveStartDate.slice(0, 7);
  const prevMonths = enumerateYearMonths(startYm, prevMonth);

  const payEvents = buildEffectivePayEvents(
    schedules,
    manualEvents,
    prevMonths,
    customHolidays,
  );

  for (const ev of payEvents) {
    if (ev.amountCents <= 0) continue;
    if (isUnconfirmedPastExpectedEvent(ev, effectiveTodayIso)) continue;
    if (
      ev.adjustedDate >= effectiveStartDate &&
      ev.adjustedDate < targetMonthStartIso
    ) {
      balance = assertSafeCents(balance + ev.amountCents);
    }
  }

  for (const tx of transactions) {
    if (tx.isCltPayrollLoan || tx.isNeutralTransferOrCardPayment) continue;
    if (tx.date >= effectiveStartDate && tx.date < targetMonthStartIso) {
      if (tx.type === "income") {
        balance = assertSafeCents(balance + tx.amountCents);
      } else {
        balance = assertSafeCents(balance - tx.amountCents);
      }
    }
  }

  return balance;
}

/**
 * Calcula o saldo de abertura de `targetMonth` para a tela de Gastos e o Calendário:
 * - Para meses posteriores a `initialBalanceDate`, retorna o carryover acumulado de todos os meses anteriores (já incluindo `initialBalanceCents`).
 * - Quando `initialBalanceDate` cai dentro do próprio `targetMonth` (ex.: conta criada em 01/12/2026 visualizando dez/26),
 *   retorna `initialBalanceCents` para que Gastos, Calendário, Início e Previsão partam exatamente do mesmo saldo em conta.
 */
export function calculateMonthOpeningBalanceCents(params: {
  targetMonth: string; // YYYY-MM
  initialBalanceCents: Cents;
  initialBalanceDate: string; // YYYY-MM-DD
  schedules: readonly ResolvedPayScheduleInput[];
  manualEvents: readonly PayEventItem[];
  transactions: readonly (CycleTransactionItem & {
    installmentTotal?: number | null;
  })[];
  customHolidays?: readonly HolidayEntry[];
  todayIso?: string;
}): Cents {
  if (!/^\d{4}-\d{2}$/.test(params.targetMonth)) return 0;

  const targetMonthStartIso = `${params.targetMonth}-01`;
  if (params.initialBalanceDate.slice(0, 7) === params.targetMonth) {
    return assertSafeCents(params.initialBalanceCents);
  }
  if (params.initialBalanceDate > targetMonthStartIso) {
    return 0;
  }

  return calculatePreviousMonthsCarryoverCents(params);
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

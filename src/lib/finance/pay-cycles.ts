/**
 * Cálculo determinístico da Visão Entre Pagamentos (ciclos salariais).
 * Todos os valores em centavos inteiros; datas civis YYYY-MM-DD (America/Sao_Paulo).
 */

import {
  addDaysIso,
  diffDaysIso,
  formatPartsToIso,
  generatePayDatesForMonth,
  parseIsoParts,
  type HolidayEntry,
  type PayScheduleRule,
} from "./business-days";
import { assertSafeCents, type Cents } from "./money";

export interface PayEventItem {
  id: string;
  payScheduleId?: string | null;
  referenceMonth: string; // YYYY-MM
  eventType: "salary" | "thirteenth" | "vacation" | "fgts_birthday" | "extra" | "no_salary";
  label: string;
  scheduledDate: string;
  adjustedDate: string;
  amountCents: Cents;
  status: "expected" | "received";
  notes?: string;
}

export interface CycleTransactionItem {
  id: string;
  type: "income" | "expense" | "savings";
  amountCents: Cents;
  date: string;
  status: "paid" | "pending";
  isCltPayrollLoan?: boolean;
}

export interface PayCycleSummary {
  cycleStartDate: string;
  cycleEndDate: string; // inclusivo (dia anterior ao próximo pagamento)
  nextPayDate: string;
  referenceDate: string;
  openingBalanceCents: Cents;
  payInflowsCents: Cents;
  otherInflowsCents: Cents;
  totalInflowsCents: Cents;
  totalOutflowsCents: Cents;
  remainingCents: Cents;
  totalDays: number;
  remainingDays: number;
  availablePerDayCents: Cents;
  eventsInCycle: PayEventItem[];
}

export interface ResolvedPayScheduleInput extends PayScheduleRule {
  id: string;
  name: string;
  defaultAmountCents: Cents;
  q1NetCents?: Cents | null;
  q2NetCents?: Cents | null;
  cltLoanEndMonth?: string | null;
  cltLoanTotalCents?: Cents;
  cltLoanQ1Cents?: Cents;
  cltLoanQ2Cents?: Cents;
  isActive: boolean;
}

function getAdjacentYearMonths(referenceIso: string): { year: number; month: number }[] {
  const { year, month } = parseIsoParts(referenceIso);
  const months: { year: number; month: number }[] = [];
  for (let offset = -1; offset <= 2; offset += 1) {
    const dt = new Date(Date.UTC(year, month - 1 + offset, 15));
    months.push({ year: dt.getUTCFullYear(), month: dt.getUTCMonth() + 1 });
  }
  return months;
}

/**
 * Combina regras de pagamento ativas + ajustes/eventos manuais (13º, férias,
 * saque-aniversário, renda extra, ajuste de valor ou mês sem salário).
 */
export function buildEffectivePayEvents(
  schedules: readonly ResolvedPayScheduleInput[],
  manualEvents: readonly PayEventItem[],
  months: readonly { year: number; month: number }[],
  customHolidays: readonly HolidayEntry[] = [],
): PayEventItem[] {
  const results: PayEventItem[] = [];

  for (const { year, month } of months) {
    const refMonth = `${year}-${String(month).padStart(2, "0")}`;
    const manualInMonth = manualEvents.filter((ev) => ev.referenceMonth === refMonth);

    const hasGlobalNoSalary = manualInMonth.some(
      (ev) => ev.eventType === "no_salary" && !ev.payScheduleId,
    );

    for (const schedule of schedules) {
      if (!schedule.isActive) continue;

      const scheduleNoSalary = manualInMonth.some(
        (ev) => ev.eventType === "no_salary" && ev.payScheduleId === schedule.id,
      );
      if (hasGlobalNoSalary || scheduleNoSalary) {
        continue;
      }

      const scheduleSalaryOverrides = manualInMonth.filter(
        (ev) => ev.payScheduleId === schedule.id && ev.eventType === "salary",
      );

      if (scheduleSalaryOverrides.length > 0) {
        // Override mensal substitui a geração automática deste schedule no mês
        continue;
      }

      const generated = generatePayDatesForMonth(schedule, year, month, customHolidays);
      const loanEnded = Boolean(
        schedule.cltLoanEndMonth && refMonth > schedule.cltLoanEndMonth,
      );

      generated.forEach((occurrence, idx) => {
        let occurrenceAmount = schedule.defaultAmountCents;
        let occurrenceLabel = schedule.name;

        if (
          schedule.frequency === "biweekly" &&
          generated.length === 2 &&
          schedule.q1NetCents != null &&
          schedule.q2NetCents != null
        ) {
          const basePart = idx === 0 ? schedule.q1NetCents : schedule.q2NetCents;
          const loanRefund = loanEnded
            ? idx === 0
              ? (schedule.cltLoanQ1Cents ?? 0)
              : (schedule.cltLoanQ2Cents ?? 0)
            : 0;
          occurrenceAmount = basePart + loanRefund;
          occurrenceLabel = `${schedule.name} (${idx === 0 ? "1ª quinzena" : "2ª quinzena"})`;
        } else if (loanEnded && (schedule.cltLoanTotalCents ?? 0) > 0) {
          occurrenceAmount = schedule.defaultAmountCents + (schedule.cltLoanTotalCents ?? 0);
        }

        results.push({
          id: `auto-${schedule.id}-${refMonth}-${idx}`,
          payScheduleId: schedule.id,
          referenceMonth: refMonth,
          eventType: "salary",
          label: occurrenceLabel,
          scheduledDate: occurrence.scheduledDate,
          adjustedDate: occurrence.adjustedDate,
          amountCents: assertSafeCents(occurrenceAmount),
          status: "expected",
        });
      });
    }

    for (const manual of manualInMonth) {
      results.push({
        ...manual,
        amountCents:
          manual.eventType === "no_salary"
            ? 0
            : assertSafeCents(manual.amountCents),
      });
    }
  }

  return results.sort((a, b) => a.adjustedDate.localeCompare(b.adjustedDate));
}

/**
 * Calcula a Visão Entre Pagamentos para a data de referência (hoje em America/Sao_Paulo).
 */
export function calculatePayCycleSummary(params: {
  initialBalanceCents: Cents;
  initialBalanceDate: string;
  referenceDate: string;
  schedules: readonly ResolvedPayScheduleInput[];
  manualEvents: readonly PayEventItem[];
  transactions: readonly CycleTransactionItem[];
  customHolidays?: readonly HolidayEntry[];
}): PayCycleSummary {
  const {
    initialBalanceCents,
    initialBalanceDate,
    referenceDate,
    schedules,
    manualEvents,
    transactions,
    customHolidays = [],
  } = params;

  assertSafeCents(initialBalanceCents);

  const months = getAdjacentYearMonths(referenceDate);
  const allEvents = buildEffectivePayEvents(
    schedules,
    manualEvents,
    months,
    customHolidays,
  );

  // Datas de pagamento que delimitam ciclos (salários ou marcação de mês sem salário)
  const salaryDates = Array.from(
    new Set(
      allEvents
        .filter(
          (ev) => ev.eventType === "salary" || ev.eventType === "no_salary",
        )
        .map((ev) => ev.adjustedDate),
    ),
  ).sort();

  const boundaryDates =
    salaryDates.length > 0
      ? salaryDates
      : Array.from(new Set(allEvents.map((ev) => ev.adjustedDate))).sort();

  let cycleStartDate: string;
  let nextPayDate: string;

  const pastOrToday = boundaryDates.filter((d) => d <= referenceDate);
  const future = boundaryDates.filter((d) => d > referenceDate);

  if (pastOrToday.length > 0 && future.length > 0) {
    cycleStartDate = pastOrToday[pastOrToday.length - 1]!;
    nextPayDate = future[0]!;
  } else {
    // Fallback limpo: mês calendário atual quando usuário ainda não configurou regra de pagamento
    const { year, month } = parseIsoParts(referenceDate);
    cycleStartDate = formatPartsToIso(year, month, 1);
    const nextMonthDt = new Date(Date.UTC(year, month, 1));
    nextPayDate = formatPartsToIso(
      nextMonthDt.getUTCFullYear(),
      nextMonthDt.getUTCMonth() + 1,
      1,
    );
  }

  const cycleEndDate = addDaysIso(nextPayDate, -1);

  // Saldo inicial do ciclo = saldo inicial do plano + movimentações entre initialBalanceDate e cycleStartDate (exclusivo)
  let openingBalanceCents = initialBalanceCents;
  for (const tx of transactions) {
    if (tx.isCltPayrollLoan) continue;
    if (tx.date >= initialBalanceDate && tx.date < cycleStartDate) {
      if (tx.type === "income") {
        openingBalanceCents = assertSafeCents(openingBalanceCents + tx.amountCents);
      } else {
        openingBalanceCents = assertSafeCents(openingBalanceCents - tx.amountCents);
      }
    }
  }

  const eventsInCycle = allEvents.filter(
    (ev) => ev.adjustedDate >= cycleStartDate && ev.adjustedDate <= cycleEndDate,
  );

  const payInflowsCents = eventsInCycle.reduce(
    (acc, ev) => assertSafeCents(acc + ev.amountCents),
    0,
  );

  let otherInflowsCents = 0;
  let totalOutflowsCents = 0;

  for (const tx of transactions) {
    if (tx.isCltPayrollLoan) continue;
    if (tx.date >= cycleStartDate && tx.date <= cycleEndDate) {
      if (tx.type === "income") {
        otherInflowsCents = assertSafeCents(otherInflowsCents + tx.amountCents);
      } else {
        totalOutflowsCents = assertSafeCents(totalOutflowsCents + tx.amountCents);
      }
    }
  }

  const totalInflowsCents = assertSafeCents(payInflowsCents + otherInflowsCents);
  const remainingCents = assertSafeCents(
    openingBalanceCents + totalInflowsCents - totalOutflowsCents,
  );

  const totalDays = Math.max(1, diffDaysIso(cycleStartDate, cycleEndDate) + 1);
  const remainingDays =
    referenceDate > cycleEndDate
      ? 1
      : Math.max(1, diffDaysIso(referenceDate, cycleEndDate) + 1);

  const availablePerDayCents = assertSafeCents(
    Math.trunc(remainingCents / remainingDays),
  );

  return {
    cycleStartDate,
    cycleEndDate,
    nextPayDate,
    referenceDate,
    openingBalanceCents,
    payInflowsCents,
    otherInflowsCents,
    totalInflowsCents,
    totalOutflowsCents,
    remainingCents,
    totalDays,
    remainingDays,
    availablePerDayCents,
    eventsInCycle,
  };
}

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
import {
  getEffectiveSalaryAdjustmentForMonth,
  sumActiveCltLoansForMonth,
  type CltLoanItem,
  type SalaryAdjustmentItem,
} from "./clt-salary";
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

/**
 * Eventos manuais com status "expected" (Previsto) cuja data já passou
 * (anteriores a `todayIso`) NÃO devem entrar no saldo realizado de meses/dias passados
 * até que o usuário confirme o recebimento.
 * Eventos automáticos gerados por regras de salário (`auto-...`) continuam sendo considerados.
 */
export function isUnconfirmedPastExpectedEvent(
  ev: Pick<PayEventItem, "id" | "status" | "adjustedDate" | "eventType">,
  todayIso?: string | null,
): boolean {
  if (!todayIso) return false;
  if (ev.id.startsWith("auto-")) return false;
  if (ev.eventType === "no_salary") return false;
  return ev.status === "expected" && ev.adjustedDate < todayIso;
}

export interface CycleTransactionItem {
  id: string;
  type: "income" | "expense" | "savings";
  amountCents: Cents;
  date: string;
  status: "paid" | "pending";
  isCltPayrollLoan?: boolean;
  /** Transferência entre contas ou pagamento de fatura de cartão (neutro nos totais globais) */
  isNeutralTransferOrCardPayment?: boolean;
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
  /** Líquido mensal exato antes de descontar empréstimos CLT (evita distorção se empréstimos zerarem o líquido) */
  netBeforeLoansCents?: Cents | null;
  q1NetCents?: Cents | null;
  q2NetCents?: Cents | null;
  cltLoanEndMonth?: string | null;
  cltLoanTotalCents?: Cents;
  cltLoanQ1Cents?: Cents;
  cltLoanQ2Cents?: Cents;
  cltLoans?: readonly CltLoanItem[];
  salaryAdjustments?: readonly SalaryAdjustmentItem[];
  isActive: boolean;
}

/**
 * Resolve os empréstimos CLT efetivos, eventuais aumentos salariais já em vigor
 * e o valor líquido mensal (e por quinzena) de uma regra de salário em um mês (AAAA-MM).
 */
export function resolveScheduleAmountsForMonth(
  schedule: Pick<
    ResolvedPayScheduleInput,
    | "id"
    | "frequency"
    | "defaultAmountCents"
    | "netBeforeLoansCents"
    | "q1NetCents"
    | "q2NetCents"
    | "cltLoanEndMonth"
    | "cltLoanTotalCents"
    | "cltLoanQ1Cents"
    | "cltLoanQ2Cents"
    | "cltLoans"
    | "salaryAdjustments"
  >,
  refMonth: string,
): {
  monthlyNetCents: Cents;
  q1NetCents: Cents | null;
  q2NetCents: Cents | null;
  activeLoanTotalCents: Cents;
  activeLoanQ1Cents: Cents;
  activeLoanQ2Cents: Cents;
  activeAdjustment: SalaryAdjustmentItem | null;
} {
  const savedLoanTotal = Math.max(0, schedule.cltLoanTotalCents ?? 0);
  const savedLoanQ1 = Math.max(0, schedule.cltLoanQ1Cents ?? 0);
  const savedLoanQ2 = Math.max(0, schedule.cltLoanQ2Cents ?? 0);

  const normalizedLoans: CltLoanItem[] =
    schedule.cltLoans && schedule.cltLoans.length > 0
      ? [...schedule.cltLoans]
      : savedLoanTotal > 0 || savedLoanQ1 + savedLoanQ2 > 0
        ? [
            {
              id: `legacy-${schedule.id}`,
              label: "Empréstimo CLT",
              totalCents: savedLoanTotal > 0 ? savedLoanTotal : savedLoanQ1 + savedLoanQ2,
              q1Cents: savedLoanQ1,
              q2Cents: savedLoanQ2,
              startMonth: null,
              endMonth: schedule.cltLoanEndMonth ?? null,
            },
          ]
        : [];

  const activeAdjustment = getEffectiveSalaryAdjustmentForMonth(
    schedule.salaryAdjustments ?? [],
    refMonth,
  );

  if (normalizedLoans.length === 0 && !activeAdjustment) {
    return {
      monthlyNetCents: assertSafeCents(schedule.defaultAmountCents),
      q1NetCents:
        schedule.q1NetCents != null ? assertSafeCents(schedule.q1NetCents) : null,
      q2NetCents:
        schedule.q2NetCents != null ? assertSafeCents(schedule.q2NetCents) : null,
      activeLoanTotalCents: 0,
      activeLoanQ1Cents: 0,
      activeLoanQ2Cents: 0,
      activeAdjustment: null,
    };
  }

  const baseMonthlyBeforeLoans = activeAdjustment
    ? assertSafeCents(activeAdjustment.netBeforeLoansCents)
    : schedule.netBeforeLoansCents != null
      ? assertSafeCents(Math.max(0, schedule.netBeforeLoansCents))
      : assertSafeCents(Math.max(0, schedule.defaultAmountCents + savedLoanTotal));

  const active =
    normalizedLoans.length > 0
      ? sumActiveCltLoansForMonth(normalizedLoans, refMonth, schedule.frequency)
      : { totalCents: 0, q1Cents: 0, q2Cents: 0, activeLoans: [] };

  const monthlyNetCents = assertSafeCents(
    Math.max(0, baseMonthlyBeforeLoans - active.totalCents),
  );

  let q1NetCents: Cents | null = null;
  let q2NetCents: Cents | null = null;

  if (schedule.frequency === "biweekly") {
    const baseQ1BeforeLoans =
      activeAdjustment && activeAdjustment.q1NetBeforeLoansCents != null
        ? assertSafeCents(activeAdjustment.q1NetBeforeLoansCents)
        : schedule.q1NetCents != null && schedule.q2NetCents != null
          ? assertSafeCents(Math.max(0, schedule.q1NetCents + savedLoanQ1))
          : null;

    if (baseQ1BeforeLoans != null) {
      q1NetCents = assertSafeCents(
        Math.max(0, Math.min(monthlyNetCents, baseQ1BeforeLoans - active.q1Cents)),
      );
      q2NetCents = assertSafeCents(Math.max(0, monthlyNetCents - q1NetCents));
    }
  }

  return {
    monthlyNetCents,
    q1NetCents,
    q2NetCents,
    activeLoanTotalCents: active.totalCents,
    activeLoanQ1Cents: active.q1Cents,
    activeLoanQ2Cents: active.q2Cents,
    activeAdjustment,
  };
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
      const resolvedForMonth = resolveScheduleAmountsForMonth(schedule, refMonth);

      generated.forEach((occurrence, idx) => {
        let occurrenceAmount = resolvedForMonth.monthlyNetCents;
        let occurrenceLabel = schedule.name;

        if (
          schedule.frequency === "biweekly" &&
          generated.length === 2 &&
          resolvedForMonth.q1NetCents != null &&
          resolvedForMonth.q2NetCents != null
        ) {
          occurrenceAmount =
            idx === 0 ? resolvedForMonth.q1NetCents : resolvedForMonth.q2NetCents;
          occurrenceLabel = `${schedule.name} (${idx === 0 ? "1ª quinzena" : "2ª quinzena"})`;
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

  // Considera TODAS as datas de renda (salários, quinzenas, 13º, férias, saque-aniversário e extras),
  // ignorando apenas eventos manuais passados com status "Previsto" ainda não confirmados.
  const validEvents = allEvents.filter(
    (ev) => !isUnconfirmedPastExpectedEvent(ev, referenceDate),
  );

  const boundaryDates = Array.from(
    new Set(
      validEvents
        .filter((ev) => ev.amountCents > 0 || ev.eventType === "no_salary")
        .map((ev) => ev.adjustedDate),
    ),
  ).sort();

  let cycleStartDate: string;
  let nextPayDate: string;

  const pastOrToday = boundaryDates.filter((d) => d <= referenceDate);
  const future = boundaryDates.filter((d) => d > referenceDate);

  if (pastOrToday.length > 0 && future.length > 0) {
    cycleStartDate = pastOrToday[pastOrToday.length - 1]!;
    nextPayDate = future[0]!;
  } else if (future.length > 0) {
    // Existe próximo pagamento futuro (ex.: 1ª quinzena no dia 05/12), mesmo sem pagamento anterior no histórico
    const { year, month } = parseIsoParts(referenceDate);
    cycleStartDate = formatPartsToIso(year, month, 1);
    nextPayDate = future[0]!;
  } else {
    // Fallback limpo: mês calendário atual quando não há nenhuma data futura cadastrada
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

  // Resolve data efetiva de corte:
  // - Se initialBalanceCents !== 0, respeita initialBalanceDate para não duplicar histórico anterior.
  // - Se initialBalanceCents === 0, considera também lançamentos e eventos anteriores cadastrados no plano
  //   (ex.: 13º e contas de novembro cadastrados após criar o plano no fim do mês).
  let effectiveStartDate = initialBalanceDate;
  if (initialBalanceCents === 0) {
    const { year: csY, month: csM } = parseIsoParts(cycleStartDate);
    const minTotalMonths = csY * 12 + (csM - 1) - 120;
    const minYear = Math.floor(minTotalMonths / 12);
    const minMonth = (minTotalMonths % 12) + 1;
    const minAllowedIso = formatPartsToIso(minYear, minMonth, 1);

    const considerDate = (iso: string | null | undefined) => {
      if (!iso || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return;
      const clamped = iso < minAllowedIso ? minAllowedIso : iso;
      if (clamped < effectiveStartDate) {
        effectiveStartDate = clamped;
      }
    };

    for (const tx of transactions) {
      if (tx.isCltPayrollLoan || tx.isNeutralTransferOrCardPayment) continue;
      considerDate(tx.date);
    }
    for (const ev of manualEvents) {
      if (isUnconfirmedPastExpectedEvent(ev, referenceDate)) continue;
      considerDate(ev.adjustedDate);
    }
    for (const s of schedules) {
      if (!s.isActive) continue;
      considerDate(s.effectiveFrom);
    }
  }

  // Saldo inicial do ciclo = saldo inicial do plano + eventos de pagamento + movimentações
  // entre effectiveStartDate (inclusivo) e cycleStartDate (exclusivo)
  let openingBalanceCents =
    initialBalanceDate <= cycleEndDate ? initialBalanceCents : 0;

  if (effectiveStartDate < cycleStartDate) {
    const startParts = parseIsoParts(effectiveStartDate);
    const endParts = parseIsoParts(cycleStartDate);
    const preMonths: { year: number; month: number }[] = [];
    const startIdx = startParts.year * 12 + (startParts.month - 1);
    const endIdx = endParts.year * 12 + (endParts.month - 1);
    const cappedStartIdx = Math.max(startIdx, endIdx - 120);
    for (let idx = cappedStartIdx; idx <= endIdx; idx += 1) {
      preMonths.push({
        year: Math.floor(idx / 12),
        month: (idx % 12) + 1,
      });
    }

    const prePayEvents = buildEffectivePayEvents(
      schedules,
      manualEvents,
      preMonths,
      customHolidays,
    );

    for (const ev of prePayEvents) {
      if (isUnconfirmedPastExpectedEvent(ev, referenceDate)) continue;
      if (
        ev.adjustedDate >= effectiveStartDate &&
        ev.adjustedDate < cycleStartDate
      ) {
        openingBalanceCents = assertSafeCents(
          openingBalanceCents + ev.amountCents,
        );
      }
    }

    for (const tx of transactions) {
      if (tx.isCltPayrollLoan || tx.isNeutralTransferOrCardPayment) continue;
      if (tx.date >= effectiveStartDate && tx.date < cycleStartDate) {
        if (tx.type === "income") {
          openingBalanceCents = assertSafeCents(
            openingBalanceCents + tx.amountCents,
          );
        } else {
          openingBalanceCents = assertSafeCents(
            openingBalanceCents - tx.amountCents,
          );
        }
      }
    }
  }

  const eventsInCycle = validEvents.filter(
    (ev) =>
      ev.adjustedDate >= cycleStartDate &&
      ev.adjustedDate <= cycleEndDate &&
      ev.adjustedDate >= effectiveStartDate,
  );

  const payInflowsCents = eventsInCycle.reduce(
    (acc, ev) => assertSafeCents(acc + ev.amountCents),
    0,
  );

  let otherInflowsCents = 0;
  let totalOutflowsCents = 0;

  for (const tx of transactions) {
    if (tx.isCltPayrollLoan || tx.isNeutralTransferOrCardPayment) continue;
    if (
      tx.date >= cycleStartDate &&
      tx.date <= cycleEndDate &&
      tx.date >= effectiveStartDate
    ) {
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

import { describe, expect, it } from "vitest";
import {
  buildPlanFinancialDigest,
  isFixedInstallmentExpense,
} from "@/lib/ai/analyzer";
import { generateAiAssistantReply } from "@/lib/ai/provider";
import {
  calculateCltNetSalary,
  computeSalaryAdjustmentItem,
} from "@/lib/finance/clt-salary";
import {
  calculateMonthlyForecast,
  calculatePreviousMonthsCarryoverCents,
} from "@/lib/finance/forecast";
import { buildInstallmentSchedule } from "@/lib/finance/installments";
import { sumCents } from "@/lib/finance/money";
import {
  calculatePayCycleSummary,
  resolveScheduleAmountsForMonth,
  type PayEventItem,
  type ResolvedPayScheduleInput,
} from "@/lib/finance/pay-cycles";
import { mapPayScheduleRowToResolved } from "@/lib/supabase/pay-schedule-mapper";
import type {
  CategoryRow,
  PayEventRow,
  PayScheduleRow,
  PlanRow,
  TransactionRow,
} from "@/lib/supabase/types";

const basePlanRow: PlanRow = {
  id: "plan-nov-dez",
  user_id: "user-1",
  name: "Minhas Finanças",
  description: "",
  color: "#0F766E",
  icon: "wallet",
  initial_balance_cents: 0,
  initial_balance_date: "2026-11-28", // Plano criado no fim de novembro
  is_archived: false,
  archived_at: null,
  sort_order: 0,
  created_at: "2026-11-28T22:57:00Z",
  updated_at: "2026-11-28T22:57:00Z",
};

const baseScheduleRow: PayScheduleRow = {
  id: "sched-clt-1",
  user_id: "user-1",
  plan_id: "plan-nov-dez",
  name: "Salário CLT",
  frequency: "biweekly",
  rule_type: "nth_business_day",
  day_value: 5,
  second_day_value: 15,
  custom_days: [],
  count_saturday: false,
  anticipate_non_business_day: true,
  postpone_if_saturday: false,
  default_amount_cents: 124241,
  gross_amount_cents: 170400,
  is_clt: true,
  dependents_count: 0,
  inss_cents: 13059,
  irrf_cents: 0,
  company_discounts: [{ label: "ARJOB", amountCents: 1000 }],
  has_clt_loan: true,
  clt_loan_total_cents: 32100,
  clt_loan_q1_cents: 19300,
  clt_loan_q2_cents: 12800,
  clt_loan_end_month: "2027-08",
  clt_loans: [
    {
      id: "loan-1",
      label: "Empréstimo CLT",
      totalCents: 32100,
      q1Cents: 19300,
      q2Cents: 12800,
      startMonth: null,
      endMonth: "2027-08",
    },
    {
      id: "loan-2",
      label: "Empréstimo CLT 2",
      totalCents: 11800,
      q1Cents: 5900,
      q2Cents: 5900,
      startMonth: "2027-01",
      endMonth: "2027-12",
    },
  ],
  salary_adjustments: [
    {
      id: "adj-1",
      label: "Aumento salarial",
      effectiveMonth: "2027-01",
      grossSalaryCents: 180400,
      netBeforeLoansCents: 165441,
      q1NetBeforeLoansCents: 90200,
      q2NetBeforeLoansCents: 75241,
    },
  ],
  q1_net_cents: 65900,
  q2_net_cents: 58341,
  is_active: true,
  effective_from: "2026-11-28",
  effective_to: null,
  created_at: "2026-11-28T23:00:00Z",
  updated_at: "2026-11-28T23:00:00Z",
};

const basePayEventRows: PayEventRow[] = [
  {
    id: "ev-13-1",
    user_id: "user-1",
    plan_id: "plan-nov-dez",
    pay_schedule_id: null,
    reference_month: "2026-11",
    event_type: "thirteenth",
    label: "1ª Parcela 13º",
    scheduled_date: "2026-11-24",
    adjusted_date: "2026-11-24",
    amount_cents: 71000, // +R$ 710,00
    status: "received",
    notes: "",
    created_at: "2026-11-28T23:00:00Z",
    updated_at: "2026-11-28T23:00:00Z",
  },
  {
    id: "ev-13-2",
    user_id: "user-1",
    plan_id: "plan-nov-dez",
    pay_schedule_id: null,
    reference_month: "2026-12",
    event_type: "thirteenth",
    label: "2ª Parcela 13º",
    scheduled_date: "2026-12-15",
    adjusted_date: "2026-12-15",
    amount_cents: 60000, // +R$ 600,00
    status: "expected",
    notes: "",
    created_at: "2026-11-28T23:00:00Z",
    updated_at: "2026-11-28T23:00:00Z",
  },
  {
    id: "ev-fgts",
    user_id: "user-1",
    plan_id: "plan-nov-dez",
    pay_schedule_id: null,
    reference_month: "2027-01",
    event_type: "fgts_birthday",
    label: "FGTS Aniversário",
    scheduled_date: "2027-01-14",
    adjusted_date: "2027-01-14",
    amount_cents: 63051, // +R$ 630,51
    status: "expected",
    notes: "",
    created_at: "2026-11-28T23:00:00Z",
    updated_at: "2026-11-28T23:00:00Z",
  },
];

function makeTx(partial: Partial<TransactionRow> & Pick<TransactionRow, "id" | "description" | "amount_cents" | "date">): TransactionRow {
  return {
    user_id: "user-1",
    plan_id: "plan-nov-dez",
    category_id: "cat-outros",
    credit_card_id: null,
    recurrence_id: null,
    installment_number: null,
    installment_total: null,
    statement_month: null,
    type: "expense",
    status: "pending",
    is_mandatory: false,
    is_clt_payroll_loan: false,
    payroll_loan_q1_cents: 0,
    payroll_loan_q2_cents: 0,
    notes: "",
    import_batch_id: null,
    dedup_hash: null,
    deleted_at: null,
    created_at: "2026-11-28T23:00:00Z",
    updated_at: "2026-11-28T23:00:00Z",
    ...partial,
  };
}

const baseCategories: CategoryRow[] = [
  {
    id: "cat-outros",
    user_id: "user-1",
    plan_id: "plan-nov-dez",
    name: "Outros",
    kind: "expense",
    color: "#64748B",
    icon: "tag",
    monthly_limit_cents: null,
    alert_threshold_pct: 80,
    sort_order: 1,
    is_default: true,
    created_at: "2026-11-28T23:00:00Z",
    updated_at: "2026-11-28T23:00:00Z",
  },
  {
    id: "cat-saude",
    user_id: "user-1",
    plan_id: "plan-nov-dez",
    name: "Saúde",
    kind: "expense",
    color: "#10B981",
    icon: "heart",
    monthly_limit_cents: null,
    alert_threshold_pct: 80,
    sort_order: 2,
    is_default: true,
    created_at: "2026-11-28T23:00:00Z",
    updated_at: "2026-11-28T23:00:00Z",
  },
  {
    id: "cat-transporte",
    user_id: "user-1",
    plan_id: "plan-nov-dez",
    name: "Transporte",
    kind: "expense",
    color: "#F59E0B",
    icon: "car",
    monthly_limit_cents: null,
    alert_threshold_pct: 80,
    sort_order: 3,
    is_default: true,
    created_at: "2026-11-28T23:00:00Z",
    updated_at: "2026-11-28T23:00:00Z",
  },
  {
    id: "cat-cartao",
    user_id: "user-1",
    plan_id: "plan-nov-dez",
    name: "Cartão de crédito",
    kind: "expense",
    color: "#8B5CF6",
    icon: "credit-card",
    monthly_limit_cents: null,
    alert_threshold_pct: 80,
    sort_order: 4,
    is_default: true,
    created_at: "2026-11-28T23:00:00Z",
    updated_at: "2026-11-28T23:00:00Z",
  },
];

// Novembro: +R$ 710,00 (13º) - R$ 182,65 (4 despesas pagas) = +R$ 527,35
// Dezembro: +R$ 1.242,41 (salário) + R$ 600,00 (2ª parc. 13º) = +R$ 1.842,41; saídas = R$ 1.890,08
const novDecTransactions: TransactionRow[] = [
  makeTx({ id: "nov-1", description: "Internet", amount_cents: 10000, date: "2026-11-05", status: "paid", is_mandatory: true }),
  makeTx({ id: "nov-2", description: "Pizza lui", amount_cents: 1400, date: "2026-11-20", status: "paid", is_mandatory: false }),
  makeTx({ id: "nov-3", description: "Cartão de credito Mãe", amount_cents: 1500, date: "2026-11-20", status: "paid", installment_number: 1, installment_total: 4, category_id: "cat-cartao" }),
  makeTx({ id: "nov-4", description: "mercado pago", amount_cents: 5365, date: "2026-11-27", status: "paid", installment_number: 1, installment_total: 3, category_id: "cat-cartao" }),

  makeTx({ id: "dec-1", description: "Internet", amount_cents: 10000, date: "2026-12-05", status: "pending", is_mandatory: true }),
  makeTx({ id: "dec-2", description: "Academia", amount_cents: 8990, date: "2026-12-05", status: "paid", is_mandatory: false, installment_number: 1, installment_total: 12, category_id: "cat-saude" }),
  makeTx({ id: "dec-3", description: "nubank", amount_cents: 42056, date: "2026-12-05", status: "paid", is_mandatory: true, category_id: "cat-cartao" }),
  makeTx({ id: "dec-4", description: "Gasolina", amount_cents: 4000, date: "2026-12-07", status: "pending", is_mandatory: false, category_id: "cat-transporte" }),
  makeTx({ id: "dec-5", description: "Parcela da moto", amount_cents: 78000, date: "2026-12-11", status: "pending", is_mandatory: true }),
  makeTx({ id: "dec-6", description: "pic pay", amount_cents: 30347, date: "2026-12-15", status: "pending", is_mandatory: true, category_id: "cat-cartao" }),
  makeTx({ id: "dec-7", description: "Cartão de credito Mãe", amount_cents: 1500, date: "2026-12-20", status: "pending", installment_number: 2, installment_total: 4, category_id: "cat-cartao" }),
  makeTx({ id: "dec-8", description: "mercado pago", amount_cents: 5365, date: "2026-12-27", status: "pending", installment_number: 2, installment_total: 3, category_id: "cat-cartao" }),
  makeTx({ id: "dec-9", description: "Oculos", amount_cents: 8750, date: "2026-12-27", status: "pending", installment_number: 1, installment_total: 8 }),

  // Janeiro de 2027 (inclui Academia 2/12 pendente e Parcela da moto)
  makeTx({ id: "jan-1", description: "Academia", amount_cents: 8990, date: "2027-01-05", status: "pending", is_mandatory: false, installment_number: 2, installment_total: 12, category_id: "cat-saude" }),
  makeTx({ id: "jan-2", description: "Parcela da moto", amount_cents: 78000, date: "2027-01-11", status: "pending", is_mandatory: true }),
  makeTx({ id: "jan-3", description: "Internet", amount_cents: 10000, date: "2027-01-05", status: "pending", is_mandatory: true }),
  makeTx({ id: "jan-4", description: "pic pay", amount_cents: 110758, date: "2027-01-15", status: "pending", is_mandatory: true, category_id: "cat-cartao" }),
];

describe("Fase 0 — Integridade de Saldo, Virada de Mês, Salário, Parcelas, 13º e IA", () => {
  const resolvedSchedules: ResolvedPayScheduleInput[] = [
    mapPayScheduleRowToResolved(baseScheduleRow),
  ];
  const eventItems: PayEventItem[] = basePayEventRows.map((e) => ({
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
  const txCycleItems = novDecTransactions.map((t) => ({
    id: t.id,
    type: t.type,
    amountCents: t.amount_cents,
    date: t.date,
    status: t.status,
    isCltPayrollLoan: t.is_clt_payroll_loan,
    installmentTotal: t.installment_total,
  }));

  it("transporta a sobra exata de novembro (R$ 527,35) para dezembro na Previsão e na virada de mês", () => {
    // 1) Previsão iniciando em novembro
    const forecastFromNov = calculateMonthlyForecast({
      initialBalanceCents: 0,
      initialBalanceDate: "2026-11-28",
      startMonth: "2026-11",
      endMonth: "2027-01",
      schedules: resolvedSchedules,
      manualEvents: eventItems,
      transactions: txCycleItems,
    });

    const nov = forecastFromNov.months[0]!;
    const dez = forecastFromNov.months[1]!;
    const jan = forecastFromNov.months[2]!;

    // Novembro: +710,00 (13º) - 182,65 (saídas) = +527,35
    expect(nov.payInflowsCents).toBe(71000);
    expect(nov.totalExpensesCents).toBe(18265);
    expect(nov.closingBalanceCents).toBe(52735);

    // Dezembro recebe +527,35 de abertura -> +527,35 + 1.842,41 - 1.890,08 = +479,68
    expect(dez.openingBalanceCents).toBe(52735);
    expect(dez.payInflowsCents).toBe(184241); // 1.242,41 salário + 600,00 2ª parcela 13º
    expect(dez.totalExpensesCents).toBe(189008);
    expect(dez.closingBalanceCents).toBe(47968);

    // Janeiro de 2027 (virada de ano): recebe +479,68 de dezembro + aumento salarial + 2º empréstimo + FGTS
    expect(jan.openingBalanceCents).toBe(47968);
    expect(jan.payInflowsCents).toBe(121541 + 63051); // 1.845,92

    // 2) Previsão iniciando já em dezembro (quando virar o mês!) deve produzir saldo IDÊNTICO para dezembro
    const forecastFromDec = calculateMonthlyForecast({
      initialBalanceCents: 0,
      initialBalanceDate: "2026-11-28",
      startMonth: "2026-12",
      endMonth: "2027-01",
      schedules: resolvedSchedules,
      manualEvents: eventItems,
      transactions: txCycleItems,
    });

    expect(forecastFromDec.months[0]?.openingBalanceCents).toBe(52735);
    expect(forecastFromDec.months[0]?.closingBalanceCents).toBe(47968);
    expect(forecastFromDec.months[1]?.closingBalanceCents).toBe(
      jan.closingBalanceCents,
    );

    // 3) Carryover em Gastos (+ Somar mês anterior) também retorna exatamente R$ 527,35
    const carryover = calculatePreviousMonthsCarryoverCents({
      targetMonth: "2026-12",
      initialBalanceCents: 0,
      initialBalanceDate: "2026-11-28",
      schedules: resolvedSchedules,
      manualEvents: eventItems,
      transactions: txCycleItems,
    });
    expect(carryover).toBe(52735);
  });

  it("transporta a sobra de novembro (R$ 527,35) no ciclo entre pagamentos (Início) ao virar para dezembro", () => {
    // Em 30/11/2026, o ciclo considera TODAS as datas de renda: 24/11 (13º recebido) -> 07/12 (1ª quinzena).
    // Logo inclui o 13º (710,00), gastos anteriores na abertura (-129,00) e os gastos até 06/12 (53,65 + 610,46).
    const novCycle = calculatePayCycleSummary({
      initialBalanceCents: 0,
      initialBalanceDate: "2026-11-28",
      referenceDate: "2026-11-30",
      schedules: resolvedSchedules,
      manualEvents: eventItems,
      transactions: txCycleItems,
    });
    expect(novCycle.cycleStartDate).toBe("2026-11-24");
    expect(novCycle.nextPayDate).toBe("2026-12-07");
    expect(novCycle.openingBalanceCents).toBe(-12900);
    expect(novCycle.payInflowsCents).toBe(71000);
    expect(novCycle.totalOutflowsCents).toBe(5365 + 10000 + 8990 + 42056);
    expect(novCycle.remainingCents).toBe(52735 - 10000 - 8990 - 42056);

    // Em 07/12/2026 (5º dia útil de dezembro = 1ª quinzena), a sobra de novembro + gastos de 05/12 entram na abertura
    // e o próximo pagamento já aponta para a 2ª parcela do 13º (15/12/2026).
    const decCycle = calculatePayCycleSummary({
      initialBalanceCents: 0,
      initialBalanceDate: "2026-11-28",
      referenceDate: "2026-12-07",
      schedules: resolvedSchedules,
      manualEvents: eventItems,
      transactions: txCycleItems,
    });

    // Antes de 07/12: +710,00 (13º nov) - 182,65 (nov) - 610,46 (Internet + Academia + Nubank em 05/12) = -83,11
    expect(decCycle.cycleStartDate).toBe("2026-12-07");
    expect(decCycle.nextPayDate).toBe("2026-12-15");
    expect(decCycle.openingBalanceCents).toBe(52735 - 10000 - 8990 - 42056);
    expect(decCycle.payInflowsCents).toBe(65900); // Q1 (659,00); 2ª parcela do 13º (15/12) abre o ciclo seguinte
  });

  it("respeita estritamente initialBalanceDate quando o usuário definiu saldo inicial diferente de zero (não duplica passado)", () => {
    const forecast = calculateMonthlyForecast({
      initialBalanceCents: 100000, // R$ 1.000,00 informados em 28/11
      initialBalanceDate: "2026-11-28",
      startMonth: "2026-11",
      endMonth: "2026-12",
      schedules: [],
      manualEvents: [
        {
          id: "ev-past",
          referenceMonth: "2026-11",
          eventType: "thirteenth",
          label: "13º antes do saldo inicial",
          scheduledDate: "2026-11-24",
          adjustedDate: "2026-11-24",
          amountCents: 71000,
          status: "received",
        },
      ],
      transactions: [
        {
          id: "tx-past",
          type: "expense",
          amountCents: 18265,
          date: "2026-11-20",
          status: "paid",
        },
        {
          id: "tx-after",
          type: "expense",
          amountCents: 20000,
          date: "2026-11-29",
          status: "paid",
        },
      ],
    });

    // Como initialBalanceCents != 0 em 28/11, ignora 20/11 e 24/11 e abate só 29/11: 1.000 - 200 = 800
    expect(forecast.months[0]?.closingBalanceCents).toBe(80000);
    expect(forecast.months[1]?.openingBalanceCents).toBe(80000);
  });

  it("comprova o cálculo exato do salário CLT, o desconto ARJOB de R$ 10,00, empréstimos e aumento salarial", () => {
    const withArjob = calculateCltNetSalary({
      grossSalaryCents: 170400,
      isClt: true,
      dependentsCount: 0,
      companyDiscounts: [{ label: "ARJOB", amountCents: 1000 }],
      hasCltLoan: true,
      cltLoans: [
        {
          id: "loan-1",
          label: "Empréstimo CLT",
          totalCents: 32100,
          q1Cents: 19300,
          q2Cents: 12800,
          startMonth: null,
          endMonth: "2027-08",
        },
      ],
      referenceMonth: "2026-12",
      frequency: "biweekly",
      q1AdvancePct: 50,
    });

    const withoutArjob = calculateCltNetSalary({
      grossSalaryCents: 170400,
      isClt: true,
      dependentsCount: 0,
      companyDiscounts: [],
      hasCltLoan: true,
      cltLoans: [
        {
          id: "loan-1",
          label: "Empréstimo CLT",
          totalCents: 32100,
          q1Cents: 19300,
          q2Cents: 12800,
          startMonth: null,
          endMonth: "2027-08",
        },
      ],
      referenceMonth: "2026-12",
      frequency: "biweekly",
      q1AdvancePct: 50,
    });

    // 1.704,00 - 130,59 (INSS) - 10,00 (ARJOB) - 321,00 (empréstimo) = 1.242,41
    expect(withArjob.inssCents).toBe(13059);
    expect(withArjob.irrfCents).toBe(0);
    expect(withArjob.companyDiscountsTotalCents).toBe(1000);
    expect(withArjob.netMonthlyCents).toBe(124241);
    expect(withArjob.q1NetCents).toBe(65900);
    expect(withArjob.q2NetCents).toBe(58341);
    expect((withArjob.q1NetCents ?? 0) + (withArjob.q2NetCents ?? 0)).toBe(
      withArjob.netMonthlyCents,
    );

    // Sem ARJOB daria 1.252,41 -> diferença exata de R$ 10,00 (1000 centavos)
    expect(withoutArjob.netMonthlyCents - withArjob.netMonthlyCents).toBe(1000);

    // Aumento salarial em 2027-01 (bruto 1.804,00) preserva ARJOB de R$ 10,00 e entra 2º empréstimo
    const adj = computeSalaryAdjustmentItem({
      id: "adj-1",
      label: "Aumento",
      effectiveMonth: "2027-01",
      grossSalaryCents: 180400,
      isClt: true,
      companyDiscounts: [{ label: "ARJOB", amountCents: 1000 }],
      frequency: "biweekly",
      q1AdvancePct: 50,
    });
    expect(adj.netBeforeLoansCents).toBe(165441);

    const janResolved = resolveScheduleAmountsForMonth(
      resolvedSchedules[0]!,
      "2027-01",
    );
    expect(janResolved.monthlyNetCents).toBe(165441 - 32100 - 11800); // 1.215,41

    // Após 2027-08 o Empréstimo 1 termina; em 2027-09 só cobra o Empréstimo 2
    const sepResolved = resolveScheduleAmountsForMonth(
      resolvedSchedules[0]!,
      "2027-09",
    );
    expect(sepResolved.monthlyNetCents).toBe(165441 - 11800); // 1.536,41
  });

  it("gera parcelas exatas e não duplica empréstimo CLT marcado como isCltPayrollLoan", () => {
    const schedule = buildInstallmentSchedule({
      amountCents: 107880, // 12x de R$ 89,90
      installmentsCount: 12,
      startDateIso: "2026-12-05",
      amountMode: "total",
    });

    expect(schedule).toHaveLength(12);
    expect(sumCents(schedule.map((s) => s.amountCents))).toBe(107880);
    expect(schedule[0]?.amountCents).toBe(8990);
    expect(schedule[11]?.date).toBe("2027-11-05");

    const withPayrollLoanTx = calculateMonthlyForecast({
      initialBalanceCents: 0,
      initialBalanceDate: "2026-11-28",
      startMonth: "2026-12",
      endMonth: "2026-12",
      schedules: resolvedSchedules,
      manualEvents: eventItems,
      transactions: [
        ...txCycleItems,
        {
          id: "loan-tx-dup",
          type: "expense",
          amountCents: 32100,
          date: "2026-12-15",
          status: "pending",
          isCltPayrollLoan: true, // já descontado na folha -> deve ser ignorado!
        },
      ],
    });

    expect(withPayrollLoanTx.months[0]?.totalExpensesCents).toBe(189008);
    expect(withPayrollLoanTx.months[0]?.closingBalanceCents).toBe(47968);
  });

  it("mantém paridade total entre IA e Previsão e nunca sugere cortar gastos pagos ou parcelas assumidas", async () => {
    const forecast = calculateMonthlyForecast({
      initialBalanceCents: basePlanRow.initial_balance_cents,
      initialBalanceDate: basePlanRow.initial_balance_date,
      startMonth: "2026-11",
      endMonth: "2027-10",
      schedules: resolvedSchedules,
      manualEvents: eventItems,
      transactions: txCycleItems,
    });

    const digest = buildPlanFinancialDigest({
      plan: basePlanRow,
      todayIso: "2026-11-30",
      schedules: [baseScheduleRow],
      payEvents: basePayEventRows,
      holidays: [],
      categories: baseCategories,
      transactions: novDecTransactions,
      goals: [],
    });

    // Paridade centavo a centavo nos 12 meses entre IA e Previsão
    expect(digest.monthlyBreakdown).toHaveLength(forecast.months.length);
    for (let i = 0; i < forecast.months.length; i += 1) {
      expect(digest.monthlyBreakdown[i]?.month).toBe(forecast.months[i]?.month);
      expect(digest.monthlyBreakdown[i]?.openingBalanceCents).toBe(
        forecast.months[i]?.openingBalanceCents,
      );
      expect(digest.monthlyBreakdown[i]?.closingBalanceCents).toBe(
        forecast.months[i]?.closingBalanceCents,
      );
    }

    // Parcelas fixas detectadas corretamente
    expect(
      isFixedInstallmentExpense({
        description: "Academia",
        installment_number: 1,
        installment_total: 12,
      }),
    ).toBe(true);
    expect(
      isFixedInstallmentExpense({
        description: "Parcela da moto",
        installment_number: null,
        installment_total: null,
      }),
    ).toBe(true);

    // Sugestões de economia em novembro NÃO podem incluir Pizza lui (já paga em nov)
    const sugText = digest.savingsSuggestions
      .map((s) => `${s.title} ${s.rationale}`)
      .join(" ")
      .toLowerCase();
    expect(sugText).not.toContain("pizza");
    expect(sugText).not.toContain("moto");
    expect(sugText).not.toContain("academia");

    // Resposta da IA ao perguntar como economizar até jan/2027:
    // - NÃO deve sugerir cortar Pizza lui (paga), Academia (parcela fixa + paga), nem Parcela da moto (parcela fixa)
    // - PODE sugerir cortar Gasolina (R$ 40,00 pendente e opcional em dez/2026)
    const reply = await generateAiAssistantReply({
      userMessage: "Onde posso economizar até janeiro de 2027?",
      digest,
      proposedAction: null,
      history: [],
    });

    const cutsSectionMatch = reply.content.match(
      /\*\*Onde economizar na prática:\*\*[\s\S]*/,
    );
    const cutsOnly = (cutsSectionMatch?.[0] ?? reply.content).split(
      "---DETALHES---",
    )[0]!;
    const cutsSection = cutsOnly.toLowerCase();
    expect(cutsSection).toContain("gasolina");
    expect(cutsSection).not.toContain("pizza lui");
    expect(cutsSection).not.toContain("academia");
    expect(cutsSection).not.toContain("parcela da moto");
  });
});

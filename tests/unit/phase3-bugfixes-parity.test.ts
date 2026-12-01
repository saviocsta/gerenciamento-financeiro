import { describe, expect, it } from "vitest";
import { buildPlanFinancialDigest } from "@/lib/ai/analyzer";
import { getReadableCardColors } from "@/lib/finance/color-contrast";
import {
  calculateMonthlyForecast,
  calculatePreviousMonthsCarryoverCents,
} from "@/lib/finance/forecast";
import {
  buildEffectivePayEvents,
  calculatePayCycleSummary,
  type PayEventItem,
  type ResolvedPayScheduleInput,
} from "@/lib/finance/pay-cycles";
import { isAndroidApkRequest } from "@/lib/supabase/session";
import type {
  PayEventRow,
  PayScheduleRow,
  PlanRow,
  TransactionRow,
} from "@/lib/supabase/types";

describe("Paridade de saldo nov/26 -> dez/26 entre Início, Gastos, Previsão e IA", () => {
  const schedule: ResolvedPayScheduleInput = {
    id: "sch-1",
    name: "Salário CLT",
    frequency: "biweekly",
    ruleType: "nth_business_day",
    dayValue: 5,
    secondDayValue: 15,
    customDays: [],
    countSaturday: false,
    anticipateNonBusinessDay: true,
    postponeIfSaturday: false,
    effectiveFrom: "2026-11-28",
    effectiveTo: null,
    defaultAmountCents: 124241,
    q1NetCents: 65900,
    q2NetCents: 58341,
    isActive: true,
  };

  const manualEvents: PayEventItem[] = [
    {
      id: "ev-13-1",
      payScheduleId: null,
      referenceMonth: "2026-11",
      eventType: "thirteenth",
      label: "1 Parcela",
      scheduledDate: "2026-11-24",
      adjustedDate: "2026-11-24",
      amountCents: 71000,
      status: "received",
    },
    {
      id: "ev-13-2",
      payScheduleId: null,
      referenceMonth: "2026-12",
      eventType: "thirteenth",
      label: "2 parcela",
      scheduledDate: "2026-12-15",
      adjustedDate: "2026-12-15",
      amountCents: 60000,
      status: "expected",
    },
  ];

  const txs = [
    { id: "n1", type: "expense" as const, amountCents: 10000, date: "2026-11-05", status: "paid" as const },
    { id: "n2", type: "expense" as const, amountCents: 1400, date: "2026-11-20", status: "paid" as const },
    { id: "n3", type: "expense" as const, amountCents: 1500, date: "2026-11-20", status: "paid" as const },
    { id: "n4", type: "expense" as const, amountCents: 5365, date: "2026-11-27", status: "paid" as const },
    { id: "d1", type: "expense" as const, amountCents: 189008, date: "2026-12-10", status: "pending" as const },
  ];

  it("carrega exatamente R$ 527,35 de novembro para dezembro (+R$ 479,68 final) sem duplicar valores", () => {
    // 1. Previsão (calculateMonthlyForecast)
    const forecast = calculateMonthlyForecast({
      initialBalanceCents: 0,
      initialBalanceDate: "2026-11-28",
      startMonth: "2026-12",
      endMonth: "2026-12",
      schedules: [schedule],
      manualEvents,
      transactions: txs,
    });
    expect(forecast.months[0]?.openingBalanceCents).toBe(52735); // +R$ 527,35
    expect(forecast.months[0]?.totalInflowsCents).toBe(184241); // +R$ 1.842,41
    expect(forecast.months[0]?.totalExpensesCents).toBe(189008); // -R$ 1.890,08
    expect(forecast.months[0]?.netChangeCents).toBe(-4767); // -R$ 47,67 isolado no mês
    expect(forecast.months[0]?.closingBalanceCents).toBe(47968); // +R$ 479,68 acumulado!

    // 2. Gastos (carryover + resultado do mês de dezembro)
    const carryover = calculatePreviousMonthsCarryoverCents({
      targetMonth: "2026-12",
      initialBalanceCents: 0,
      initialBalanceDate: "2026-11-28",
      schedules: [schedule],
      manualEvents,
      transactions: txs,
    });
    expect(carryover).toBe(52735);
    const decAutoEvents = buildEffectivePayEvents([schedule], manualEvents, [
      { year: 2026, month: 12 },
    ]);
    const decIncome = decAutoEvents.reduce((acc, e) => acc + e.amountCents, 0);
    const decNetIsolated = decIncome - 189008;
    expect(decNetIsolated).toBe(-4767);
    expect(carryover + decNetIsolated).toBe(47968);

    // 3. Início (calculatePayCycleSummary em 01/12/2026)
    // Próximo pagamento é 07/12/2026 (5º dia útil = 1ª quinzena), NÃO 01/01/2027!
    // Entre 24/11 (13º recebido) e 06/12 (véspera da 1ª quinzena), a sobra carregada de novembro é exatamente R$ 527,35.
    const cycle = calculatePayCycleSummary({
      initialBalanceCents: 0,
      initialBalanceDate: "2026-11-28",
      referenceDate: "2026-12-01",
      schedules: [schedule],
      manualEvents,
      transactions: txs,
    });
    expect(cycle.cycleStartDate).toBe("2026-11-24");
    expect(cycle.nextPayDate).toBe("2026-12-07");
    expect(cycle.remainingDays).toBe(6);
    expect(cycle.remainingCents).toBe(52735);

    // 4. IA (buildPlanFinancialDigest)
    const planRow = {
      id: "plan-1",
      user_id: "u1",
      name: "Minhas Finanças",
      description: "",
      icon: "wallet",
      color: "#0F766E",
      currency: "BRL",
      initial_balance_cents: 0,
      initial_balance_date: "2026-11-28",
      is_archived: false,
      archived_at: null,
      sort_order: 0,
      created_at: "2026-11-28T00:00:00Z",
      updated_at: "2026-11-28T00:00:00Z",
    } as PlanRow;

    const scheduleRow = {
      id: "sch-1",
      user_id: "u1",
      plan_id: "plan-1",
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
      is_active: true,
      effective_from: "2026-11-28",
      effective_to: null,
      gross_amount_cents: null,
      inss_cents: 0,
      irrf_cents: 0,
      extra_deductions: [],
      clt_loan_total_cents: 0,
      clt_loan_q1_cents: 0,
      clt_loan_q2_cents: 0,
      clt_loan_end_month: null,
      clt_loans: [],
      salary_adjustments: [],
      q1_net_cents: 65900,
      q2_net_cents: 58341,
      created_at: "2026-11-28T00:00:00Z",
      updated_at: "2026-11-28T00:00:00Z",
    } as unknown as PayScheduleRow;

    const eventRows = manualEvents.map((e) => ({
      id: e.id,
      user_id: "u1",
      plan_id: "plan-1",
      pay_schedule_id: null,
      reference_month: e.referenceMonth,
      event_type: e.eventType,
      label: e.label,
      scheduled_date: e.scheduledDate,
      adjusted_date: e.adjustedDate,
      amount_cents: e.amountCents,
      status: e.status,
      notes: "",
      created_at: "2026-11-28T00:00:00Z",
      updated_at: "2026-11-28T00:00:00Z",
    })) as PayEventRow[];

    const txRows = txs.map((t) => ({
      id: t.id,
      user_id: "u1",
      plan_id: "plan-1",
      category_id: null,
      account_id: null,
      credit_card_id: null,
      recurrence_id: null,
      installment_number: null,
      installment_total: null,
      statement_month: null,
      payment_method: "pix",
      transfer_group_id: null,
      statement_payment_id: null,
      type: t.type,
      description: t.id,
      amount_cents: t.amountCents,
      date: t.date,
      status: t.status,
      is_mandatory: false,
      is_clt_payroll_loan: false,
      payroll_loan_q1_cents: 0,
      payroll_loan_q2_cents: 0,
      notes: "",
      import_batch_id: null,
      dedup_hash: null,
      deleted_at: null,
      created_at: "2026-11-28T00:00:00Z",
      updated_at: "2026-11-28T00:00:00Z",
    })) as TransactionRow[];

    const digest = buildPlanFinancialDigest({
      plan: planRow,
      todayIso: "2026-12-01",
      schedules: [scheduleRow],
      payEvents: eventRows,
      holidays: [],
      categories: [],
      transactions: txRows,
      goals: [],
    });

    // IA: ciclo até 07/12 tem exatamente R$ 527,35 e fechamento projetado de dezembro R$ 479,68
    expect(digest.cycle.remainingCents).toBe(52735);
    expect(digest.monthlyBreakdown[0]?.closingBalanceCents).toBe(47968);
  });
});

describe("Detecção de APK Android (abertura direta sem página de apresentação)", () => {
  it("detecta APK via X-Requested-With, User-Agent MeuBolsoAndroid ou Android WebView (; wv)", () => {
    expect(
      isAndroidApkRequest(
        new Headers({ "x-requested-with": "com.saviocsta.meubolso" }),
      ),
    ).toBe(true);

    expect(
      isAndroidApkRequest(
        new Headers({
          "user-agent": "Mozilla/5.0 (Linux; Android 14) MeuBolsoAndroid",
        }),
      ),
    ).toBe(true);

    expect(
      isAndroidApkRequest(
        new Headers({
          "user-agent":
            "Mozilla/5.0 (Linux; Android 14; Pixel 8 Build/UQ1A; wv) AppleWebKit/537.36",
        }),
      ),
    ).toBe(true);
  });

  it("não redireciona navegadores normais do site", () => {
    expect(
      isAndroidApkRequest(
        new Headers({
          "user-agent":
            "Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/131.0.0.0 Safari/537.36",
        }),
      ),
    ).toBe(false);

    expect(
      isAndroidApkRequest(
        new Headers({
          "user-agent":
            "Mozilla/5.0 (Linux; Android 14; SM-S918B) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36",
        }),
      ),
    ).toBe(false);
  });
});

describe("Contraste de texto em cards de cartão coloridos", () => {
  it("usa texto branco sobre cores escuras e texto escuro sobre cores claras", () => {
    expect(getReadableCardColors("#8B5CF6").textColor).toBe("#FFFFFF");
    expect(getReadableCardColors("#0F172A").textColor).toBe("#FFFFFF");
    expect(getReadableCardColors("#1D4ED8").textColor).toBe("#FFFFFF");
    expect(getReadableCardColors("#FACC15").textColor).toBe("#0F172A");
    expect(getReadableCardColors("#E2E8F0").textColor).toBe("#0F172A");
  });
});

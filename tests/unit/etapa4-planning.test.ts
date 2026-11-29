import { describe, expect, it } from "vitest";
import {
  calculateGoalProgress,
  calculateMonthlyForecast,
  calculatePreviousMonthsCarryoverCents,
  findLastInstallmentMonth,
} from "@/lib/finance/forecast";
import { buildInstallmentSchedule } from "@/lib/finance/installments";
import { sumCents } from "@/lib/finance/money";

describe("installments.ts (parcelamentos até 420x)", () => {
  it("gera até 420 parcelas com soma exata em centavos e ajuste de dias de fim de mês", () => {
    const schedule = buildInstallmentSchedule({
      amountCents: 10000000, // R$ 100.000,00
      installmentsCount: 420,
      startDateIso: "2026-01-31",
      amountMode: "total",
    });

    expect(schedule).toHaveLength(420);
    expect(sumCents(schedule.map((s) => s.amountCents))).toBe(10000000);
    expect(schedule[0]?.date).toBe("2026-01-31");
    expect(schedule[1]?.date).toBe("2026-02-28"); // Fevereiro clamped!
    expect(schedule[2]?.date).toBe("2026-03-31");
  });

  it("calcula valor por parcela e competência de fatura de cartão", () => {
    const schedule = buildInstallmentSchedule({
      amountCents: 25000,
      installmentsCount: 3,
      startDateIso: "2026-11-20",
      amountMode: "per_installment",
      creditCardClosingDay: 15,
    });

    expect(schedule.map((s) => s.amountCents)).toEqual([25000, 25000, 25000]);
    expect(schedule.map((s) => s.statementMonth)).toEqual([
      "2026-12",
      "2027-01",
      "2027-02",
    ]);
  });
});

describe("forecast.ts (rolagem de saldo, previsão, alertas e simulador)", () => {
  it("rola saldo positivo e negativo mês a mês e identifica alerta de saldo negativo", () => {
    const forecast = calculateMonthlyForecast({
      initialBalanceCents: 50000, // R$ 500,00
      initialBalanceDate: "2026-11-01",
      startMonth: "2026-11",
      endMonth: "2027-01",
      schedules: [
        {
          id: "s1",
          name: "Salário",
          frequency: "monthly",
          ruleType: "fixed_day",
          dayValue: 5,
          anticipateNonBusinessDay: true,
          defaultAmountCents: 300000, // R$ 3.000,00
          isActive: true,
          effectiveFrom: "2026-01-01",
        },
      ],
      manualEvents: [],
      transactions: [
        {
          id: "t1",
          type: "expense",
          amountCents: 400000, // R$ 4.000,00 em novembro -> fecha em -500
          date: "2026-11-15",
          status: "pending",
          installmentTotal: 3,
        },
        {
          id: "t2",
          type: "expense",
          amountCents: 200000, // R$ 2.000,00 em dezembro -> -500 + 3000 - 2000 = +500
          date: "2026-12-15",
          status: "pending",
          installmentTotal: 3,
        },
        {
          id: "t3",
          type: "expense",
          amountCents: 200000, // R$ 2.000,00 em janeiro -> +500 + 3000 - 2000 = +1500
          date: "2027-01-15",
          status: "pending",
          installmentTotal: 3,
        },
      ],
    });

    expect(forecast.months).toHaveLength(3);
    expect(forecast.months[0]?.closingBalanceCents).toBe(-50000);
    expect(forecast.months[1]?.openingBalanceCents).toBe(-50000);
    expect(forecast.months[1]?.closingBalanceCents).toBe(50000);
    expect(forecast.months[2]?.closingBalanceCents).toBe(150000);
    expect(forecast.negativeMonths).toHaveLength(1);
    expect(forecast.negativeMonths[0]?.month).toBe("2026-11");
    expect(findLastInstallmentMonth([{ date: "2027-01-15", installmentTotal: 3 }])).toBe(
      "2027-01",
    );
  });

  it('aplica ajustes do simulador "e se?" sem mutar o cenário base', () => {
    const sim = calculateMonthlyForecast({
      initialBalanceCents: 0,
      initialBalanceDate: "2026-11-01",
      startMonth: "2026-11",
      endMonth: "2026-12",
      schedules: [],
      manualEvents: [],
      transactions: [
        {
          id: "t1",
          type: "expense",
          amountCents: 100000,
          date: "2026-11-10",
          status: "pending",
        },
      ],
      scenario: {
        monthlyIncomeDeltaCents: 200000,
        expenseReductionPct: 20, // 100.000 -> 80.000
      },
    });

    // Novembro: +200.000 - 80.000 = +120.000; Dezembro: +120.000 + 200.000 = +320.000
    expect(sim.months[0]?.closingBalanceCents).toBe(120000);
    expect(sim.finalBalanceCents).toBe(320000);
  });

  it("calcula progresso e previsão de conclusão de metas", () => {
    const progress = calculateGoalProgress({
      targetCents: 1000000, // R$ 10.000
      currentCents: 250000, // R$ 2.500
      monthlyContributionCents: 50000, // R$ 500/mês -> 15 meses restantes
      targetDate: "2027-11-01",
      referenceMonth: "2026-11",
    });

    expect(progress.progressPct).toBe(25);
    expect(progress.remainingCents).toBe(750000);
    expect(progress.monthsUntilTarget).toBe(12);
    expect(progress.requiredMonthlyCents).toBe(62500);
    expect(progress.estimatedCompletionMonth).toBe("2028-02");
  });

  it("soma o saldo real do mês anterior mesmo quando o plano foi criado no fim do mês", () => {
    const carry = calculatePreviousMonthsCarryoverCents({
      targetMonth: "2026-12",
      initialBalanceCents: 0,
      initialBalanceDate: "2026-11-28", // criado no dia 28/11
      schedules: [],
      manualEvents: [
        {
          id: "ev-13",
          referenceMonth: "2026-11",
          eventType: "thirteenth",
          label: "13º salário",
          scheduledDate: "2026-11-20",
          adjustedDate: "2026-11-20",
          amountCents: 71000, // +R$ 710,00
          status: "received",
        },
      ],
      transactions: [
        {
          id: "t1",
          type: "expense",
          amountCents: 18265, // -R$ 182,65 em datas anteriores a 28/11
          date: "2026-11-05",
          status: "paid",
        },
      ],
    });

    // Novembro: +710,00 - 182,65 = +527,35 transportado para Dezembro!
    expect(carry).toBe(52735);
  });
});

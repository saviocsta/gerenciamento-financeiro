import { describe, expect, it } from "vitest";
import {
  buildHolidaySet,
  generatePayDatesForMonth,
  getBrazilianNationalHolidays,
  getEasterSundayIso,
  getNthBusinessDayOfMonth,
  resolveFixedPayDate,
} from "@/lib/finance/business-days";
import { computeCategoryBudgetStatus } from "@/lib/finance/categories";
import {
  computeCardStatementSummary,
  computeStatementMonth,
  getStatementDates,
} from "@/lib/finance/credit-cards";
import { calculatePayCycleSummary } from "@/lib/finance/pay-cycles";

describe("business-days.ts (feriados e dias úteis brasileiros)", () => {
  it("calcula Páscoa e feriados nacionais móveis e fixos corretamente", () => {
    expect(getEasterSundayIso(2026)).toBe("2026-04-05");
    const holidays2026 = getBrazilianNationalHolidays(2026);
    const dates = new Set(holidays2026.map((h) => h.date));
    expect(dates.has("2026-01-01")).toBe(true); // Confraternização Universal
    expect(dates.has("2026-02-17")).toBe(true); // Carnaval terça
    expect(dates.has("2026-04-03")).toBe(true); // Sexta-Feira Santa
    expect(dates.has("2026-06-04")).toBe(true); // Corpus Christi
    expect(dates.has("2026-11-20")).toBe(true); // Consciência Negra
    expect(dates.has("2026-12-25")).toBe(true); // Natal
  });

  it("calcula 5º dia útil com sábado útil vs sem sábado útil considerando feriados", () => {
    // Maio de 2026: 01/05 é sexta (feriado Dia do Trabalho), 02/05 sábado, 03/05 domingo
    const holidays = buildHolidaySet([2026]);

    // Sem sábado: 04 (1), 05 (2), 06 (3), 07 (4), 08 (5)
    expect(
      getNthBusinessDayOfMonth(2026, 5, 5, {
        countSaturday: false,
        holidays,
      }),
    ).toBe("2026-05-08");

    // Com sábado útil: 02 (1), 04 (2), 05 (3), 06 (4), 07 (5)
    expect(
      getNthBusinessDayOfMonth(2026, 5, 5, {
        countSaturday: true,
        holidays,
      }),
    ).toBe("2026-05-07");
  });

  it("aplica antecipação se não for útil e adiamento se cair no sábado", () => {
    const holidays = buildHolidaySet([2026]);
    // 2026-05-02 é sábado (e 2026-05-01 é feriado!)
    expect(
      resolveFixedPayDate(2026, 5, 2, {
        anticipateNonBusinessDay: true,
        postponeIfSaturday: false,
        holidays,
      }),
    ).toBe("2026-04-30");

    // Adiamento se cair no sábado -> segunda-feira 2026-05-04
    expect(
      resolveFixedPayDate(2026, 5, 2, {
        anticipateNonBusinessDay: true,
        postponeIfSaturday: true,
        holidays,
      }),
    ).toBe("2026-05-04");
  });

  it("considera feriados locais recorrentes anualmente", () => {
    const holidays = buildHolidaySet([2026], [
      {
        date: "2020-01-25",
        name: "Aniversário de São Paulo",
        scope: "municipal",
        isRecurringAnnual: true,
      },
    ]);
    expect(holidays.has("2026-01-25")).toBe(true);
  });

  it("gera datas para frequências quinzenal, semanal e personalizada", () => {
    const biweekly = generatePayDatesForMonth(
      {
        frequency: "biweekly",
        ruleType: "fixed_day",
        dayValue: 15,
        secondDayValue: 30,
        anticipateNonBusinessDay: true,
        effectiveFrom: "2026-01-01",
      },
      2026,
      6,
    );
    expect(biweekly).toHaveLength(2);
    expect(biweekly[0]?.adjustedDate).toBe("2026-06-15");
    expect(biweekly[1]?.adjustedDate).toBe("2026-06-30");

    const weekly = generatePayDatesForMonth(
      {
        frequency: "weekly",
        ruleType: "fixed_day",
        dayValue: 1,
        anticipateNonBusinessDay: true,
        effectiveFrom: "2026-06-05",
      },
      2026,
      6,
    );
    expect(weekly).toHaveLength(4);

    const custom = generatePayDatesForMonth(
      {
        frequency: "custom",
        ruleType: "custom_dates",
        dayValue: 5,
        customDays: [5, 18, 28],
        anticipateNonBusinessDay: true,
        effectiveFrom: "2026-01-01",
      },
      2026,
      6,
    );
    expect(custom).toHaveLength(3);
  });
});

describe("pay-cycles.ts (visão entre pagamentos)", () => {
  it("calcula saldo inicial, entradas, saídas, sobra e disponível por dia no ciclo", () => {
    const summary = calculatePayCycleSummary({
      initialBalanceCents: 100000, // R$ 1.000,00
      initialBalanceDate: "2026-11-01",
      referenceDate: "2026-11-16",
      schedules: [
        {
          id: "sched-1",
          name: "Salário",
          frequency: "monthly",
          ruleType: "fixed_day",
          dayValue: 5,
          anticipateNonBusinessDay: true,
          defaultAmountCents: 500000, // R$ 5.000,00
          isActive: true,
          effectiveFrom: "2026-01-01",
        },
      ],
      manualEvents: [
        {
          id: "ev-13",
          referenceMonth: "2026-11",
          eventType: "thirteenth",
          label: "1ª parcela 13º",
          scheduledDate: "2026-11-27",
          adjustedDate: "2026-11-27",
          amountCents: 250000, // R$ 2.500,00
          status: "expected",
        },
      ],
      transactions: [
        {
          id: "t-before",
          type: "expense",
          amountCents: 20000, // R$ 200 antes do ciclo (02/11)
          date: "2026-11-02",
          status: "paid",
        },
        {
          id: "t-in-cycle",
          type: "expense",
          amountCents: 130000, // R$ 1.300 no ciclo
          date: "2026-11-10",
          status: "paid",
        },
      ],
    });

    // Considera todas as datas de renda: 2026-11-05 (salário) até 2026-11-26 (véspera do 13º em 27/11)
    expect(summary.cycleStartDate).toBe("2026-11-05");
    expect(summary.nextPayDate).toBe("2026-11-27");
    expect(summary.cycleEndDate).toBe("2026-11-26");

    // Saldo inicial do ciclo: 100.000 - 20.000 = 80.000
    expect(summary.openingBalanceCents).toBe(80000);
    // Entradas no ciclo: Salário (500.000) em 05/11 (o 13º de 27/11 inicia o ciclo seguinte)
    expect(summary.totalInflowsCents).toBe(500000);
    // Saídas no ciclo: 130.000
    expect(summary.totalOutflowsCents).toBe(130000);
    // Sobra: 80.000 + 500.000 - 130.000 = 450.000 (R$ 4.500,00)
    expect(summary.remainingCents).toBe(450000);
    // Dias restantes de 16/11 até 26/11 inclusive = 11 dias
    expect(summary.remainingDays).toBe(11);
    expect(summary.availablePerDayCents).toBe(Math.trunc(450000 / 11));
  });

  it("respeita mês sem salário (no_salary)", () => {
    const summary = calculatePayCycleSummary({
      initialBalanceCents: 300000,
      initialBalanceDate: "2026-11-01",
      referenceDate: "2026-11-10",
      schedules: [
        {
          id: "sched-1",
          name: "Salário",
          frequency: "monthly",
          ruleType: "fixed_day",
          dayValue: 5,
          anticipateNonBusinessDay: true,
          defaultAmountCents: 500000,
          isActive: true,
          effectiveFrom: "2026-01-01",
        },
      ],
      manualEvents: [
        {
          id: "no-sal",
          payScheduleId: "sched-1",
          referenceMonth: "2026-11",
          eventType: "no_salary",
          label: "Mês sem salário",
          scheduledDate: "2026-11-05",
          adjustedDate: "2026-11-05",
          amountCents: 0,
          status: "expected",
        },
      ],
      transactions: [],
    });

    expect(summary.payInflowsCents).toBe(0);
  });
});

describe("credit-cards.ts e categories.ts", () => {
  it("calcula competência da fatura antes e depois do fechamento (incluindo virada de ano)", () => {
    expect(computeStatementMonth("2026-11-10", 15)).toBe("2026-11");
    expect(computeStatementMonth("2026-11-15", 15)).toBe("2026-11");
    expect(computeStatementMonth("2026-11-16", 15)).toBe("2026-12");
    expect(computeStatementMonth("2026-12-26", 25)).toBe("2027-01");

    // Competência definida pela data de vencimento: fatura jan/27 (fecha 25/12, vence 05/01)
    const dates = getStatementDates("2027-01", 25, 5);
    expect(dates.closingDateIso).toBe("2026-12-25");
    expect(dates.dueDateIso).toBe("2027-01-05");
  });

  it("calcula total da fatura e limite disponível do cartão", () => {
    const summary = computeCardStatementSummary(
      {
        id: "card-1",
        name: "Nubank",
        color: "#7C3AED",
        limitCents: 500000,
        closingDay: 15,
        dueDay: 22,
      },
      "2026-11",
      [
        {
          id: "tx-1",
          creditCardId: "card-1",
          statementMonth: "2026-11",
          type: "expense",
          amountCents: 120000,
          date: "2026-11-10",
          status: "pending",
        },
        {
          id: "tx-2",
          creditCardId: "card-1",
          statementMonth: "2026-12",
          type: "expense",
          amountCents: 80000,
          date: "2026-11-20",
          status: "pending",
        },
      ],
    );

    expect(summary.statementTotalCents).toBe(120000);
    expect(summary.usedLimitCents).toBe(200000);
    expect(summary.availableLimitCents).toBe(300000);
    expect(summary.limitUsagePct).toBe(40);
  });

  it("dispara alerta de categoria em 80% e excedido em 100%", () => {
    expect(
      computeCategoryBudgetStatus({ spentCents: 70000, monthlyLimitCents: 100000 }).level,
    ).toBe("ok");
    expect(
      computeCategoryBudgetStatus({ spentCents: 80000, monthlyLimitCents: 100000 }).level,
    ).toBe("warning_80");
    expect(
      computeCategoryBudgetStatus({ spentCents: 105000, monthlyLimitCents: 100000 }).level,
    ).toBe("exceeded");
    expect(
      computeCategoryBudgetStatus({ spentCents: 50000, monthlyLimitCents: null }).level,
    ).toBe("no_limit");
  });
});

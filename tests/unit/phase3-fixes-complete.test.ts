import { describe, expect, it } from "vitest";
import {
  isCreditCardPaymentMethod,
  isNeutralForBudgetTotals,
} from "@/lib/finance/accounts";
import {
  computeCardStatementSummary,
  computeStatementMonth,
  formatStatementMonthPt,
  getStatementDates,
  INCLUDED_IN_STATEMENT_TAG,
  MANUAL_STATEMENT_TAG,
  resolveTransactionStatementMonth,
  SUBSCRIPTION_TAG,
  type CardSummaryInput,
  type CardTransactionInput,
} from "@/lib/finance/credit-cards";
import {
  calculateMonthlyForecast,
  calculatePreviousMonthsCarryoverCents,
} from "@/lib/finance/forecast";
import { buildInstallmentSchedule } from "@/lib/finance/installments";
import { calculateMonthlySummary } from "@/lib/finance/monthly-summary";
import {
  calculatePayCycleSummary,
  type PayEventItem,
  type ResolvedPayScheduleInput,
} from "@/lib/finance/pay-cycles";
import { buildScheduledReminders } from "@/lib/reminders/scheduler";

describe("Ciclo de pagamentos: todas as datas de renda e eventos previstos passados", () => {
  it("usa a próxima data de renda quinzenal (05/12/2026) mesmo sem pagamento anterior, nunca pulando para 01/01/2027", () => {
    const biweeklySchedule: ResolvedPayScheduleInput = {
      id: "sched-biweekly",
      name: "Salário Quinzenal",
      frequency: "biweekly",
      ruleType: "fixed_day",
      dayValue: 5,
      secondDayValue: 20,
      countSaturday: true, // sábado conta como útil -> cai em 05/12/2026
      anticipateNonBusinessDay: false,
      postponeIfSaturday: false,
      effectiveFrom: "2026-12-01",
      effectiveTo: null,
      defaultAmountCents: 200000,
      q1NetCents: 80000,
      q2NetCents: 120000,
      isActive: true,
    };

    const summary = calculatePayCycleSummary({
      initialBalanceCents: 50000, // R$ 500,00 em 01/12/2026
      initialBalanceDate: "2026-12-01",
      referenceDate: "2026-12-01",
      schedules: [biweeklySchedule],
      manualEvents: [],
      transactions: [
        {
          id: "bill-03",
          type: "expense",
          amountCents: 10000, // R$ 100,00 pendente em 03/12 (dentro do ciclo até 04/12)
          date: "2026-12-03",
          status: "pending",
        },
        {
          id: "bill-10",
          type: "expense",
          amountCents: 25000, // R$ 250,00 em 10/12 (depois do pagamento de 05/12)
          date: "2026-12-10",
          status: "pending",
        },
      ],
    });

    expect(summary.nextPayDate).toBe("2026-12-05");
    expect(summary.cycleEndDate).toBe("2026-12-04");
    expect(summary.remainingDays).toBe(4); // 01, 02, 03, 04/12
    expect(summary.totalOutflowsCents).toBe(10000); // só conta o que vence antes do próximo pagamento
    expect(summary.remainingCents).toBe(40000); // 500 - 100 = 400
    expect(summary.availablePerDayCents).toBe(10000); // 400 / 4 = R$ 100/dia
  });

  it("não inclui evento 'Previsto' de data passada (ex.: 13º de 23/11) no saldo realizado até ser confirmado", () => {
    const pastExpected13th: PayEventItem = {
      id: "ev-13-unconfirmed",
      payScheduleId: null,
      referenceMonth: "2026-11",
      eventType: "thirteenth",
      label: "1ª parcela 13º",
      scheduledDate: "2026-11-23",
      adjustedDate: "2026-11-23",
      amountCents: 71000,
      status: "expected",
    };

    const futureExpected13th: PayEventItem = {
      id: "ev-13-future",
      payScheduleId: null,
      referenceMonth: "2026-12",
      eventType: "thirteenth",
      label: "2ª parcela 13º",
      scheduledDate: "2026-12-15",
      adjustedDate: "2026-12-15",
      amountCents: 60000,
      status: "expected",
    };

    const txs = [
      {
        id: "t1",
        type: "expense" as const,
        amountCents: 18265,
        date: "2026-11-25",
        status: "paid" as const,
      },
    ];

    // 1) Sem confirmação (status = "expected" em 23/11, hoje = 01/12): NÃO entra no carryover nem no saldo realizado
    const carryoverUnconfirmed = calculatePreviousMonthsCarryoverCents({
      targetMonth: "2026-12",
      todayIso: "2026-12-01",
      initialBalanceCents: 0,
      initialBalanceDate: "2026-11-01",
      schedules: [],
      manualEvents: [pastExpected13th, futureExpected13th],
      transactions: txs,
    });
    expect(carryoverUnconfirmed).toBe(-18265);

    const forecastUnconfirmed = calculateMonthlyForecast({
      initialBalanceCents: 0,
      initialBalanceDate: "2026-11-01",
      startMonth: "2026-11",
      endMonth: "2026-12",
      schedules: [],
      manualEvents: [pastExpected13th, futureExpected13th],
      transactions: txs,
      todayIso: "2026-12-01",
    });
    // Novembro não conta o 13º não confirmado; dezembro continua projetando o 13º futuro (15/12)
    expect(forecastUnconfirmed.months[0]?.payInflowsCents).toBe(0);
    expect(forecastUnconfirmed.months[0]?.closingBalanceCents).toBe(-18265);
    expect(forecastUnconfirmed.months[1]?.payInflowsCents).toBe(60000);
    expect(forecastUnconfirmed.months[1]?.closingBalanceCents).toBe(60000 - 18265);

    const summaryUnconfirmed = calculateMonthlySummary({
      month: "2026-11",
      schedules: [],
      manualEvents: [pastExpected13th],
      transactions: txs.map((t) => ({ ...t, categoryId: null })),
      categories: [],
      todayIso: "2026-12-01",
    });
    expect(summaryUnconfirmed.autoIncomeCents).toBe(0);

    const cycleUnconfirmed = calculatePayCycleSummary({
      initialBalanceCents: 0,
      initialBalanceDate: "2026-11-01",
      referenceDate: "2026-12-01",
      schedules: [],
      manualEvents: [pastExpected13th, futureExpected13th],
      transactions: txs,
    });
    expect(cycleUnconfirmed.openingBalanceCents).toBe(-18265);
    expect(cycleUnconfirmed.nextPayDate).toBe("2026-12-15");

    // 2) Após o usuário confirmar o recebimento (status = "received"), os R$ 710,00 entram imediatamente
    const confirmedEvents: PayEventItem[] = [
      { ...pastExpected13th, status: "received" },
      futureExpected13th,
    ];
    const carryoverConfirmed = calculatePreviousMonthsCarryoverCents({
      targetMonth: "2026-12",
      todayIso: "2026-12-01",
      initialBalanceCents: 0,
      initialBalanceDate: "2026-11-01",
      schedules: [],
      manualEvents: confirmedEvents,
      transactions: txs,
    });
    expect(carryoverConfirmed).toBe(52735);
  });
});

describe("Cartões de crédito: fechamento, vencimento, virada de ano, faturas manuais, assinaturas, parcelas, pagamento e contagem única", () => {
  const picPayCard: CardSummaryInput = {
    id: "card-picpay",
    name: "PicPay",
    color: "#16A34A",
    limitCents: 100000, // R$ 1.000,00
    closingDay: 14,
    dueDay: 20,
  };

  const nubankCard: CardSummaryInput = {
    id: "card-nubank",
    name: "Nubank",
    color: "#7C3AED",
    limitCents: 200000, // R$ 2.000,00
    closingDay: 25,
    dueDay: 1,
  };

  it("formata competência de fatura como 'jan/27' e 'mar/27' (nunca '2027-03')", () => {
    expect(formatStatementMonthPt("2027-01")).toBe("jan/27");
    expect(formatStatementMonthPt("2027-03")).toBe("mar/27");
    expect(formatStatementMonthPt("2026-12")).toBe("dez/26");
  });

  it("define competência sempre pela data de vencimento (PicPay fecha 14 / vence 20 e Nubank fecha 25 / vence 01 com virada de ano)", () => {
    // PicPay (dueDay >= closingDay): fecha 14, vence 20 no mesmo mês
    expect(computeStatementMonth("2027-01-10", 14, 20)).toBe("2027-01");
    expect(computeStatementMonth("2027-01-14", 14, 20)).toBe("2027-01");
    expect(computeStatementMonth("2027-01-15", 14, 20)).toBe("2027-02");
    expect(getStatementDates("2027-01", 14, 20)).toEqual({
      closingDateIso: "2027-01-14",
      dueDateIso: "2027-01-20",
    });

    // Nubank (dueDay < closingDay): fecha 25, vence 01 do mês seguinte -> virada de ano 2026 -> 2027
    expect(computeStatementMonth("2026-12-20", 25, 1)).toBe("2027-01");
    expect(computeStatementMonth("2026-12-25", 25, 1)).toBe("2027-01");
    expect(computeStatementMonth("2026-12-26", 25, 1)).toBe("2027-02");
    expect(getStatementDates("2027-01", 25, 1)).toEqual({
      closingDateIso: "2026-12-25",
      dueDateIso: "2027-01-01",
    });
  });

  it("não reclassifica pelo fechamento uma fatura futura informada manualmente (ex.: PicPay 20/01 fica em jan/27)", () => {
    const manualJan: CardTransactionInput = {
      id: "stmt-picpay-jan",
      creditCardId: picPayCard.id,
      statementMonth: "2027-01",
      type: "expense",
      amountCents: 13757,
      date: "2027-01-20", // dia 20 > fechamento 14, mas é fatura informada manualmente!
      status: "pending",
      notes: MANUAL_STATEMENT_TAG,
    };

    expect(resolveTransactionStatementMonth(manualJan, picPayCard)).toBe("2027-01");

    const janSummary = computeCardStatementSummary(
      picPayCard,
      "2027-01",
      [manualJan],
      { referenceDateIso: "2026-12-10" },
    );
    const febSummary = computeCardStatementSummary(
      picPayCard,
      "2027-02",
      [manualJan],
      { referenceDateIso: "2026-12-10" },
    );

    expect(janSummary.statementTotalCents).toBe(13757);
    expect(janSummary.hasManualStatementInMonth).toBe(true);
    expect(janSummary.usedLimitCents).toBe(13757); // fatura futura informada ocupa limite
    expect(febSummary.statementTotalCents).toBe(0);
  });

  it("assinaturas só ocupam limite quando o dia da cobrança chegar; parcelas e faturas futuras continuam ocupando limite", () => {
    // Parcelamento em 3x de R$ 100,00 (total R$ 300,00) + assinatura mensal de R$ 23,99 cobrada dia 07
    const installments = buildInstallmentSchedule({
      amountCents: 30000,
      amountMode: "total",
      installmentsCount: 3,
      startDateIso: "2027-01-05",
      creditCardClosingDay: picPayCard.closingDay,
      creditCardDueDay: picPayCard.dueDay,
    });

    const txs: CardTransactionInput[] = [
      ...installments.map((inst, i) => ({
        id: `inst-${i}`,
        creditCardId: picPayCard.id,
        statementMonth: inst.statementMonth,
        type: "expense" as const,
        amountCents: inst.amountCents,
        date: inst.date,
        status: "pending" as const,
        recurrenceKind: "installment" as const,
      })),
      {
        id: "sub-jan",
        creditCardId: picPayCard.id,
        statementMonth: "2027-01",
        type: "expense",
        amountCents: 2399,
        date: "2027-01-07",
        status: "pending",
        notes: SUBSCRIPTION_TAG,
      },
      {
        id: "sub-feb",
        creditCardId: picPayCard.id,
        statementMonth: "2027-02",
        type: "expense",
        amountCents: 2399,
        date: "2027-02-07",
        status: "pending",
        notes: SUBSCRIPTION_TAG,
      },
    ];

    // Antes do dia 07/01 (em 02/01/2027): as 3 parcelas ocupam R$ 300,00 do limite, mas as assinaturas futuras NÃO ocupam limite
    const beforeBilling = computeCardStatementSummary(picPayCard, "2027-01", txs, {
      referenceDateIso: "2027-01-02",
    });
    expect(beforeBilling.usedLimitCents).toBe(30000);
    expect(beforeBilling.availableLimitCents).toBe(70000);
    expect(beforeBilling.subscriptionForecastInMonthCents).toBe(2399);
    expect(beforeBilling.totalFutureSubscriptionsCents).toBe(4798);

    // No dia 07/01/2027: a assinatura de jan/27 passa a ocupar limite; a de fev/27 continua só como previsão
    const onBillingDay = computeCardStatementSummary(picPayCard, "2027-01", txs, {
      referenceDateIso: "2027-01-07",
    });
    expect(onBillingDay.usedLimitCents).toBe(32399);
    expect(onBillingDay.availableLimitCents).toBe(100000 - 32399);
    expect(onBillingDay.subscriptionForecastInMonthCents).toBe(0);
    expect(onBillingDay.totalFutureSubscriptionsCents).toBe(2399);
  });

  it("evita contagem dupla quando compra no cartão (ex.: Google One) já está incluída em fatura informada manualmente", () => {
    const manualStmt: CardTransactionInput = {
      id: "nubank-jan-manual",
      creditCardId: nubankCard.id,
      statementMonth: "2027-01",
      type: "expense",
      amountCents: 14433,
      date: "2027-01-01",
      status: "pending",
      notes: MANUAL_STATEMENT_TAG,
    };

    const googleOneIncluded: CardTransactionInput = {
      id: "google-one",
      creditCardId: nubankCard.id,
      statementMonth: "2027-01",
      type: "expense",
      amountCents: 2399,
      date: "2026-12-07",
      status: "pending",
      notes: INCLUDED_IN_STATEMENT_TAG,
    };

    const cardSummary = computeCardStatementSummary(
      nubankCard,
      "2027-01",
      [manualStmt, googleOneIncluded],
      { referenceDateIso: "2026-12-10" },
    );

    // No cartão: conta apenas R$ 144,33 (sem somar R$ 23,99 duas vezes)
    expect(cardSummary.statementTotalCents).toBe(14433);
    expect(cardSummary.usedLimitCents).toBe(14433);

    // No saldo global: Google One marcado com [incluida-na-fatura] é neutro
    expect(isNeutralForBudgetTotals(googleOneIncluded)).toBe(true);
    expect(isNeutralForBudgetTotals(manualStmt)).toBe(false);

    const forecast = calculateMonthlyForecast({
      initialBalanceCents: 50000,
      initialBalanceDate: "2026-12-01",
      startMonth: "2026-12",
      endMonth: "2027-01",
      schedules: [],
      manualEvents: [],
      transactions: [manualStmt, googleOneIncluded].map((t) => ({
        id: t.id,
        type: t.type,
        amountCents: t.amountCents,
        date: t.date,
        status: t.status,
        isNeutralTransferOrCardPayment: isNeutralForBudgetTotals(t),
      })),
    });

    // Total de saídas em dez/26 + jan/27 é apenas R$ 144,33
    expect(forecast.months[0]?.totalExpensesCents).toBe(0);
    expect(forecast.months[1]?.totalExpensesCents).toBe(14433);
    expect(forecast.finalBalanceCents).toBe(50000 - 14433);
  });

  it("libera o limite do cartão ao marcar a fatura como paga (integral ou parcial)", () => {
    const txs: CardTransactionInput[] = [
      {
        id: "jan-purchase",
        creditCardId: picPayCard.id,
        statementMonth: "2027-01",
        type: "expense",
        amountCents: 40000, // R$ 400,00 em jan/27
        date: "2027-01-05",
        status: "pending",
      },
      {
        id: "feb-installment",
        creditCardId: picPayCard.id,
        statementMonth: "2027-02",
        type: "expense",
        amountCents: 15000, // R$ 150,00 em fev/27
        date: "2027-02-05",
        status: "pending",
      },
    ];

    // Antes do pagamento: limite usado = 400 + 150 = R$ 550,00
    const beforePay = computeCardStatementSummary(picPayCard, "2027-01", txs, {
      referenceDateIso: "2027-01-16",
    });
    expect(beforePay.usedLimitCents).toBe(55000);
    expect(beforePay.availableLimitCents).toBe(45000);

    // Pagamento parcial de R$ 200,00 em jan/27 -> libera R$ 200,00
    const partialPay = computeCardStatementSummary(picPayCard, "2027-01", txs, {
      referenceDateIso: "2027-01-16",
      statements: [
        {
          id: "st-1",
          creditCardId: picPayCard.id,
          statementMonth: "2027-01",
          status: "closed",
          paidAmountCents: 20000,
          paidAt: "2027-01-16",
          paidAccountId: "acc-1",
        },
      ],
    });
    expect(partialPay.statementPendingCents).toBe(20000);
    expect(partialPay.usedLimitCents).toBe(35000);
    expect(partialPay.availableLimitCents).toBe(65000);

    // Pagamento integral da fatura jan/27 -> libera os R$ 400,00; só sobra a parcela de fev/27 (R$ 150,00)
    const fullPay = computeCardStatementSummary(
      picPayCard,
      "2027-01",
      txs.map((t) =>
        t.id === "jan-purchase" ? { ...t, status: "paid" as const } : t,
      ),
      {
        referenceDateIso: "2027-01-20",
        statements: [
          {
            id: "st-1",
            creditCardId: picPayCard.id,
            statementMonth: "2027-01",
            status: "paid",
            paidAmountCents: 40000,
            paidAt: "2027-01-20",
            paidAccountId: "acc-1",
          },
        ],
      },
    );
    expect(fullPay.statementStatus).toBe("paid");
    expect(fullPay.statementPendingCents).toBe(0);
    expect(fullPay.usedLimitCents).toBe(15000);
    expect(fullPay.availableLimitCents).toBe(85000);
  });
});

describe("Forma de pagamento separada e Ocultar valores em notificações", () => {
  it("aceita cartão apenas para Cartão de crédito ou Pix no crédito", () => {
    expect(isCreditCardPaymentMethod("credit")).toBe(true);
    expect(isCreditCardPaymentMethod("pix_credit")).toBe(true);
    expect(isCreditCardPaymentMethod("pix")).toBe(false);
    expect(isCreditCardPaymentMethod("debit")).toBe(false);
    expect(isCreditCardPaymentMethod("cash")).toBe(false);
    expect(isCreditCardPaymentMethod("boleto")).toBe(false);
  });

  it("oculta valores em R$ nas notificações agendadas quando hideValues está ativo", () => {
    const items = buildScheduledReminders({
      bills: [
        {
          id: "b1",
          description: "Internet",
          amountCents: 10000,
          dueDateIso: "2026-12-10",
          status: "pending",
        },
      ],
      cardStatements: [
        {
          cardId: "c1",
          cardName: "Nubank",
          statementMonth: "2026-12",
          dueDateIso: "2026-12-12",
          pendingCents: 42056,
          statementStatus: "closed",
        },
      ],
      preferences: { enabled: true, leadDays: 1, timeHHMM: "09:00" },
      nowMs: Date.parse("2026-12-01T12:00:00-03:00"),
      hideValues: true,
    });

    expect(items).toHaveLength(2);
    expect(items[0]?.body).toBe("Valor oculto — vence amanhã.");
    expect(items[1]?.body).toBe("Valor oculto — vence amanhã.");
    expect(items.some((it) => it.body.includes("R$"))).toBe(false);
  });
});

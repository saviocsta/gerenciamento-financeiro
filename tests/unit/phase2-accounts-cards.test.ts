import { describe, expect, it } from "vitest";
import { shouldShowFirstUseOnboarding } from "@/components/onboarding/first-use-wizard";
import {
  computeAccountBalance,
  computeAccountsOverview,
  computeBalanceAdjustment,
  getEntityInitials,
  isNeutralForBudgetTotals,
  type AccountInput,
  type AccountTransactionInput,
} from "@/lib/finance/accounts";
import {
  computeCardStatementSummary,
  pickBestCardForToday,
  simulateCardPurchase,
  type CardSummaryInput,
} from "@/lib/finance/credit-cards";
import { calculateMonthlyForecast } from "@/lib/finance/forecast";
import { calculateMonthlySummary } from "@/lib/finance/monthly-summary";
import { calculatePayCycleSummary } from "@/lib/finance/pay-cycles";

describe("Fase 2 — Contas bancárias, transferências e ajuste de saldo", () => {
  const nubank: AccountInput = {
    id: "acc-nu",
    name: "Nubank",
    color: "#8B5CF6",
    initialBalanceCents: 100000, // R$ 1.000,00
    balanceDate: "2026-12-01",
    isActive: true,
  };

  const inter: AccountInput = {
    id: "acc-inter",
    name: "Banco Inter",
    color: "#EA580C",
    initialBalanceCents: 50000, // R$ 500,00
    balanceDate: "2026-12-01",
    isActive: true,
  };

  it("respeita balanceDate e não soma lançamentos antigos novamente", () => {
    const txs: AccountTransactionInput[] = [
      {
        id: "old-1",
        accountId: "acc-nu",
        type: "expense",
        amountCents: 40000,
        date: "2026-11-28", // anterior a 2026-12-01 -> deve ser ignorado!
        status: "paid",
      },
      {
        id: "new-1",
        accountId: "acc-nu",
        type: "expense",
        amountCents: 15000,
        date: "2026-12-02",
        status: "paid",
      },
      {
        id: "new-pending",
        accountId: "acc-nu",
        type: "expense",
        amountCents: 5000,
        date: "2026-12-10",
        status: "pending",
      },
    ];

    const res = computeAccountBalance(nubank, txs);
    expect(res.ignoredOlderCount).toBe(1);
    expect(res.currentBalanceCents).toBe(85000); // 1000 - 150
    expect(res.projectedBalanceCents).toBe(80000); // 850 - 50
  });

  it("transferência entre contas altera ambas as contas mas mantém total e orçamento neutros", () => {
    const transferGroupId = "tr-1";
    const txs: AccountTransactionInput[] = [
      {
        id: "t-out",
        accountId: "acc-nu",
        type: "expense",
        amountCents: 20000,
        date: "2026-12-05",
        status: "paid",
        transferGroupId,
      },
      {
        id: "t-in",
        accountId: "acc-inter",
        type: "income",
        amountCents: 20000,
        date: "2026-12-05",
        status: "paid",
        transferGroupId,
      },
    ];

    const overview = computeAccountsOverview([nubank, inter], txs);
    expect(overview.summaries[0]?.currentBalanceCents).toBe(80000);
    expect(overview.summaries[1]?.currentBalanceCents).toBe(70000);
    expect(overview.totalCurrentBalanceCents).toBe(150000); // total inalterado!

    // Verifica neutralidade no forecast, pay-cycles e monthly-summary
    expect(isNeutralForBudgetTotals(txs[0]!)).toBe(true);
    const cycleTx = txs.map((t) => ({
      id: t.id,
      type: t.type,
      amountCents: t.amountCents,
      date: t.date,
      status: t.status,
      isNeutralTransferOrCardPayment: isNeutralForBudgetTotals(t),
      categoryId: null,
    }));

    const forecast = calculateMonthlyForecast({
      initialBalanceCents: 150000,
      initialBalanceDate: "2026-12-01",
      startMonth: "2026-12",
      endMonth: "2026-12",
      schedules: [],
      manualEvents: [],
      transactions: cycleTx,
    });
    expect(forecast.months[0]?.totalInflowsCents).toBe(0);
    expect(forecast.months[0]?.totalExpensesCents).toBe(0);
    expect(forecast.months[0]?.closingBalanceCents).toBe(150000);

    const cycle = calculatePayCycleSummary({
      initialBalanceCents: 150000,
      initialBalanceDate: "2026-12-01",
      referenceDate: "2026-12-06",
      schedules: [],
      manualEvents: [],
      transactions: cycleTx,
    });
    expect(cycle.totalOutflowsCents).toBe(0);
    expect(cycle.otherInflowsCents).toBe(0);

    const monthly = calculateMonthlySummary({
      month: "2026-12",
      schedules: [],
      manualEvents: [],
      transactions: cycleTx,
      categories: [],
    });
    expect(monthly.incomeCents).toBe(0);
    expect(monthly.expenseCents).toBe(0);
  });

  it("calcula ajuste de saldo corretamente para cima e para baixo", () => {
    const up = computeBalanceAdjustment(80000, 95000);
    expect(up).toEqual({ deltaCents: 15000, type: "income", amountCents: 15000 });

    const down = computeBalanceAdjustment(80000, 72500);
    expect(down).toEqual({ deltaCents: -7500, type: "expense", amountCents: 7500 });
  });

  it("gera iniciais limpas sem logo de banco", () => {
    expect(getEntityInitials("Nubank")).toBe("NU");
    expect(getEntityInitials("Banco Inter")).toBe("BI");
  });
});

describe("Fase 2 — Cartões, faturas, teto pessoal, pagamento sem duplicidade e melhor cartão", () => {
  const cardNu: CardSummaryInput = {
    id: "card-nu",
    name: "Nubank",
    color: "#8B5CF6",
    limitCents: 200000, // R$ 2.000,00
    personalLimitCents: 100000, // R$ 1.000,00
    closingDay: 10,
    dueDay: 17,
    isActive: true,
  };

  const cardInter: CardSummaryInput = {
    id: "card-inter",
    name: "Inter",
    color: "#EA580C",
    limitCents: 300000,
    personalLimitCents: null,
    closingDay: 25,
    dueDay: 5,
    isActive: true,
  };

  it("classifica status da fatura (aberta, fechada, atrasada, paga) e alertas 80%/100%", () => {
    const txs = [
      {
        id: "c1",
        creditCardId: "card-nu",
        statementMonth: "2026-12",
        type: "expense" as const,
        amountCents: 85000, // 85% do teto pessoal (1000) -> warning_80
        date: "2026-12-03",
        status: "pending" as const,
      },
    ];

    const openSummary = computeCardStatementSummary(cardNu, "2026-12", txs, {
      referenceDateIso: "2026-12-05",
    });
    expect(openSummary.statementStatus).toBe("open");
    expect(openSummary.personalAlertLevel).toBe("warning_80");
    expect(openSummary.effectiveAlertLevel).toBe("warning_80");
    expect(openSummary.usedLimitCents).toBe(85000);
    expect(openSummary.availableLimitCents).toBe(115000);

    const closedSummary = computeCardStatementSummary(cardNu, "2026-12", txs, {
      referenceDateIso: "2026-12-12",
    });
    expect(closedSummary.statementStatus).toBe("closed");

    const overdueSummary = computeCardStatementSummary(cardNu, "2026-12", txs, {
      referenceDateIso: "2026-12-20",
    });
    expect(overdueSummary.statementStatus).toBe("overdue");

    // Pagamento parcial libera limite proporcionalmente
    const partialSummary = computeCardStatementSummary(cardNu, "2026-12", txs, {
      referenceDateIso: "2026-12-12",
      statements: [
        {
          id: "st-1",
          creditCardId: "card-nu",
          statementMonth: "2026-12",
          status: "open",
          paidAmountCents: 50000,
          paidAt: "2026-12-12",
          paidAccountId: "acc-nu",
        },
      ],
    });
    expect(partialSummary.statementPaidCents).toBe(50000);
    expect(partialSummary.statementPendingCents).toBe(35000);
    expect(partialSummary.usedLimitCents).toBe(35000);
    expect(partialSummary.availableLimitCents).toBe(165000);

    // Pagamento total marca como paga e libera todo o limite da fatura
    const paidSummary = computeCardStatementSummary(cardNu, "2026-12", txs, {
      referenceDateIso: "2026-12-15",
      statements: [
        {
          id: "st-1",
          creditCardId: "card-nu",
          statementMonth: "2026-12",
          status: "paid",
          paidAmountCents: 85000,
          paidAt: "2026-12-15",
          paidAccountId: "acc-nu",
        },
      ],
    });
    expect(paidSummary.statementStatus).toBe("paid");
    expect(paidSummary.usedLimitCents).toBe(0);
    expect(paidSummary.availableLimitCents).toBe(200000);
  });

  it("simula compra parcelada e detecta estouro de teto pessoal e limite", () => {
    const sim = simulateCardPurchase({
      card: cardNu,
      amountCents: 240000, // R$ 2.400 em 2x -> excede limite total de R$ 2.000 e teto pessoal de R$ 1.000
      installments: 2,
      purchaseDateIso: "2026-12-12", // após fechamento dia 10 -> entra em 2027-01 e 2027-02
      transactions: [],
    });

    expect(sim.firstStatementMonth).toBe("2027-01");
    expect(sim.lastStatementMonth).toBe("2027-02");
    expect(sim.schedule).toEqual([
      { statementMonth: "2027-01", amountCents: 120000 },
      { statementMonth: "2027-02", amountCents: 120000 },
    ]);
    expect(sim.exceedsCardLimit).toBe(true);
    expect(sim.exceedsPersonalLimit).toBe(true);
    expect(sim.alertLevel).toBe("exceeded_100");
  });

  it("escolhe o melhor cartão do dia com mais dias até o vencimento", () => {
    // Dia 12/12:
    // - Nubank (fecha 10, vence 17): entra na fatura 2027-01 -> vence 17/01/2027 (36 dias)
    // - Inter (fecha 25, vence 05): entra na fatura 2026-12 -> vence 05/01/2027 (24 dias)
    const best = pickBestCardForToday({
      cards: [cardInter, cardNu],
      transactions: [],
      referenceDateIso: "2026-12-12",
    });

    expect(best?.card.id).toBe("card-nu");
    expect(best?.daysUntilDue).toBe(36);
  });
});

describe("Fase 2 — Onboarding de primeiro uso (#16)", () => {
  it("aparece apenas para usuários novos sem dados cadastrados", () => {
    expect(
      shouldShowFirstUseOnboarding({
        onboardingCompleted: false,
        transactionsCount: 0,
        paySchedulesCount: 0,
        accountsCount: 0,
        creditCardsCount: 0,
      }),
    ).toBe(true);

    expect(
      shouldShowFirstUseOnboarding({
        onboardingCompleted: true,
        transactionsCount: 0,
        paySchedulesCount: 0,
        accountsCount: 0,
        creditCardsCount: 0,
      }),
    ).toBe(false);

    expect(
      shouldShowFirstUseOnboarding({
        onboardingCompleted: false,
        transactionsCount: 1,
        paySchedulesCount: 0,
        accountsCount: 0,
        creditCardsCount: 0,
      }),
    ).toBe(false);
  });
});

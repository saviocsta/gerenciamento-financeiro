import { describe, expect, it } from "vitest";
import {
  filterTransactionsRespectingAccountBalanceDates,
  resolvePlanBalanceBase,
  type AccountInput,
} from "@/lib/finance/accounts";
import {
  buildBudgetTransactionsWithCardStatements,
  SUBSCRIPTION_TAG,
  type CardSummaryInput,
} from "@/lib/finance/credit-cards";
import {
  calculateMonthlyForecast,
  calculateMonthOpeningBalanceCents,
} from "@/lib/finance/forecast";
import { calculatePayCycleSummary } from "@/lib/finance/pay-cycles";

describe("Unificação de saldo entre Contas, Início, Gastos e Previsão", () => {
  const nubankAccount: AccountInput = {
    id: "acc-nubank",
    name: "Nubank",
    color: "#8B5CF6",
    initialBalanceCents: 10201, // R$ 102,01
    balanceDate: "2026-12-01",
    isActive: true,
  };

  const payDec05 = [
    {
      id: "ev-sal-q1",
      payScheduleId: null,
      referenceMonth: "2026-12",
      eventType: "salary" as const,
      label: "Salário CLT (1ª quinzena)",
      scheduledDate: "2026-12-05",
      adjustedDate: "2026-12-05",
      amountCents: 68900, // R$ 689,00
      status: "expected" as const,
    },
  ];

  it("parte de R$ 102,01 em conta com próximo pagamento em 2 dias (sem pendências -> R$ 51,00/dia)", () => {
    const balanceBase = resolvePlanBalanceBase({
      planInitialBalanceCents: 0, // plano legado zerado
      planInitialBalanceDate: "2026-12-01",
      accounts: [nubankAccount],
      transactions: [],
    });

    expect(balanceBase.usesAccounts).toBe(true);
    expect(balanceBase.inAccountsTodayCents).toBe(10201);
    expect(balanceBase.initialBalanceCents).toBe(10201);
    expect(balanceBase.initialBalanceDate).toBe("2026-12-01");

    const cycle = calculatePayCycleSummary({
      initialBalanceCents: balanceBase.initialBalanceCents,
      initialBalanceDate: balanceBase.initialBalanceDate,
      referenceDate: "2026-12-03",
      schedules: [],
      manualEvents: payDec05,
      transactions: [],
      customHolidays: [],
    });

    expect(cycle.remainingDays).toBe(2);
    expect(cycle.openingBalanceCents).toBe(10201);
    expect(cycle.remainingCents).toBe(10201);
    expect(cycle.availablePerDayCents).toBe(5100); // floor(10201 / 2) = R$ 51,00
  });

  it("desconta pendências que vencem dentro do ciclo até 05/12 e ignora contas depois de 05/12 e compras no cartão", () => {
    const nubankCard: CardSummaryInput = {
      id: "card-nu",
      name: "Nubank",
      color: "#8B5CF6",
      limitCents: 80000,
      closingDay: 25,
      dueDay: 1,
      isActive: true,
    };

    const rawTransactions = [
      {
        id: "tx-dentro-ciclo",
        accountId: nubankAccount.id,
        creditCardId: null,
        statementMonth: null,
        type: "expense" as const,
        amountCents: 4201, // R$ 42,01 vence em 04/12 (dentro do ciclo!)
        date: "2026-12-04",
        status: "pending" as const,
        notes: "",
      },
      {
        id: "tx-internet-pos-ciclo",
        accountId: nubankAccount.id,
        creditCardId: null,
        statementMonth: null,
        type: "expense" as const,
        amountCents: 10000, // R$ 100,00 vence em 10/12 (fora deste ciclo)
        date: "2026-12-10",
        status: "pending" as const,
        notes: "",
      },
      {
        id: "tx-cartao-jan",
        accountId: null,
        creditCardId: nubankCard.id,
        statementMonth: "2027-01",
        type: "expense" as const,
        amountCents: 8999, // Compra no cartão em 01/12 -> fatura vence só em 01/01/2027
        date: "2026-12-01",
        status: "pending" as const,
        notes: SUBSCRIPTION_TAG,
      },
    ];

    const balanceBase = resolvePlanBalanceBase({
      planInitialBalanceCents: 0,
      planInitialBalanceDate: "2026-12-01",
      accounts: [nubankAccount],
      transactions: rawTransactions,
    });

    const filteredTxs = filterTransactionsRespectingAccountBalanceDates(
      rawTransactions,
      [nubankAccount],
    );

    const { budgetTransactions } = buildBudgetTransactionsWithCardStatements({
      cards: [nubankCard],
      transactions: filteredTxs,
      referenceDateIso: "2026-12-03",
    });

    const cycle = calculatePayCycleSummary({
      initialBalanceCents: balanceBase.initialBalanceCents,
      initialBalanceDate: balanceBase.initialBalanceDate,
      referenceDate: "2026-12-03",
      schedules: [],
      manualEvents: payDec05,
      transactions: budgetTransactions,
      customHolidays: [],
    });

    // R$ 102,01 - R$ 42,01 = R$ 60,00 -> R$ 30,00 por dia nos 2 dias restantes
    expect(balanceBase.inAccountsTodayCents).toBe(10201);
    expect(cycle.remainingDays).toBe(2);
    expect(cycle.openingBalanceCents).toBe(10201);
    expect(cycle.totalOutflowsCents).toBe(4201);
    expect(cycle.remainingCents).toBe(6000);
    expect(cycle.availablePerDayCents).toBe(3000);
  });

  it("respeita balanceDate individual de cada conta sem contar lançamentos antigos duas vezes", () => {
    const contaA: AccountInput = {
      id: "acc-a",
      name: "Nubank",
      color: "#8B5CF6",
      initialBalanceCents: 10201,
      balanceDate: "2026-12-01",
      isActive: true,
    };
    const contaB: AccountInput = {
      id: "acc-b",
      name: "Carteira",
      color: "#16A34A",
      initialBalanceCents: 5000, // R$ 50,00 a partir de 03/12
      balanceDate: "2026-12-03",
      isActive: true,
    };

    const rawTxs = [
      {
        id: "tx-antigo-b",
        accountId: contaB.id,
        type: "expense" as const,
        amountCents: 2000, // 02/12 < balanceDate de contaB (03/12) -> já embutido nos R$ 50,00!
        date: "2026-12-02",
        status: "paid" as const,
      },
    ];

    const balanceBase = resolvePlanBalanceBase({
      planInitialBalanceCents: 0,
      planInitialBalanceDate: "2026-12-01",
      accounts: [contaA, contaB],
      transactions: rawTxs,
    });

    const filtered = filterTransactionsRespectingAccountBalanceDates(rawTxs, [
      contaA,
      contaB,
    ]);

    expect(balanceBase.inAccountsTodayCents).toBe(15201);
    expect(balanceBase.initialBalanceCents).toBe(15201);
    expect(filtered).toHaveLength(0);
  });

  it("mantém o mesmo saldo em Gastos (abertura do mês) e Previsão (fechamento de dez/26)", () => {
    const txs = [
      {
        id: "tx-internet",
        type: "expense" as const,
        amountCents: 10000,
        date: "2026-12-10",
        status: "pending" as const,
      },
    ];

    const gastosOpeningDec = calculateMonthOpeningBalanceCents({
      targetMonth: "2026-12",
      initialBalanceCents: 10201,
      initialBalanceDate: "2026-12-01",
      schedules: [],
      manualEvents: payDec05,
      transactions: txs,
      todayIso: "2026-12-03",
    });

    // Em Gastos (dez/26): abertura = R$ 102,01; saldo acumulado do mês = 102,01 + 689,00 - 100,00 = 691,01
    expect(gastosOpeningDec).toBe(10201);
    const gastosClosingDec = gastosOpeningDec + 68900 - 10000;

    // Em Previsão (dez/26): deve fechar exatamente no mesmo centavo (69101)
    const forecast = calculateMonthlyForecast({
      initialBalanceCents: 10201,
      initialBalanceDate: "2026-12-01",
      startMonth: "2026-12",
      endMonth: "2026-12",
      schedules: [],
      manualEvents: payDec05,
      transactions: txs,
      todayIso: "2026-12-03",
    });

    expect(forecast.months[0]?.openingBalanceCents).toBe(10201);
    expect(forecast.months[0]?.closingBalanceCents).toBe(gastosClosingDec);
    expect(forecast.months[0]?.closingBalanceCents).toBe(69101);
  });
});

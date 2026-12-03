import { describe, expect, it } from "vitest";
import {
  buildBudgetTransactionsWithCardStatements,
  buildCardStatementBills,
  computeStatementMonth,
  DEFAULT_CLOSING_DAY_INCLUDES_PURCHASE,
  formatStatementEntryLabel,
  getStatementDates,
  INCLUDED_IN_STATEMENT_TAG,
  isCardPurchaseTx,
  MANUAL_STATEMENT_TAG,
  SUBSCRIPTION_TAG,
  type CardSummaryInput,
} from "@/lib/finance/credit-cards";
import { calculatePayCycleSummary } from "@/lib/finance/pay-cycles";

describe("Regras de compras no cartão, fechamento dia 25 e vencimento dia 1", () => {
  const nubank: CardSummaryInput = {
    id: "card-nubank",
    name: "Nubank",
    color: "#8B5CF6",
    limitCents: 80000,
    closingDay: 25,
    dueDay: 1,
    isActive: true,
  };

  it("classifica compras antes, no dia do fechamento (25) e no dia seguinte (26) com vencimento dia 1", () => {
    expect(DEFAULT_CLOSING_DAY_INCLUDES_PURCHASE).toBe(true);

    // 01/12/2026: fecha 25/12, vence 01/01/2027 -> jan/27
    expect(computeStatementMonth("2026-12-01", 25, 1)).toBe("2027-01");
    // 24/12/2026 (véspera do fechamento): ainda entra em jan/27
    expect(computeStatementMonth("2026-12-24", 25, 1)).toBe("2027-01");
    // 25/12/2026 (dia exato do fechamento): regra padrão inclui na fatura que fecha hoje -> jan/27
    expect(computeStatementMonth("2026-12-25", 25, 1)).toBe("2027-01");
    // 26/12/2026 (dia seguinte ao fechamento): entra na próxima fatura -> fev/27
    expect(computeStatementMonth("2026-12-26", 25, 1)).toBe("2027-02");

    // Virada de novembro -> dezembro/janeiro
    expect(computeStatementMonth("2026-11-25", 25, 1)).toBe("2026-12");
    expect(computeStatementMonth("2026-11-26", 25, 1)).toBe("2027-01");
  });

  it("permite configurar a regra do dia exato de fechamento (closingDayIncludesPurchase = false)", () => {
    // No dia 25/12 com regra exclusiva (day < closingDay), já vai para fev/27
    expect(
      computeStatementMonth("2026-12-25", 25, 1, {
        closingDayIncludesPurchase: false,
      }),
    ).toBe("2027-02");

    // No dia 24/12 continua em jan/27
    expect(
      computeStatementMonth("2026-12-24", 25, 1, {
        closingDayIncludesPurchase: false,
      }),
    ).toBe("2027-01");

    // No dia 26/12 vai para fev/27 nos dois modos
    expect(
      computeStatementMonth("2026-12-26", 25, 1, {
        closingDayIncludesPurchase: false,
      }),
    ).toBe("2027-02");
  });

  it("gera datas reais e texto claro de entrada na fatura (fecha 25/12 · vence 01/01)", () => {
    expect(getStatementDates("2027-01", 25, 1)).toEqual({
      closingDateIso: "2026-12-25",
      dueDateIso: "2027-01-01",
    });

    expect(formatStatementEntryLabel("2027-01", 25, 1)).toBe(
      "Entra na fatura de jan/27 · fecha 25/12 · vence 01/01",
    );
    expect(formatStatementEntryLabel("2027-02", 25, 1)).toBe(
      "Entra na fatura de fev/27 · fecha 25/01 · vence 01/02",
    );
  });

  it("distingue compras no cartão de contas comuns, faturas manuais e pagamentos de fatura", () => {
    expect(
      isCardPurchaseTx({
        creditCardId: nubank.id,
        type: "expense",
        notes: "",
      }),
    ).toBe(true);

    expect(
      isCardPurchaseTx({
        creditCardId: nubank.id,
        type: "expense",
        notes: SUBSCRIPTION_TAG,
      }),
    ).toBe(true);

    expect(
      isCardPurchaseTx({
        creditCardId: nubank.id,
        type: "expense",
        notes: MANUAL_STATEMENT_TAG,
      }),
    ).toBe(false);

    expect(
      isCardPurchaseTx({
        creditCardId: nubank.id,
        type: "expense",
        statementPaymentId: "stmt-1",
        notes: "",
      }),
    ).toBe(false);

    expect(
      isCardPurchaseTx({
        creditCardId: null,
        type: "expense",
        notes: "",
      }),
    ).toBe(false);
  });

  it("exclui compras avulsas do Disponível por dia e usa a fatura consolidada no vencimento real", () => {
    const transactions = [
      {
        id: "tx-academia",
        creditCardId: nubank.id,
        statementMonth: "2027-01",
        type: "expense" as const,
        amountCents: 7000, // R$ 70,00
        date: "2026-12-01",
        status: "pending" as const,
        notes: SUBSCRIPTION_TAG,
      },
      {
        id: "tx-nucel",
        creditCardId: nubank.id,
        statementMonth: "2027-01",
        type: "expense" as const,
        amountCents: 4500, // R$ 45,00
        date: "2026-12-01",
        status: "pending" as const,
        notes: SUBSCRIPTION_TAG,
      },
      {
        id: "tx-ja-incluida",
        creditCardId: nubank.id,
        statementMonth: "2027-01",
        type: "expense" as const,
        amountCents: 3000, // R$ 30,00 - não deve somar duas vezes
        date: "2026-12-02",
        status: "pending" as const,
        notes: INCLUDED_IN_STATEMENT_TAG,
      },
      {
        id: "tx-internet",
        creditCardId: null,
        statementMonth: null,
        type: "expense" as const,
        amountCents: 10000, // R$ 100,00 conta fora do cartão no dia 03/12
        date: "2026-12-03",
        status: "pending" as const,
        notes: "",
      },
    ];

    const bills = buildCardStatementBills({
      cards: [nubank],
      transactions,
      referenceDateIso: "2026-12-02",
    });

    expect(bills).toHaveLength(1);
    expect(bills[0]).toMatchObject({
      cardId: nubank.id,
      statementMonth: "2027-01",
      closingDateIso: "2026-12-25",
      dueDateIso: "2027-01-01",
      totalCents: 11500, // R$ 70 + R$ 45 (sem duplicar R$ 30 marcada como já incluída)
      pendingCents: 11500,
      status: "pending",
    });

    const { budgetTransactions } = buildBudgetTransactionsWithCardStatements({
      cards: [nubank],
      transactions,
      referenceDateIso: "2026-12-02",
    });

    // No ciclo de 01/12/2026 até o pagamento de 20/12/2026, só entra a conta fora do cartão (R$ 100).
    // A fatura consolidada vence em 01/01/2027, portanto NÃO reduz o disponível do ciclo de dezembro antes do dia 20!
    const cycleDec = calculatePayCycleSummary({
      initialBalanceCents: 100000, // R$ 1.000,00
      initialBalanceDate: "2026-12-01",
      referenceDate: "2026-12-02",
      schedules: [],
      manualEvents: [
        {
          id: "ev-dec-20",
          payScheduleId: null,
          referenceMonth: "2026-12",
          eventType: "salary",
          label: "Adiantamento",
          scheduledDate: "2026-12-20",
          adjustedDate: "2026-12-20",
          amountCents: 100000,
          status: "expected",
        },
      ],
      transactions: budgetTransactions,
      customHolidays: [],
    });

    expect(cycleDec.totalOutflowsCents).toBe(10000);
    expect(cycleDec.remainingCents).toBe(90000);

    // Já no ciclo que inclui 01/01/2027 (20/12/2026 até 05/01/2027), a fatura de R$ 115,00 entra na data 01/01/2027!
    const cycleJan = calculatePayCycleSummary({
      initialBalanceCents: 100000,
      initialBalanceDate: "2026-12-01",
      referenceDate: "2026-12-21",
      schedules: [],
      manualEvents: [
        {
          id: "ev-dec-20",
          payScheduleId: null,
          referenceMonth: "2026-12",
          eventType: "salary",
          label: "Adiantamento",
          scheduledDate: "2026-12-20",
          adjustedDate: "2026-12-20",
          amountCents: 100000,
          status: "received",
        },
        {
          id: "ev-jan-05",
          payScheduleId: null,
          referenceMonth: "2027-01",
          eventType: "salary",
          label: "Salário",
          scheduledDate: "2027-01-05",
          adjustedDate: "2027-01-05",
          amountCents: 200000,
          status: "expected",
        },
      ],
      transactions: budgetTransactions,
      customHolidays: [],
    });

    expect(cycleJan.totalOutflowsCents).toBe(11500);
  });

  it("marca fatura como paga sem contagem dupla quando paga via credit_card_statements", () => {
    const { budgetTransactions, statementBills } =
      buildBudgetTransactionsWithCardStatements({
        cards: [nubank],
        transactions: [
          {
            id: "tx-academia",
            creditCardId: nubank.id,
            statementMonth: "2027-01",
            type: "expense",
            amountCents: 7000,
            date: "2026-12-01",
            status: "paid",
            notes: SUBSCRIPTION_TAG,
          },
          {
            id: "tx-pgto-fatura",
            creditCardId: null,
            statementMonth: "2027-01",
            statementPaymentId: "stmt-1",
            type: "expense",
            amountCents: 7000,
            date: "2027-01-01",
            status: "paid",
            isNeutralTransferOrCardPayment: true,
            notes: "Pagamento fatura Nubank",
          },
        ],
        statements: [
          {
            id: "stmt-1",
            creditCardId: nubank.id,
            statementMonth: "2027-01",
            status: "paid",
            paidAmountCents: 7000,
            paidAt: "2027-01-01T12:00:00Z",
            paidAccountId: null,
          },
        ],
        referenceDateIso: "2027-01-02",
      });

    expect(statementBills).toHaveLength(1);
    expect(statementBills[0]?.status).toBe("paid");
    expect(statementBills[0]?.pendingCents).toBe(0);

    // Soma de despesas não-neutras no orçamento = exatamente R$ 70,00 (sem duplicidade)
    const nonNeutralOutflows = budgetTransactions
      .filter((t) => t.type === "expense" && !t.isNeutralTransferOrCardPayment)
      .reduce((acc, t) => acc + t.amountCents, 0);
    expect(nonNeutralOutflows).toBe(7000);
  });
});

import { describe, expect, it } from "vitest";
import { isNeutralForBudgetTotals } from "@/lib/finance/accounts";
import { buildMonthlyCalendarModel } from "@/lib/finance/calendar";
import {
  buildBudgetTransactionsWithCardStatements,
  CARD_CREDIT_TAG,
  computeCardStatementSummary,
  SUBSCRIPTION_TAG,
  type CardSummaryInput,
} from "@/lib/finance/credit-cards";
import {
  parseQuickEntryText,
  type QuickEntryContext,
} from "@/lib/finance/quick-entry-parser";

describe("Lançamento rápido por texto natural", () => {
  const ctx: QuickEntryContext = {
    todayIso: "2026-12-03",
    categories: [
      { id: "cat-alim", name: "Alimentação", kind: "expense" },
      { id: "cat-moradia", name: "Moradia", kind: "expense" },
      { id: "cat-saude", name: "Saúde", kind: "expense" },
      { id: "cat-ass", name: "Assinaturas", kind: "expense" },
      { id: "cat-transp", name: "Transporte", kind: "expense" },
    ],
    creditCards: [
      { id: "card-nu", name: "Nubank" },
      { id: "card-pp", name: "Pic pay" },
    ],
    accounts: [
      { id: "acc-inter", name: "Inter" },
      { id: "acc-nu", name: "Nubank Conta" },
    ],
  };

  it("entende compra no cartão com valor, cartão e categoria", () => {
    const res = parseQuickEntryText("Mercado 87,50 no Nubank", ctx);
    expect(res.type).toBe("expense");
    expect(res.amountCents).toBe(8750);
    expect(res.description).toBe("Mercado");
    expect(res.paymentMethod).toBe("credit");
    expect(res.creditCardId).toBe("card-nu");
    expect(res.categoryId).toBe("cat-alim");
    expect(res.status).toBe("pending");
    expect(res.date).toBe("2026-12-03");
  });

  it("entende assinatura mensal com dia fixo de renovação e categoria Assinaturas", () => {
    const res = parseQuickEntryText(
      "Netflix 39,90 assinatura todo dia 15 no Nubank",
      ctx,
    );
    expect(res.type).toBe("expense");
    expect(res.amountCents).toBe(3990);
    expect(res.description).toBe("Netflix");
    expect(res.isSubscription).toBe(true);
    expect(res.subscriptionBillingDay).toBe(15);
    expect(res.date).toBe("2026-12-15");
    expect(res.categoryId).toBe("cat-ass");
    expect(res.creditCardId).toBe("card-nu");
    expect(res.installmentsCount).toBeNull();
  });

  it("entende entrada via Pix com data relativa (ontem)", () => {
    const res = parseQuickEntryText("Pix recebido 250 freela ontem", ctx);
    expect(res.type).toBe("income");
    expect(res.amountCents).toBe(25000);
    expect(res.date).toBe("2026-12-02");
    expect(res.paymentMethod).toBe("pix");
    expect(res.status).toBe("paid");
    expect(res.description.toLowerCase()).toContain("freela");
  });

  it("não confunde dia do mês com valor monetário", () => {
    const res = parseQuickEntryText("Aluguel 1200 dia 10 pix", ctx);
    expect(res.type).toBe("expense");
    expect(res.amountCents).toBe(120000);
    expect(res.date).toBe("2026-12-10");
    expect(res.paymentMethod).toBe("pix");
    expect(res.categoryId).toBe("cat-moradia");
    expect(res.status).toBe("pending"); // data futura
  });

  it("entende Pix no crédito com match flexível no nome do cartão (PicPay -> Pic pay)", () => {
    const res = parseQuickEntryText(
      "Pix no crédito 150 farmácia no PicPay",
      ctx,
    );
    expect(res.paymentMethod).toBe("pix_credit");
    expect(res.creditCardId).toBe("card-pp");
    expect(res.amountCents).toBe(15000);
    expect(res.categoryId).toBe("cat-saude");
  });

  it("entende reserva como tipo Guardado (savings)", () => {
    const res = parseQuickEntryText("Guardei 300 na reserva", ctx);
    expect(res.type).toBe("savings");
    expect(res.amountCents).toBe(30000);
  });
});

describe("Calendário financeiro mensal", () => {
  it("calcula saldo projetado dia a dia com salários, contas e faturas sem descontar compras no dia da compra", () => {
    const nubank: CardSummaryInput = {
      id: "card-nu",
      name: "Nubank",
      color: "#8B5CF6",
      limitCents: 80000,
      closingDay: 25,
      dueDay: 1,
      isActive: true,
    };

    const rawTxs = [
      {
        id: "tx-card-compra",
        type: "expense" as const,
        description: "Academia",
        amountCents: 7000,
        date: "2026-12-02",
        status: "pending" as const,
        categoryId: null,
        creditCardId: nubank.id,
        statementPaymentId: null,
        transferGroupId: null,
        isCltPayrollLoan: false,
        notes: SUBSCRIPTION_TAG,
      },
      {
        id: "tx-internet",
        type: "expense" as const,
        description: "Internet",
        amountCents: 10000,
        date: "2026-12-10",
        status: "pending" as const,
        categoryId: null,
        creditCardId: null,
        statementPaymentId: null,
        transferGroupId: null,
        isCltPayrollLoan: false,
        notes: "",
      },
    ];

    const { statementBills } = buildBudgetTransactionsWithCardStatements({
      cards: [nubank],
      transactions: rawTxs.map((t) => ({
        id: t.id,
        creditCardId: t.creditCardId,
        statementMonth: t.creditCardId ? "2027-01" : null,
        type: t.type,
        amountCents: t.amountCents,
        date: t.date,
        status: t.status,
        statementPaymentId: t.statementPaymentId,
        notes: t.notes,
      })),
      referenceDateIso: "2026-12-03",
    });

    const calendar = buildMonthlyCalendarModel({
      month: "2026-12",
      todayIso: "2026-12-03",
      openingBalanceCents: 50000, // R$ 500,00
      transactions: rawTxs,
      automaticIncomeEvents: [
        {
          id: "sal-1",
          label: "Salário",
          adjustedDate: "2026-12-05",
          amountCents: 200000, // + R$ 2.000,00
          eventType: "salary",
        },
      ],
      statementBills,
      registeredCardIds: new Set([nubank.id]),
    });

    expect(calendar.days).toHaveLength(31);

    // Dia 02/12: compra no cartão aparece no dia como card_info + assinatura, mas NÃO desconta do saldo do dia
    const day2 = calendar.days.find((d) => d.dateIso === "2026-12-02")!;
    expect(day2.hasSubscription).toBe(true);
    expect(day2.cardPurchasesCents).toBe(7000);
    expect(day2.outflowCents).toBe(0);
    expect(day2.endOfDayBalanceCents).toBe(50000);

    // Dia 05/12: entra salário -> saldo vai para R$ 2.500,00
    const day5 = calendar.days.find((d) => d.dateIso === "2026-12-05")!;
    expect(day5.hasIncome).toBe(true);
    expect(day5.endOfDayBalanceCents).toBe(250000);

    // Dia 10/12: sai internet R$ 100,00 -> saldo vai para R$ 2.400,00
    const day10 = calendar.days.find((d) => d.dateIso === "2026-12-10")!;
    expect(day10.hasOutflow).toBe(true);
    expect(day10.endOfDayBalanceCents).toBe(240000);
  });
});

describe("Estorno / Crédito direto na fatura do cartão", () => {
  const nubank: CardSummaryInput = {
    id: "card-nu",
    name: "Nubank",
    color: "#8B5CF6",
    limitCents: 80000,
    closingDay: 25,
    dueDay: 1,
    isActive: true,
  };

  it("abate o total da fatura, libera limite e permanece neutro nos totais globais", () => {
    const txs = [
      {
        id: "tx-1",
        creditCardId: nubank.id,
        statementMonth: "2027-01",
        type: "expense" as const,
        amountCents: 15000, // R$ 150,00
        date: "2026-12-02",
        status: "pending" as const,
        notes: "",
      },
      {
        id: "tx-estorno",
        creditCardId: nubank.id,
        statementMonth: "2027-01",
        type: "income" as const,
        amountCents: 5000, // Estorno R$ 50,00
        date: "2026-12-03",
        status: "paid" as const,
        notes: CARD_CREDIT_TAG,
      },
    ];

    expect(isNeutralForBudgetTotals({ notes: CARD_CREDIT_TAG })).toBe(true);

    const summary = computeCardStatementSummary(nubank, "2027-01", txs, {
      referenceDateIso: "2026-12-03",
    });

    expect(summary.statementTotalCents).toBe(10000); // R$ 150 - R$ 50 = R$ 100
    expect(summary.statementPendingCents).toBe(10000);
    expect(summary.usedLimitCents).toBe(10000);
    expect(summary.availableLimitCents).toBe(70000); // R$ 800 - R$ 100
  });
});

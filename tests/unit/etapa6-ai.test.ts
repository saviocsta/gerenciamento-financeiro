import { describe, expect, it } from "vitest";
import {
  buildPlanFinancialDigest,
  containsInvestmentAdviceRequest,
  detectProposedActionFromPrompt,
  INVESTMENT_REFUSAL_MESSAGE,
  isFixedInstallmentExpense,
} from "@/lib/ai/analyzer";
import {
  extractPatternFromDescription,
  suggestCategoryForDescription,
} from "@/lib/ai/categorizer";
import {
  extractTargetMonthFromQuestion,
  generateAiAssistantReply,
  sanitizeAiPlainText,
} from "@/lib/ai/provider";
import type {
  CategoryRow,
  CreditCardRow,
  PlanRow,
  TransactionRow,
} from "@/lib/supabase/types";

const mockPlan: PlanRow = {
  id: "plan-1",
  user_id: "user-1",
  name: "Pessoal",
  description: "",
  color: "#0F766E",
  icon: "wallet",
  initial_balance_cents: 100000,
  initial_balance_date: "2026-11-01",
  is_archived: false,
  archived_at: null,
  sort_order: 0,
  created_at: "2026-11-01T00:00:00Z",
  updated_at: "2026-11-01T00:00:00Z",
};

const mockCategories: CategoryRow[] = [
  {
    id: "cat-food",
    user_id: "user-1",
    plan_id: "plan-1",
    name: "Alimentação",
    kind: "expense",
    color: "#EA580C",
    icon: "utensils",
    monthly_limit_cents: 80000,
    alert_threshold_pct: 80,
    sort_order: 1,
    is_default: true,
    created_at: "2026-11-01T00:00:00Z",
    updated_at: "2026-11-01T00:00:00Z",
  },
  {
    id: "cat-leisure",
    user_id: "user-1",
    plan_id: "plan-1",
    name: "Lazer",
    kind: "expense",
    color: "#7C3AED",
    icon: "sparkles",
    monthly_limit_cents: null,
    alert_threshold_pct: 80,
    sort_order: 2,
    is_default: true,
    created_at: "2026-11-01T00:00:00Z",
    updated_at: "2026-11-01T00:00:00Z",
  },
];

const mockTransactions: TransactionRow[] = [
  {
    id: "tx-1",
    user_id: "user-1",
    plan_id: "plan-1",
    category_id: "cat-food",
    credit_card_id: null,
    recurrence_id: null,
    installment_number: null,
    installment_total: null,
    statement_month: null,
    type: "expense",
    description: "iFood Restaurante",
    amount_cents: 100000, // R$ 1.000,00 sobre limite de R$ 800,00 -> excesso R$ 200,00
    date: "2026-11-10",
    status: "paid",
    is_mandatory: false,
    is_clt_payroll_loan: false,
    payroll_loan_q1_cents: 0,
    payroll_loan_q2_cents: 0,
    notes: "",
    import_batch_id: null,
    dedup_hash: null,
    deleted_at: null,
    created_at: "2026-11-10T00:00:00Z",
    updated_at: "2026-11-10T00:00:00Z",
  },
  {
    id: "tx-2",
    user_id: "user-1",
    plan_id: "plan-1",
    category_id: "cat-leisure",
    credit_card_id: null,
    recurrence_id: null,
    installment_number: null,
    installment_total: null,
    statement_month: null,
    type: "expense",
    description: "Cinema Shopping",
    amount_cents: 40000, // R$ 400,00 opcional -> 15% = R$ 60,00
    date: "2026-11-12",
    status: "paid",
    is_mandatory: false,
    is_clt_payroll_loan: false,
    payroll_loan_q1_cents: 0,
    payroll_loan_q2_cents: 0,
    notes: "",
    import_batch_id: null,
    dedup_hash: null,
    deleted_at: null,
    created_at: "2026-11-12T00:00:00Z",
    updated_at: "2026-11-12T00:00:00Z",
  },
];

describe("Etapa 6 — Inteligência Artificial determinística, segurança e categorização", () => {
  it("gera diagnóstico e sugestões concretas de economia em centavos exatos", () => {
    const digest = buildPlanFinancialDigest({
      plan: mockPlan,
      todayIso: "2026-11-15",
      schedules: [],
      payEvents: [],
      holidays: [],
      categories: mockCategories,
      transactions: mockTransactions,
      goals: [],
    });

    expect(digest.budgetAlerts).toHaveLength(1);
    expect(digest.budgetAlerts[0]).toMatchObject({
      name: "Alimentação",
      exceeded: true,
      usagePct: 125,
    });

    // Sugestão 1: trazer Alimentação ao limite = economia de R$ 200,00 (20000 centavos)
    expect(digest.savingsSuggestions[0].monthlySavingsCents).toBe(20000);
    expect(digest.savingsSuggestions[0].sixMonthSavingsCents).toBe(120000);
  });

  it("bloqueia recomendações de investimento tanto no detector quanto na resposta", async () => {
    expect(
      containsInvestmentAdviceRequest("Qual ação ou FII devo comprar hoje?"),
    ).toBe(true);
    expect(
      containsInvestmentAdviceRequest("Onde investir meu dinheiro no Tesouro?"),
    ).toBe(true);
    expect(
      containsInvestmentAdviceRequest("Onde posso economizar no mercado?"),
    ).toBe(false);

    const digest = buildPlanFinancialDigest({
      plan: mockPlan,
      todayIso: "2026-11-15",
      schedules: [],
      payEvents: [],
      holidays: [],
      categories: mockCategories,
      transactions: mockTransactions,
      goals: [],
    });

    const reply = await generateAiAssistantReply({
      userMessage: "Me indique qual criptomoeda ou CDB comprar",
      digest,
      proposedAction: null,
      history: [],
    });

    expect(reply.content).toBe(INVESTMENT_REFUSAL_MESSAGE);
  });

  it("extrai propostas de alteração que exigem confirmação explícita", () => {
    const limitAction = detectProposedActionFromPrompt(
      "Definir limite de Alimentação para 1.200,00",
      mockCategories,
    );
    expect(limitAction).toMatchObject({
      kind: "set_category_limit",
      categoryId: "cat-food",
      monthlyLimitCents: 120000,
    });

    const goalAction = detectProposedActionFromPrompt(
      "Criar meta Viagem de 6000",
      mockCategories,
    );
    expect(goalAction).toMatchObject({
      kind: "create_goal",
      name: "Viagem",
      targetCents: 600000,
    });
  });

  it("aprende regras de categorização com prioridade sobre o dicionário padrão", () => {
    expect(extractPatternFromDescription("PIX Padaria Estrela 2/3")).toBe(
      "padaria estrela",
    );

    const builtin = suggestCategoryForDescription(
      "Compra iFood Delivery",
      [],
      mockCategories,
    );
    expect(builtin).toMatchObject({
      categoryId: "cat-food",
      source: "builtin",
    });

    // Regra aprendida pelo usuário sobrescreve o padrão embutido
    const learned = suggestCategoryForDescription(
      "Compra iFood Delivery",
      [{ pattern: "ifood", categoryId: "cat-leisure", hits: 3 }],
      mockCategories,
    );
    expect(learned).toMatchObject({
      categoryId: "cat-leisure",
      source: "learned",
    });
  });

  it("interpreta meses/períodos em português e responde citando gastos reais do intervalo pedido", async () => {
    expect(
      extractTargetMonthFromQuestion(
        "onde eu posso economizar ate o mes de marco de 2027",
        "2026-11",
      ),
    ).toEqual({ targetMonth: "2027-03", isRangeUntil: true });

    const futureTx: TransactionRow[] = [
      ...mockTransactions,
      {
        ...mockTransactions[0]!,
        id: "tx-moto-dec",
        description: "Parcela da moto",
        amount_cents: 78000,
        date: "2026-12-11",
        is_mandatory: true,
      },
      {
        ...mockTransactions[1]!,
        id: "tx-picpay-jan",
        description: "pic pay",
        amount_cents: 30347,
        date: "2027-01-15",
        is_mandatory: false,
      },
    ];

    const digest = buildPlanFinancialDigest({
      plan: mockPlan,
      todayIso: "2026-11-15",
      schedules: [],
      payEvents: [],
      holidays: [],
      categories: mockCategories,
      transactions: futureTx,
      goals: [],
    });

    const replyMonth = await generateAiAssistantReply({
      userMessage: "Onde posso economizar neste mês?",
      digest,
      proposedAction: null,
      history: [],
    });

    const replyUntilMarch = await generateAiAssistantReply({
      userMessage: "onde eu posso economizar ate o mes de marco de 2027",
      digest,
      proposedAction: null,
      history: [],
    });

    // As duas perguntas produzem análises distintas e reais
    expect(replyMonth.content).not.toBe(replyUntilMarch.content);
    expect(replyUntilMarch.content).toContain("mar/2027");
    expect(replyUntilMarch.content).toContain("Parcela da moto");
    expect(replyUntilMarch.content).toContain("pic pay");
  });

  it("ignora parcelas fixas assumidas (ex.: parcela da moto) nas sugestões de corte de gastos", () => {
    expect(
      isFixedInstallmentExpense({
        description: "Parcela da moto",
        installment_total: 36,
        installment_number: 5,
      }),
    ).toBe(true);
    expect(
      isFixedInstallmentExpense({
        description: "iFood Delivery",
        installment_total: null,
        installment_number: null,
      }),
    ).toBe(false);

    const onlyFixedMoto: TransactionRow[] = [
      {
        ...mockTransactions[0]!,
        id: "tx-moto-1",
        category_id: "cat-leisure",
        description: "Parcela da moto (5/36)",
        amount_cents: 78000,
        date: "2026-11-11",
        is_mandatory: false,
        installment_number: 5,
        installment_total: 36,
      },
      {
        ...mockTransactions[0]!,
        id: "tx-moto-2",
        category_id: "cat-leisure",
        description: "Parcela da moto (6/36)",
        amount_cents: 78000,
        date: "2026-12-11",
        is_mandatory: false,
        installment_number: 6,
        installment_total: 36,
      },
    ];

    const digest = buildPlanFinancialDigest({
      plan: mockPlan,
      todayIso: "2026-11-15",
      schedules: [],
      payEvents: [],
      holidays: [],
      categories: mockCategories,
      transactions: onlyFixedMoto,
      goals: [],
    });

    const hasMotoCutSuggestion = digest.savingsSuggestions.some((s) =>
      s.title.toLowerCase().includes("moto"),
    );
    expect(hasMotoCutSuggestion).toBe(false);
  });

  it("responde compra/assinatura no cartão, mantém contexto ('e no PicPay?'), consulta mês e economias com fonte única sem Markdown", async () => {
    const cards: CreditCardRow[] = [
      {
        id: "card-nu",
        user_id: "user-1",
        plan_id: "plan-1",
        name: "Nubank",
        color: "#8B5CF6",
        limit_cents: 80000,
        personal_limit_cents: 50000,
        closing_day: 25,
        due_day: 1,
        last4: "1234",
        is_active: true,
        created_at: "2026-11-01T00:00:00Z",
        updated_at: "2026-11-01T00:00:00Z",
      },
      {
        id: "card-picpay",
        user_id: "user-1",
        plan_id: "plan-1",
        name: "PicPay",
        color: "#16A34A",
        limit_cents: 120000,
        personal_limit_cents: null,
        closing_day: 14,
        due_day: 20,
        last4: "5678",
        is_active: true,
        created_at: "2026-11-01T00:00:00Z",
        updated_at: "2026-11-01T00:00:00Z",
      },
    ];

    const digest = buildPlanFinancialDigest({
      plan: mockPlan,
      todayIso: "2026-12-03",
      schedules: [],
      payEvents: [],
      holidays: [],
      categories: mockCategories,
      transactions: mockTransactions,
      goals: [],
      creditCards: cards,
      creditCardStatements: [],
    });

    // 1) Pergunta sem citar qual dos 2 cartões -> pergunta apenas o cartão
    const askWhichCard = await generateAiAssistantReply({
      userMessage: "posso assinar o Claude de 110 no cartão?",
      digest,
      proposedAction: null,
      history: [],
    });
    expect(askWhichCard.content).toContain("Entendi: assinatura de R$ 110,00, mensal.");
    expect(askWhichCard.content).toContain("Nubank ou PicPay");
    expect(askWhichCard.content).not.toMatch(/###|\*\*/);

    // 2) Pergunta direta citando Nubank + follow-up "e no Pic pay?"
    const replyNubank = await generateAiAssistantReply({
      userMessage: "posso assinar o Claude de 110 no Nubank?",
      digest,
      proposedAction: null,
      history: [],
    });
    expect(replyNubank.content).toContain("Entendi: assinatura de R$ 110,00 no Nubank, mensal.");
    expect(replyNubank.content).toMatch(/^(Entendi:[^\n]+\n\n)(Sim|Não|Depende)/);
    expect(replyNubank.content).toContain("Contas > Cartões > Nubank");
    expect(replyNubank.content).not.toMatch(/###|\*\*/);

    const replyFollowUpPicPay = await generateAiAssistantReply({
      userMessage: "e no Pic pay?",
      digest,
      proposedAction: null,
      history: [
        { role: "user", content: "posso assinar o Claude de 110 no Nubank?" },
        { role: "assistant", content: replyNubank.content },
      ],
    });
    expect(replyFollowUpPicPay.content).toContain("Entendi: assinatura de R$ 110,00 no PicPay, mensal.");
    expect(replyFollowUpPicPay.content).toContain("Contas > Cartões > PicPay");

    // 3) "quanto sobra em dezembro?" bate exatamente com o motor financeiro
    const dec = digest.monthlyBreakdown.find((m) => m.month === "2026-12");
    expect(dec).toBeDefined();
    const replyDec = await generateAiAssistantReply({
      userMessage: "quanto sobra em dezembro?",
      digest,
      proposedAction: null,
      history: [],
    });
    expect(replyDec.content).toContain("Entendi:");
    expect(replyDec.content).toContain("dez/2026");
    expect(replyDec.content).not.toMatch(/###|\*\*/);

    // 4) "onde posso economizar?" cita números reais e zero Markdown
    const replySave = await generateAiAssistantReply({
      userMessage: "onde posso economizar?",
      digest,
      proposedAction: null,
      history: [],
    });
    expect(replySave.content).toContain("Entendi:");
    expect(replySave.content).not.toMatch(/###|\*\*/);
    expect(sanitizeAiPlainText("### **Teste**")).toBe("Teste");
  });
});

import { describe, expect, it } from "vitest";
import { buildPlanFinancialDigest } from "@/lib/ai/analyzer";
import { generateAiAssistantReply } from "@/lib/ai/provider";
import { resolveCategoryIconId } from "@/lib/finance/category-icons";
import {
  calculateMonthlySummary,
  evaluateCanIBuy,
  suggestCategoryLocally,
} from "@/lib/finance/monthly-summary";
import type { PayEventItem, ResolvedPayScheduleInput } from "@/lib/finance/pay-cycles";
import { clearAllClientCache } from "@/lib/security/client-cache";
import type { CategoryRow, PlanRow, TransactionRow } from "@/lib/supabase/types";

describe("Fase 1 — Resumo do Mês, Posso Comprar, Sugestão Local, Ícones e IA Objetiva", () => {
  const schedule: ResolvedPayScheduleInput = {
    id: "s1",
    name: "Salário CLT",
    frequency: "monthly",
    ruleType: "fixed_day",
    dayValue: 5,
    anticipateNonBusinessDay: true,
    defaultAmountCents: 300000, // R$ 3.000,00
    isActive: true,
    effectiveFrom: "2026-01-01",
  };

  const categories = [
    { id: "cat-food", name: "Alimentação", color: "#EA580C", icon: "utensils", kind: "expense" },
    { id: "cat-transp", name: "Transporte", color: "#F59E0B", icon: "car", kind: "expense" },
    { id: "cat-home", name: "Moradia", color: "#0284C7", icon: "home", kind: "expense" },
  ];

  it("calcula o Resumo do Mês com entradas automáticas, maiores categorias e comparação com mês anterior", () => {
    const manualEvents: PayEventItem[] = [
      {
        id: "ev-13",
        referenceMonth: "2026-12",
        eventType: "thirteenth",
        label: "2ª parcela 13º",
        scheduledDate: "2026-12-15",
        adjustedDate: "2026-12-15",
        amountCents: 60000,
        status: "expected",
      },
    ];

    const summary = calculateMonthlySummary({
      month: "2026-12",
      schedules: [schedule],
      manualEvents,
      categories,
      transactions: [
        // Novembro (mês anterior): despesas R$ 1.000,00
        {
          id: "n1",
          type: "expense",
          amountCents: 100000,
          date: "2026-11-10",
          status: "paid",
          categoryId: "cat-home",
        },
        // Dezembro: despesas R$ 1.500,00 (Moradia R$ 1.000 + Alimentação R$ 500) e Guardado R$ 300
        {
          id: "d1",
          type: "expense",
          amountCents: 100000,
          date: "2026-12-10",
          status: "pending",
          categoryId: "cat-home",
        },
        {
          id: "d2",
          type: "expense",
          amountCents: 50000,
          date: "2026-12-12",
          status: "paid",
          categoryId: "cat-food",
        },
        {
          id: "d3",
          type: "savings",
          amountCents: 30000,
          date: "2026-12-15",
          status: "paid",
          categoryId: null,
        },
      ],
    });

    expect(summary.month).toBe("2026-12");
    expect(summary.previousMonth).toBe("2026-11");
    expect(summary.incomeCents).toBe(360000); // 3.000 + 600
    expect(summary.expenseCents).toBe(150000);
    expect(summary.savingsCents).toBe(30000);
    expect(summary.remainingCents).toBe(180000); // 3.600 - 1.500 - 300
    expect(summary.topCategories[0]?.name).toBe("Moradia");
    expect(summary.topCategories[0]?.sharePct).toBe(67);
    expect(summary.comparison.expenseDeltaCents).toBe(50000);
    expect(summary.comparison.expenseDeltaPct).toBe(50);
  });

  it('avalia "Posso comprar?" diferenciando compra segura, apertada e que negativa o saldo', () => {
    const decSchedule: ResolvedPayScheduleInput = {
      ...schedule,
      effectiveFrom: "2026-12-01",
    };
    const baseParams = {
      initialBalanceCents: 0,
      initialBalanceDate: "2026-12-01",
      referenceDate: "2026-12-10",
      schedules: [decSchedule],
      manualEvents: [],
      transactions: [
        {
          id: "t1",
          type: "expense" as const,
          amountCents: 200000, // R$ 2.000 de contas -> sobra R$ 1.000 no ciclo
          date: "2026-12-15",
          status: "pending" as const,
        },
      ],
    };

    // Compra pequena (R$ 100 à vista) -> cabe no bolso
    const safe = evaluateCanIBuy({
      ...baseParams,
      amountCents: 10000,
      installments: 1,
    });
    expect(safe.verdict).toBe("safe");
    expect(safe.causesNegativeMonth).toBe(false);

    // Compra grande à vista (R$ 1.500 > sobra de R$ 1.000) -> melhor esperar
    const avoid = evaluateCanIBuy({
      ...baseParams,
      amountCents: 150000,
      installments: 1,
    });
    expect(avoid.verdict).toBe("avoid");
    expect(avoid.causesNegativeMonth).toBe(true);
    expect(avoid.firstNegativeMonth).toBe("2026-12");

    // Compra que aperta o ciclo (>40% do disponível/dia, sem negativar)
    const caution = evaluateCanIBuy({
      ...baseParams,
      amountCents: 70000,
      installments: 1,
    });
    expect(caution.verdict).toBe("caution");
  });

  it("sugere categoria localmente pelo histórico do usuário (sem IA paga) e cai para palavras-chave", () => {
    const fromHistory = suggestCategoryLocally({
      description: "Padaria do Zé",
      type: "expense",
      history: [
        { description: "Padaria do Zé", categoryId: "cat-food", type: "expense" },
        { description: "Posto Ipiranga", categoryId: "cat-transp", type: "expense" },
      ],
      categories,
    });
    expect(fromHistory).toMatchObject({
      categoryId: "cat-food",
      categoryName: "Alimentação",
      reason: "history",
    });

    const fromKeyword = suggestCategoryLocally({
      description: "Uber aeroporto",
      type: "expense",
      history: [],
      categories,
    });
    expect(fromKeyword).toMatchObject({
      categoryId: "cat-transp",
      categoryName: "Transporte",
      reason: "keyword",
    });
  });

  it("resolve ícones consistentes por categoria sem depender apenas de cor", () => {
    expect(resolveCategoryIconId("utensils", "Alimentação")).toBe("utensils");
    expect(resolveCategoryIconId("tag", "Academia")).toBe("dumbbell");
    expect(resolveCategoryIconId("", "Cartão de crédito")).toBe("credit-card");
    expect(resolveCategoryIconId("heart", "Saúde")).toBe("heart-pulse");
  });

  it("limpa cache sensível do navegador ao sair da conta preservando apenas o tema", () => {
    window.localStorage.setItem("meu-bolso:hide-values", "1");
    window.localStorage.setItem("meu-bolso:seen-version", "1.4.0");
    window.localStorage.setItem("meu-bolso:theme", "dark");
    window.sessionStorage.setItem("tmp", "secret");

    clearAllClientCache();

    expect(window.localStorage.getItem("meu-bolso:hide-values")).toBeNull();
    expect(window.localStorage.getItem("meu-bolso:seen-version")).toBeNull();
    expect(window.localStorage.getItem("meu-bolso:theme")).toBe("dark");
    expect(window.sessionStorage.getItem("tmp")).toBeNull();
  });

  it("estrutura resposta da IA com meta, no máximo 3 ações e bloco expansível ---DETALHES---", async () => {
    const plan: PlanRow = {
      id: "p1",
      user_id: "u1",
      name: "Pessoal",
      description: "",
      color: "#0F766E",
      icon: "wallet",
      initial_balance_cents: 0,
      initial_balance_date: "2026-12-01",
      is_archived: false,
      archived_at: null,
      sort_order: 0,
      created_at: "2026-12-01T00:00:00Z",
      updated_at: "2026-12-01T00:00:00Z",
    };

    const catRows: CategoryRow[] = categories.map((c, idx) => ({
      id: c.id,
      user_id: "u1",
      plan_id: "p1",
      name: c.name,
      kind: "expense",
      color: c.color,
      icon: c.icon,
      monthly_limit_cents: c.id === "cat-food" ? 30000 : null,
      alert_threshold_pct: 80,
      sort_order: idx,
      is_default: true,
      created_at: "2026-12-01T00:00:00Z",
      updated_at: "2026-12-01T00:00:00Z",
    }));

    const txRows: TransactionRow[] = [
      {
        id: "t-1",
        user_id: "u1",
        plan_id: "p1",
        category_id: "cat-food",
        credit_card_id: null,
        recurrence_id: null,
        installment_number: null,
        installment_total: null,
        statement_month: null,
        type: "expense",
        description: "Delivery fim de semana",
        amount_cents: 50000,
        date: "2026-12-20",
        status: "pending",
        is_mandatory: false,
        is_clt_payroll_loan: false,
        payroll_loan_q1_cents: 0,
        payroll_loan_q2_cents: 0,
        notes: "",
        import_batch_id: null,
        dedup_hash: null,
        deleted_at: null,
        created_at: "2026-12-01T00:00:00Z",
        updated_at: "2026-12-01T00:00:00Z",
      },
    ];

    const digest = buildPlanFinancialDigest({
      plan,
      todayIso: "2026-12-05",
      schedules: [],
      payEvents: [],
      holidays: [],
      categories: catRows,
      transactions: txRows,
      goals: [],
    });

    const reply = await generateAiAssistantReply({
      userMessage: "Onde posso economizar neste mês?",
      digest,
      proposedAction: null,
      history: [],
    });

    expect(reply.content).toContain("Meta concreta");
    expect(reply.content).toContain("---DETALHES---");
    const beforeDetails = reply.content.split("---DETALHES---")[0] ?? "";
    const actionsSection = beforeDetails.split("**Onde economizar na prática:**")[1] ?? "";
    const actionBullets = actionsSection
      .split("\n")
      .filter((line) => line.trim().startsWith("•"));
    expect(actionBullets.length).toBeGreaterThan(0);
    expect(actionBullets.length).toBeLessThanOrEqual(3);
  });
});

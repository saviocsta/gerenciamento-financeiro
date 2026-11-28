import { describe, expect, it } from "vitest";
import {
  buildDuplicatePlanName,
  comparePlans,
  resolveActivePlan,
} from "@/lib/finance/plans";
import type { PlanRow } from "@/lib/supabase/types";
import {
  createPlanSchema,
  deletePlanSchema,
  updatePlanSchema,
} from "@/lib/validators/plans";

function makePlan(overrides: Partial<PlanRow> = {}): PlanRow {
  return {
    id: "11111111-1111-4111-8111-111111111111",
    user_id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
    name: "Pessoal",
    description: "Orçamento mensal",
    color: "#0F766E",
    icon: "wallet",
    initial_balance_cents: 100000,
    initial_balance_date: "2026-11-01",
    is_archived: false,
    archived_at: null,
    sort_order: 0,
    created_at: "2026-11-01T12:00:00Z",
    updated_at: "2026-11-01T12:00:00Z",
    ...overrides,
  };
}

describe("finance/plans.ts", () => {
  it("gera nomes únicos de cópia em pt-BR respeitando o limite de 80 caracteres", () => {
    expect(buildDuplicatePlanName("Pessoal", ["Pessoal"])).toBe(
      "Pessoal (cópia)",
    );
    expect(
      buildDuplicatePlanName("Pessoal", ["Pessoal", "Pessoal (cópia)"]),
    ).toBe("Pessoal (cópia 2)");
    expect(
      buildDuplicatePlanName("Pessoal (cópia)", [
        "Pessoal",
        "Pessoal (cópia)",
        "Pessoal (cópia 2)",
      ]),
    ).toBe("Pessoal (cópia 3)");

    const longName = "A".repeat(80);
    const duplicateLong = buildDuplicatePlanName(longName, [longName]);
    expect(duplicateLong.length).toBeLessThanOrEqual(80);
    expect(duplicateLong.endsWith(" (cópia)")).toBe(true);
  });

  it("resolve corretamente o planejamento ativo ignorando arquivados", () => {
    const p1 = makePlan({ id: "11111111-1111-4111-8111-111111111111", is_archived: true });
    const p2 = makePlan({ id: "22222222-2222-4222-8222-222222222222", name: "Casa" });
    const p3 = makePlan({ id: "33333333-3333-4333-8333-333333333333", name: "Viagem" });

    expect(resolveActivePlan([p1, p2, p3], p3.id)?.id).toBe(p3.id);
    // Se o preferido estiver arquivado, escolhe o primeiro ativo
    expect(resolveActivePlan([p1, p2, p3], p1.id)?.id).toBe(p2.id);
    // Se todos estiverem arquivados, retorna null
    expect(resolveActivePlan([p1], p1.id)).toBeNull();
  });

  it("compara dois planejamentos em centavos inteiros com diferença exata", () => {
    const planA = makePlan({
      name: "Pessoal",
      initial_balance_cents: 250050,
      initial_balance_date: "2026-11-01",
    });
    const planB = makePlan({
      id: "22222222-2222-4222-8222-222222222222",
      name: "Viagem",
      initial_balance_cents: -50025,
      initial_balance_date: "2026-11-11",
    });

    const result = comparePlans(planA, planB);
    expect(result.initialBalanceDiffCents).toBe(300075);
    expect(result.absoluteDiffCents).toBe(300075);
    expect(result.higherInitialBalance).toBe("A");
    expect(result.daysBetweenInitialDates).toBe(10);
    expect(result.bothActive).toBe(true);

    const equal = comparePlans(planA, { ...planB, initial_balance_cents: 250050 });
    expect(equal.initialBalanceDiffCents).toBe(0);
    expect(equal.higherInitialBalance).toBe("equal");
  });
});

describe("validators/plans.ts", () => {
  it("converte saldo inicial BRL em centavos inteiros na criação", () => {
    const parsed = createPlanSchema.safeParse({
      name: "Casa 2027",
      description: "Contas da casa",
      color: "#1D4ED8",
      icon: "home",
      initialBalanceCents: "3.450,75",
      initialBalanceDate: "2026-11-28",
    });
    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect(parsed.data.initialBalanceCents).toBe(345075);
    }
  });

  it("aceita saldo inicial negativo e rejeita formato inválido", () => {
    const negative = createPlanSchema.safeParse({
      name: "Reorganização",
      color: "#B91C1C",
      icon: "target",
      initialBalanceCents: "-1.200,50",
      initialBalanceDate: "2026-11-28",
    });
    expect(negative.success).toBe(true);
    if (negative.success) {
      expect(negative.data.initialBalanceCents).toBe(-120050);
    }

    const invalid = createPlanSchema.safeParse({
      name: "Teste",
      color: "verde",
      icon: "wallet",
      initialBalanceCents: "10,999",
      initialBalanceDate: "28/11/2026",
    });
    expect(invalid.success).toBe(false);
  });

  it("valida updatePlanSchema e deletePlanSchema", () => {
    expect(
      updatePlanSchema.safeParse({
        planId: "11111111-1111-4111-8111-111111111111",
        name: "Renomeado",
        description: "",
        color: "#0F766E",
        icon: "piggy-bank",
        initialBalanceCents: "0,00",
        initialBalanceDate: "2026-11-28",
      }).success,
    ).toBe(true);

    expect(
      deletePlanSchema.safeParse({
        planId: "11111111-1111-4111-8111-111111111111",
        confirmationName: "Renomeado",
      }).success,
    ).toBe(true);
  });
});

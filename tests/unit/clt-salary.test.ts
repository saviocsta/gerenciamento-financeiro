import { describe, expect, it } from "vitest";
import {
  calculateCltNetSalary,
  calculateInssCltCents,
  calculateIrrfCltCents,
} from "@/lib/finance/clt-salary";
import { buildEffectivePayEvents } from "@/lib/finance/pay-cycles";

describe("Calculadora CLT (Salário Bruto -> Descontos -> Líquido)", () => {
  it("calcula INSS progressivo CLT corretamente e respeita o teto", () => {
    // Salário mínimo R$ 1.518,00 -> 7,5% = R$ 113,85
    expect(calculateInssCltCents(151800)).toBe(11385);
    // Acima do teto (R$ 12.000,00) paga exatamente o teto do INSS (R$ 951,62)
    expect(calculateInssCltCents(1200000)).toBe(calculateInssCltCents(815741));
    expect(calculateInssCltCents(815741)).toBeGreaterThan(90000);
  });

  it("aplica isenção de IRRF e escolhe o menor imposto (simplificado vs legal)", () => {
    const inss3000 = calculateInssCltCents(300000);
    const irrf3000 = calculateIrrfCltCents(300000, inss3000, 0);
    // R$ 3.000,00 - R$ 607,20 (simplificado) = R$ 2.392,80 -> isento!
    expect(irrf3000.irrfCents).toBe(0);

    const inss5000 = calculateInssCltCents(500000);
    const irrf5000 = calculateIrrfCltCents(500000, inss5000, 0);
    expect(irrf5000.irrfCents).toBeGreaterThan(0);
  });

  it("calcula descontos opcionais da empresa e empréstimo CLT dividido na 1ª e 2ª quinzena", () => {
    const breakdown = calculateCltNetSalary({
      grossSalaryCents: 400000, // R$ 4.000,00
      isClt: true,
      dependentsCount: 0,
      companyDiscounts: [
        { label: "Vale-Transporte", amountCents: 24000 },
        { label: "Plano de saúde", amountCents: 15000 },
      ],
      hasCltLoan: true,
      frequency: "biweekly",
      cltLoanQ1Cents: 10000, // R$ 100,00 na 1ª quinzena
      cltLoanQ2Cents: 9300, // R$ 93,00 na 2ª quinzena
      q1AdvancePct: 40,
    });

    expect(breakdown.companyDiscountsTotalCents).toBe(39000);
    expect(breakdown.cltLoanTotalCents).toBe(19300);
    expect(breakdown.netMonthlyCents).toBe(
      400000 -
        breakdown.inssCents -
        breakdown.irrfCents -
        39000 -
        19300,
    );
    // Soma exata das duas quinzenas = líquido mensal
    expect((breakdown.q1NetCents ?? 0) + (breakdown.q2NetCents ?? 0)).toBe(
      breakdown.netMonthlyCents,
    );
    // 1ª quinzena = 40% de 4000 (1600) - 100 de empréstimo Q1 = R$ 1.500,00
    expect(breakdown.q1NetCents).toBe(150000);
  });

  it("para de descontar empréstimo CLT automaticamente após o mês final do prazo", () => {
    const events = buildEffectivePayEvents(
      [
        {
          id: "sched-1",
          name: "Salário CLT",
          frequency: "biweekly",
          ruleType: "fixed_day",
          dayValue: 5,
          secondDayValue: 20,
          customDays: [],
          countSaturday: false,
          anticipateNonBusinessDay: false,
          postponeIfSaturday: false,
          defaultAmountCents: 300000,
          q1NetCents: 140000,
          q2NetCents: 160000,
          cltLoanEndMonth: "2026-12",
          cltLoanTotalCents: 20000,
          cltLoanQ1Cents: 10000,
          cltLoanQ2Cents: 10000,
          isActive: true,
          effectiveFrom: "2026-01-01",
          effectiveTo: null,
        },
      ],
      [],
      [
        { year: 2026, month: 12 },
        { year: 2027, month: 1 },
      ],
    );

    const decEvents = events.filter((e) => e.referenceMonth === "2026-12");
    const janEvents = events.filter((e) => e.referenceMonth === "2027-01");

    // Dez/2026 ainda desconta o empréstimo (1400 + 1600 = 3000)
    expect(decEvents.map((e) => e.amountCents)).toEqual([140000, 160000]);
    // Jan/2027 empréstimo acabou -> devolve +100 em cada quinzena (1500 + 1700 = 3200)
    expect(janEvents.map((e) => e.amountCents)).toEqual([150000, 170000]);
  });
});

import { describe, expect, it } from "vitest";
import {
  calculateCltNetSalary,
  calculateInssCltCents,
  calculateIrrfCltCents,
  computeSalaryAdjustmentItem,
} from "@/lib/finance/clt-salary";
import { buildEffectivePayEvents } from "@/lib/finance/pay-cycles";
import { payScheduleSchema } from "@/lib/validators/etapa3";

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

  it("suporta múltiplos empréstimos CLT com mês de início futuro (ex.: janeiro) e términos distintos", () => {
    const loans = [
      {
        id: "loan-atual",
        label: "Empréstimo Atual",
        totalCents: 19300,
        q1Cents: 0,
        q2Cents: 19300,
        startMonth: null,
        endMonth: "2027-03",
      },
      {
        id: "loan-janeiro",
        label: "Empréstimo Janeiro",
        totalCents: 25000,
        q1Cents: 10000,
        q2Cents: 15000,
        startMonth: "2027-01",
        endMonth: "2027-06",
      },
    ];

    // Salvo em Dez/2026: apenas loan-atual está ativo (R$ 193,00)
    const breakdownDec = calculateCltNetSalary({
      grossSalaryCents: 400000,
      isClt: true,
      dependentsCount: 0,
      hasCltLoan: true,
      cltLoans: loans,
      referenceMonth: "2026-12",
      frequency: "biweekly",
      q1AdvancePct: 40,
    });

    expect(breakdownDec.cltLoanTotalCents).toBe(19300);
    expect(breakdownDec.cltLoanQ1Cents).toBe(0);
    expect(breakdownDec.cltLoanQ2Cents).toBe(19300);

    const baseNet = breakdownDec.netBeforeLoansCents;

    const events = buildEffectivePayEvents(
      [
        {
          id: "sched-multi",
          name: "Salário CLT",
          frequency: "biweekly",
          ruleType: "fixed_day",
          dayValue: 5,
          secondDayValue: 20,
          customDays: [],
          countSaturday: false,
          anticipateNonBusinessDay: false,
          postponeIfSaturday: false,
          defaultAmountCents: breakdownDec.netMonthlyCents,
          q1NetCents: breakdownDec.q1NetCents,
          q2NetCents: breakdownDec.q2NetCents,
          cltLoanTotalCents: breakdownDec.cltLoanTotalCents,
          cltLoanQ1Cents: breakdownDec.cltLoanQ1Cents,
          cltLoanQ2Cents: breakdownDec.cltLoanQ2Cents,
          cltLoans: loans,
          isActive: true,
          effectiveFrom: "2026-01-01",
          effectiveTo: null,
        },
      ],
      [],
      [
        { year: 2026, month: 12 },
        { year: 2027, month: 1 },
        { year: 2027, month: 4 },
        { year: 2027, month: 7 },
      ],
    );

    const sumMonth = (ym: string) =>
      events
        .filter((e) => e.referenceMonth === ym)
        .reduce((acc, e) => acc + e.amountCents, 0);

    // Dez/2026: só desconta Empréstimo Atual (-193)
    expect(sumMonth("2026-12")).toBe(baseNet - 19300);

    // Jan/2027: desconta Atual (-193) + Janeiro (-250) = -443; Q1 perde -100
    expect(sumMonth("2027-01")).toBe(baseNet - 44300);
    const janQ1 = events.find(
      (e) => e.referenceMonth === "2027-01" && e.label.includes("1ª"),
    );
    expect(janQ1?.amountCents).toBe((breakdownDec.q1NetCents ?? 0) - 10000);

    // Abr/2027: Empréstimo Atual terminou em Mar/2027 -> só desconta Janeiro (-250)
    expect(sumMonth("2027-04")).toBe(baseNet - 25000);

    // Jul/2027: ambos terminaram -> salário líquido integral sem empréstimos
    expect(sumMonth("2027-07")).toBe(baseNet);
  });

  it("não desconta antes do mês de início quando o único empréstimo começa em janeiro", () => {
    const loans = [
      {
        id: "loan-jan",
        label: "Consignado Janeiro",
        totalCents: 30000,
        q1Cents: 0,
        q2Cents: 30000,
        startMonth: "2027-01",
        endMonth: "2027-03",
      },
    ];

    const breakdownNov = calculateCltNetSalary({
      grossSalaryCents: 300000,
      isClt: true,
      hasCltLoan: true,
      cltLoans: loans,
      referenceMonth: "2026-11",
      frequency: "monthly",
    });

    expect(breakdownNov.cltLoanTotalCents).toBe(0);
    expect(breakdownNov.netMonthlyCents).toBe(breakdownNov.netBeforeLoansCents);

    const events = buildEffectivePayEvents(
      [
        {
          id: "sched-jan-only",
          name: "Salário",
          frequency: "monthly",
          ruleType: "fixed_day",
          dayValue: 5,
          secondDayValue: null,
          customDays: [],
          countSaturday: false,
          anticipateNonBusinessDay: false,
          postponeIfSaturday: false,
          defaultAmountCents: breakdownNov.netMonthlyCents,
          cltLoanTotalCents: breakdownNov.cltLoanTotalCents,
          cltLoans: loans,
          isActive: true,
          effectiveFrom: "2026-01-01",
          effectiveTo: null,
        },
      ],
      [],
      [
        { year: 2026, month: 12 },
        { year: 2027, month: 1 },
        { year: 2027, month: 4 },
      ],
    );

    const byMonth = (ym: string) =>
      events.find((e) => e.referenceMonth === ym)?.amountCents;

    expect(byMonth("2026-12")).toBe(breakdownNov.netBeforeLoansCents);
    expect(byMonth("2027-01")).toBe(breakdownNov.netBeforeLoansCents - 30000);
    expect(byMonth("2027-04")).toBe(breakdownNov.netBeforeLoansCents);
  });

  it("aplica aumento de salário a partir de um mês específico mantendo empréstimos ativos", () => {
    const loan = {
      id: "loan-1",
      label: "Empréstimo 1",
      totalCents: 20000,
      q1Cents: 0,
      q2Cents: 20000,
      startMonth: null,
      endMonth: "2027-04",
    };

    const initialCalc = calculateCltNetSalary({
      grossSalaryCents: 300000, // R$ 3.000,00
      isClt: true,
      hasCltLoan: true,
      cltLoans: [loan],
      referenceMonth: "2027-01",
      frequency: "monthly",
    });

    const raiseMarch = computeSalaryAdjustmentItem({
      id: "adj-mar",
      label: "Aumento anual",
      effectiveMonth: "2027-03",
      grossSalaryCents: 400000, // sobe para R$ 4.000,00 bruto em Mar/2027
      isClt: true,
      frequency: "monthly",
    });

    expect(raiseMarch.netBeforeLoansCents).toBeGreaterThan(
      initialCalc.netBeforeLoansCents,
    );

    const events = buildEffectivePayEvents(
      [
        {
          id: "sched-raise",
          name: "Salário CLT",
          frequency: "monthly",
          ruleType: "fixed_day",
          dayValue: 5,
          secondDayValue: null,
          customDays: [],
          countSaturday: false,
          anticipateNonBusinessDay: false,
          postponeIfSaturday: false,
          defaultAmountCents: initialCalc.netMonthlyCents,
          cltLoanTotalCents: initialCalc.cltLoanTotalCents,
          cltLoans: [loan],
          salaryAdjustments: [raiseMarch],
          isActive: true,
          effectiveFrom: "2026-01-01",
          effectiveTo: null,
        },
      ],
      [],
      [
        { year: 2027, month: 2 },
        { year: 2027, month: 3 },
        { year: 2027, month: 5 },
      ],
    );

    const byMonth = (ym: string) =>
      events.find((e) => e.referenceMonth === ym)?.amountCents;

    // Fev/2027: ainda salário antigo com empréstimo
    expect(byMonth("2027-02")).toBe(initialCalc.netBeforeLoansCents - 20000);
    // Mar/2027: aumento entra em vigor, mas empréstimo ainda ativo até Abr/2027
    expect(byMonth("2027-03")).toBe(raiseMarch.netBeforeLoansCents - 20000);
    // Mai/2027: aumento em vigor e empréstimo encerrado -> novo líquido integral
    expect(byMonth("2027-05")).toBe(raiseMarch.netBeforeLoansCents);
  });

  it("zera salário no mês seguinte às férias quando há evento no_salary gerado", () => {
    const events = buildEffectivePayEvents(
      [
        {
          id: "sched-ferias",
          name: "Salário CLT",
          frequency: "monthly",
          ruleType: "fixed_day",
          dayValue: 5,
          secondDayValue: null,
          customDays: [],
          countSaturday: false,
          anticipateNonBusinessDay: false,
          postponeIfSaturday: false,
          defaultAmountCents: 280000,
          isActive: true,
          effectiveFrom: "2026-01-01",
          effectiveTo: null,
        },
      ],
      [
        {
          id: "ev-vac",
          payScheduleId: "sched-ferias",
          referenceMonth: "2026-12",
          eventType: "vacation",
          label: "Férias anuais",
          scheduledDate: "2026-12-20",
          adjustedDate: "2026-12-20",
          amountCents: 373333,
          status: "expected",
        },
        {
          id: "ev-nosal",
          payScheduleId: "sched-ferias",
          referenceMonth: "2027-01",
          eventType: "no_salary",
          label: "Sem salário (férias recebidas em 12/2026)",
          scheduledDate: "2027-01-01",
          adjustedDate: "2027-01-01",
          amountCents: 0,
          status: "expected",
        },
      ],
      [
        { year: 2026, month: 12 },
        { year: 2027, month: 1 },
        { year: 2027, month: 2 },
      ],
    );

    const monthTotal = (ym: string) =>
      events
        .filter((e) => e.referenceMonth === ym)
        .reduce((acc, e) => acc + e.amountCents, 0);

    // Dez/2026: recebe salário + férias
    expect(monthTotal("2026-12")).toBe(280000 + 373333);
    // Jan/2027: mês seguinte às férias -> salário zerado
    expect(monthTotal("2027-01")).toBe(0);
    // Fev/2027: salário normal volta automaticamente
    expect(monthTotal("2027-02")).toBe(280000);
  });

  it("permite informar valor exato (em centavos) na 1ª quinzena e joga o restante na 2ª", () => {
    const breakdown = calculateCltNetSalary({
      grossSalaryCents: 189693, // R$ 1.896,93
      isClt: false,
      companyDiscounts: [{ label: "Desconto empresa", amountCents: 15640 }],
      hasCltLoan: true,
      frequency: "biweekly",
      cltLoanQ1Cents: 17297,
      cltLoanQ2Cents: 0,
      q1AdvancePct: 40,
      q1AdvanceFixedCents: 70000, // R$ 700,00 exatos base na 1ª quinzena
    });

    // Líquido mensal = 189693 - 15640 - 17297 = 156756 (R$ 1.567,56)
    expect(breakdown.netMonthlyCents).toBe(156756);
    // 1ª quinzena líquida = 70000 - 17297 = 52703 (R$ 527,03)
    expect(breakdown.q1NetCents).toBe(52703);
    // 2ª quinzena líquida = 156756 - 52703 = 104053 (R$ 1.040,53)
    expect(breakdown.q2NetCents).toBe(104053);
    expect((breakdown.q1NetCents ?? 0) + (breakdown.q2NetCents ?? 0)).toBe(
      breakdown.netMonthlyCents,
    );

    // Sem empréstimo na Q1: 1ª quinzena recebe exatamente os R$ 700,00 informados
    const semEmprestimo = calculateCltNetSalary({
      grossSalaryCents: 189693,
      isClt: false,
      companyDiscounts: [{ label: "Desconto empresa", amountCents: 15640 }],
      frequency: "biweekly",
      q1AdvanceFixedCents: 70000,
    });
    expect(semEmprestimo.q1NetCents).toBe(70000);
    expect(semEmprestimo.q2NetCents).toBe(189693 - 15640 - 70000);
  });

  it("limita o valor exato da 1ª quinzena ao líquido mensal e preserva em aumentos salariais", () => {
    const capped = calculateCltNetSalary({
      grossSalaryCents: 200000,
      isClt: false,
      frequency: "biweekly",
      q1AdvanceFixedCents: 250000, // acima do líquido
    });
    expect(capped.q1NetCents).toBe(200000);
    expect(capped.q2NetCents).toBe(0);

    const adj = computeSalaryAdjustmentItem({
      id: "adj-fixed-q1",
      label: "Reajuste",
      effectiveMonth: "2027-02",
      grossSalaryCents: 300000,
      isClt: false,
      frequency: "biweekly",
      q1AdvanceFixedCents: 95000,
    });
    expect(adj.q1NetBeforeLoansCents).toBe(95000);
    expect(adj.q2NetBeforeLoansCents).toBe(205000);
  });

  it("valida q1AdvanceMode e q1AdvanceFixedCents no schema de pagamento", () => {
    const ok = payScheduleSchema.safeParse({
      planId: "00000000-0000-4000-8000-000000000001",
      name: "Salário CLT",
      frequency: "biweekly",
      ruleType: "nth_business_day",
      dayValue: "5",
      secondDayValue: "20",
      defaultAmountCents: "1.567,56",
      grossAmountCents: "1.896,93",
      q1AdvanceMode: "fixed",
      q1AdvanceFixedCents: "750,50",
      effectiveFrom: "2026-11-29",
    });
    expect(ok.success).toBe(true);
    if (ok.success) {
      expect(ok.data.q1AdvanceMode).toBe("fixed");
      expect(ok.data.q1AdvanceFixedCents).toBe(75050);
    }

    const bad = payScheduleSchema.safeParse({
      planId: "00000000-0000-4000-8000-000000000001",
      name: "Salário CLT",
      frequency: "biweekly",
      ruleType: "nth_business_day",
      dayValue: "5",
      secondDayValue: "20",
      defaultAmountCents: "1.567,56",
      grossAmountCents: "1.896,93",
      q1AdvanceMode: "fixed",
      q1AdvanceFixedCents: "-50,00",
      effectiveFrom: "2026-11-29",
    });
    expect(bad.success).toBe(false);
  });

  it("não distorce o salário base futuro quando 2 empréstimos CLT somados ultrapassam o líquido mensal", () => {
    const loans = [
      {
        id: "loan-1",
        label: "Empréstimo 1",
        totalCents: 100000,
        q1Cents: 50000,
        q2Cents: 50000,
        startMonth: null,
        endMonth: "2026-12",
      },
      {
        id: "loan-2",
        label: "Empréstimo 2",
        totalCents: 100000,
        q1Cents: 50000,
        q2Cents: 50000,
        startMonth: null,
        endMonth: "2027-02",
      },
    ];

    // Bruto 1896,93 - descontos 156,40 = 1740,53 antes de empréstimos
    // Em 12/2026: 2 empréstimos somam R$ 2.000,00 (> R$ 1.740,53) -> líquido clampado em 0
    const events = buildEffectivePayEvents(
      [
        {
          id: "sched-2loans",
          name: "Salário",
          frequency: "monthly",
          ruleType: "fixed_day",
          dayValue: 5,
          secondDayValue: null,
          customDays: [],
          countSaturday: false,
          anticipateNonBusinessDay: false,
          postponeIfSaturday: false,
          defaultAmountCents: 0,
          netBeforeLoansCents: 174053,
          cltLoanTotalCents: 200000,
          cltLoans: loans,
          isActive: true,
          effectiveFrom: "2026-01-01",
          effectiveTo: null,
        },
      ],
      [],
      [
        { year: 2026, month: 12 },
        { year: 2027, month: 1 },
        { year: 2027, month: 3 },
      ],
    );

    const byMonth = (ym: string) =>
      events.find((e) => e.referenceMonth === ym)?.amountCents;

    // Dez/2026: ambos ativos -> 0
    expect(byMonth("2026-12")).toBe(0);
    // Jan/2027: só Empréstimo 2 ativo -> 174053 - 100000 = 74053 (não 100000!)
    expect(byMonth("2027-01")).toBe(74053);
    // Mar/2027: ambos terminaram -> exatamente 174053 (não 200000!)
    expect(byMonth("2027-03")).toBe(174053);
  });
});

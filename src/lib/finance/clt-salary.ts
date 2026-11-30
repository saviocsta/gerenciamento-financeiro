/**
 * Calculadora determinística de salário CLT (Brasil) em centavos inteiros.
 * - Calcula INSS progressivo oficial (faixas progressivas + teto).
 * - Calcula IRRF oficial comparando deduções legais (INSS + dependentes) vs
 *   desconto simplificado mensal da Receita Federal, aplicando o menor imposto.
 * - Suporta descontos opcionais da empresa (VT, VR, plano de saúde, outros)
 *   e múltiplos empréstimos consignados CLT (mensais ou divididos em 1ª e 2ª quinzena),
 *   cada um com mês de início (ex.: começa em janeiro) e mês de término opcionais.
 */

import { assertSafeCents, sumCents, type Cents } from "./money";

export interface CompanyDiscountItem {
  label: string;
  amountCents: Cents;
}

export interface CltLoanItem {
  id: string;
  label: string;
  /** Desconto total mensal (em quinzenal equivale a q1Cents + q2Cents) */
  totalCents: Cents;
  /** Desconto na 1ª quinzena (quando frequency === "biweekly") */
  q1Cents: Cents;
  /** Desconto na 2ª quinzena (quando frequency === "biweekly") */
  q2Cents: Cents;
  /** Mês/ano (AAAA-MM) em que começa a cobrar; null = já cobra imediatamente */
  startMonth: string | null;
  /** Mês/ano (AAAA-MM) em que termina; null = sem prazo final definido */
  endMonth: string | null;
}

export interface SalaryAdjustmentItem {
  id: string;
  label: string;
  /** Mês/ano (AAAA-MM) a partir do qual o novo salário entra em vigor permanentemente */
  effectiveMonth: string;
  /** Novo salário bruto (se CLT) ou novo salário líquido (se não CLT) */
  grossSalaryCents: Cents;
  /** Salário líquido mensal antes de empréstimos CLT */
  netBeforeLoansCents: Cents;
  /** 1ª quinzena antes de empréstimos CLT (quando frequency === "biweekly") */
  q1NetBeforeLoansCents: Cents | null;
  /** 2ª quinzena antes de empréstimos CLT (quando frequency === "biweekly") */
  q2NetBeforeLoansCents: Cents | null;
}

export interface CltSalaryInput {
  grossSalaryCents: Cents;
  isClt: boolean;
  dependentsCount?: number;
  companyDiscounts?: readonly CompanyDiscountItem[];
  hasCltLoan?: boolean;
  /** Lista de empréstimos CLT consignados (preferencial; substitui campos únicos legados) */
  cltLoans?: readonly CltLoanItem[];
  /** Mês de referência AAAA-MM para filtrar quais empréstimos estão ativos no cálculo */
  referenceMonth?: string | null;
  cltLoanTotalCents?: Cents;
  frequency?: "monthly" | "biweekly" | "weekly" | "custom";
  cltLoanQ1Cents?: Cents;
  cltLoanQ2Cents?: Cents;
  /** Porcentagem de adiantamento na 1ª quinzena (padrão CLT: 40% do bruto, ou 50% se preferir) */
  q1AdvancePct?: number;
  /** Valor exato (em centavos) do adiantamento base na 1ª quinzena; quando definido, tem prioridade sobre q1AdvancePct */
  q1AdvanceFixedCents?: Cents | null;
}

export interface CltSalaryBreakdown {
  grossSalaryCents: Cents;
  inssCents: Cents;
  irrfCents: Cents;
  irrfUsedSimplified: boolean;
  companyDiscountsTotalCents: Cents;
  /** Líquido mensal após INSS, IRRF e descontos da empresa, antes de empréstimos CLT */
  netBeforeLoansCents: Cents;
  cltLoanTotalCents: Cents;
  cltLoanQ1Cents: Cents;
  cltLoanQ2Cents: Cents;
  totalDiscountsCents: Cents;
  netMonthlyCents: Cents;
  /** Valores líquidos por quinzena quando frequency === "biweekly" */
  q1NetCents: Cents | null;
  q2NetCents: Cents | null;
}

const YM_REGEX = /^\d{4}-\d{2}$/;

/**
 * Verifica se um empréstimo CLT está ativo no mês de referência (AAAA-MM).
 */
export function isCltLoanActiveInMonth(
  loan: Pick<CltLoanItem, "startMonth" | "endMonth">,
  refMonth: string | null | undefined,
): boolean {
  if (!refMonth || !YM_REGEX.test(refMonth)) return true;
  if (loan.startMonth && YM_REGEX.test(loan.startMonth) && refMonth < loan.startMonth) {
    return false;
  }
  if (loan.endMonth && YM_REGEX.test(loan.endMonth) && refMonth > loan.endMonth) {
    return false;
  }
  return true;
}

/**
 * Normaliza a lista de empréstimos CLT vindos de JSONB (ou fallback legado de 1 empréstimo).
 */
export function parseCltLoansJson(
  raw: unknown,
  legacyFallback?: {
    hasCltLoan?: boolean;
    cltLoanTotalCents?: number;
    cltLoanQ1Cents?: number;
    cltLoanQ2Cents?: number;
    cltLoanEndMonth?: string | null;
    scheduleId?: string;
  },
): CltLoanItem[] {
  const result: CltLoanItem[] = [];

  if (Array.isArray(raw)) {
    for (let idx = 0; idx < raw.length && result.length < 30; idx += 1) {
      const item = raw[idx];
      if (!item || typeof item !== "object") continue;
      const obj = item as Record<string, unknown>;

      const q1 =
        typeof obj.q1Cents === "number" && Number.isSafeInteger(obj.q1Cents)
          ? Math.max(0, obj.q1Cents)
          : 0;
      const q2 =
        typeof obj.q2Cents === "number" && Number.isSafeInteger(obj.q2Cents)
          ? Math.max(0, obj.q2Cents)
          : 0;
      const rawTotal =
        typeof obj.totalCents === "number" && Number.isSafeInteger(obj.totalCents)
          ? Math.max(0, obj.totalCents)
          : 0;
      const totalCents = rawTotal > 0 ? rawTotal : q1 + q2;

      if (totalCents <= 0) continue;

      const labelRaw = typeof obj.label === "string" ? obj.label.trim() : "";
      const idRaw = typeof obj.id === "string" ? obj.id.trim() : "";
      const startMonth =
        typeof obj.startMonth === "string" && YM_REGEX.test(obj.startMonth.trim())
          ? obj.startMonth.trim()
          : null;
      const endMonth =
        typeof obj.endMonth === "string" && YM_REGEX.test(obj.endMonth.trim())
          ? obj.endMonth.trim()
          : null;

      result.push({
        id: idRaw || `loan-${idx + 1}`,
        label: (labelRaw || `Empréstimo ${result.length + 1}`).slice(0, 80),
        totalCents: assertSafeCents(totalCents),
        q1Cents: assertSafeCents(q1),
        q2Cents: assertSafeCents(q2),
        startMonth,
        endMonth,
      });
    }
  }

  if (result.length === 0 && legacyFallback?.hasCltLoan) {
    const q1 = Math.max(0, Number(legacyFallback.cltLoanQ1Cents ?? 0));
    const q2 = Math.max(0, Number(legacyFallback.cltLoanQ2Cents ?? 0));
    const rawTotal = Math.max(0, Number(legacyFallback.cltLoanTotalCents ?? 0));
    const total = rawTotal > 0 ? rawTotal : q1 + q2;
    if (total > 0) {
      const endMonth =
        legacyFallback.cltLoanEndMonth &&
        YM_REGEX.test(legacyFallback.cltLoanEndMonth)
          ? legacyFallback.cltLoanEndMonth
          : null;
      result.push({
        id: `legacy-${legacyFallback.scheduleId ?? "1"}`,
        label: "Empréstimo CLT",
        totalCents: assertSafeCents(total),
        q1Cents: assertSafeCents(q1),
        q2Cents: assertSafeCents(q2),
        startMonth: null,
        endMonth,
      });
    }
  }

  return result;
}

/**
 * Soma todos os empréstimos CLT ativos em um mês específico (AAAA-MM).
 */
export function sumActiveCltLoansForMonth(
  loans: readonly CltLoanItem[],
  refMonth: string | null | undefined,
  frequency: "monthly" | "biweekly" | "weekly" | "custom" = "monthly",
): {
  totalCents: Cents;
  q1Cents: Cents;
  q2Cents: Cents;
  activeLoans: CltLoanItem[];
} {
  const activeLoans = loans.filter((loan) => isCltLoanActiveInMonth(loan, refMonth));
  const isBiweekly = frequency === "biweekly";

  let totalCents = 0;
  let q1Cents = 0;
  let q2Cents = 0;

  for (const loan of activeLoans) {
    if (isBiweekly) {
      const lq1 = assertSafeCents(Math.max(0, loan.q1Cents));
      const lq2 = assertSafeCents(Math.max(0, loan.q2Cents));
      if (lq1 + lq2 > 0) {
        q1Cents = assertSafeCents(q1Cents + lq1);
        q2Cents = assertSafeCents(q2Cents + lq2);
        totalCents = assertSafeCents(totalCents + lq1 + lq2);
      } else if (loan.totalCents > 0) {
        q2Cents = assertSafeCents(q2Cents + loan.totalCents);
        totalCents = assertSafeCents(totalCents + loan.totalCents);
      }
    } else {
      const loanTotal =
        loan.totalCents > 0
          ? assertSafeCents(loan.totalCents)
          : assertSafeCents(Math.max(0, loan.q1Cents) + Math.max(0, loan.q2Cents));
      totalCents = assertSafeCents(totalCents + loanTotal);
    }
  }

  return { totalCents, q1Cents, q2Cents, activeLoans };
}

/**
 * Normaliza a lista de aumentos/alterações salariais vindos de JSONB,
 * ordenados por mês de vigência crescente.
 */
export function parseSalaryAdjustmentsJson(raw: unknown): SalaryAdjustmentItem[] {
  const result: SalaryAdjustmentItem[] = [];
  if (!Array.isArray(raw)) return result;

  for (let idx = 0; idx < raw.length && result.length < 30; idx += 1) {
    const item = raw[idx];
    if (!item || typeof item !== "object") continue;
    const obj = item as Record<string, unknown>;

    const effectiveMonth =
      typeof obj.effectiveMonth === "string" && YM_REGEX.test(obj.effectiveMonth.trim())
        ? obj.effectiveMonth.trim()
        : null;
    if (!effectiveMonth) continue;

    const grossSalaryCents =
      typeof obj.grossSalaryCents === "number" &&
      Number.isSafeInteger(obj.grossSalaryCents) &&
      obj.grossSalaryCents > 0
        ? obj.grossSalaryCents
        : 0;
    if (grossSalaryCents <= 0) continue;

    const netBeforeLoansCents =
      typeof obj.netBeforeLoansCents === "number" &&
      Number.isSafeInteger(obj.netBeforeLoansCents) &&
      obj.netBeforeLoansCents >= 0
        ? obj.netBeforeLoansCents
        : grossSalaryCents;

    const q1NetBeforeLoansCents =
      typeof obj.q1NetBeforeLoansCents === "number" &&
      Number.isSafeInteger(obj.q1NetBeforeLoansCents) &&
      obj.q1NetBeforeLoansCents >= 0
        ? obj.q1NetBeforeLoansCents
        : null;

    const q2NetBeforeLoansCents =
      typeof obj.q2NetBeforeLoansCents === "number" &&
      Number.isSafeInteger(obj.q2NetBeforeLoansCents) &&
      obj.q2NetBeforeLoansCents >= 0
        ? obj.q2NetBeforeLoansCents
        : null;

    const idRaw = typeof obj.id === "string" ? obj.id.trim() : "";
    const labelRaw = typeof obj.label === "string" ? obj.label.trim() : "";

    result.push({
      id: idRaw || `adj-${idx + 1}`,
      label: (labelRaw || "Aumento de salário").slice(0, 80),
      effectiveMonth,
      grossSalaryCents: assertSafeCents(grossSalaryCents),
      netBeforeLoansCents: assertSafeCents(netBeforeLoansCents),
      q1NetBeforeLoansCents:
        q1NetBeforeLoansCents !== null ? assertSafeCents(q1NetBeforeLoansCents) : null,
      q2NetBeforeLoansCents:
        q2NetBeforeLoansCents !== null ? assertSafeCents(q2NetBeforeLoansCents) : null,
    });
  }

  return result.sort((a, b) => a.effectiveMonth.localeCompare(b.effectiveMonth));
}

/**
 * Calcula determinísticamente o líquido (antes de empréstimos CLT) de um
 * aumento/alteração salarial futura.
 */
export function computeSalaryAdjustmentItem(params: {
  id: string;
  label: string;
  effectiveMonth: string;
  grossSalaryCents: Cents;
  isClt: boolean;
  dependentsCount?: number;
  companyDiscounts?: readonly CompanyDiscountItem[];
  frequency?: "monthly" | "biweekly" | "weekly" | "custom";
  q1AdvancePct?: number;
  q1AdvanceFixedCents?: Cents | null;
}): SalaryAdjustmentItem {
  const calc = calculateCltNetSalary({
    grossSalaryCents: params.grossSalaryCents,
    isClt: params.isClt,
    dependentsCount: params.dependentsCount ?? 0,
    companyDiscounts: params.companyDiscounts ?? [],
    hasCltLoan: false,
    frequency: params.frequency ?? "monthly",
    q1AdvancePct: params.q1AdvancePct,
    q1AdvanceFixedCents: params.q1AdvanceFixedCents,
  });

  return {
    id: params.id,
    label: params.label.trim().slice(0, 80) || "Aumento de salário",
    effectiveMonth: params.effectiveMonth,
    grossSalaryCents: calc.grossSalaryCents,
    netBeforeLoansCents: calc.netBeforeLoansCents,
    q1NetBeforeLoansCents: calc.q1NetCents,
    q2NetBeforeLoansCents: calc.q2NetCents,
  };
}

/**
 * Retorna a alteração salarial mais recente já em vigor no mês de referência (AAAA-MM).
 */
export function getEffectiveSalaryAdjustmentForMonth(
  adjustments: readonly SalaryAdjustmentItem[],
  refMonth: string | null | undefined,
): SalaryAdjustmentItem | null {
  if (!refMonth || !YM_REGEX.test(refMonth) || adjustments.length === 0) {
    return null;
  }
  let active: SalaryAdjustmentItem | null = null;
  for (const adj of adjustments) {
    if (YM_REGEX.test(adj.effectiveMonth) && adj.effectiveMonth <= refMonth) {
      if (!active || adj.effectiveMonth >= active.effectiveMonth) {
        active = adj;
      }
    }
  }
  return active;
}

// Tabela progressiva INSS CLT (valores oficiais 2025/2026 em centavos)
const INSS_BRACKETS: readonly { upToCents: Cents; rate: number }[] = [
  { upToCents: 151800, rate: 0.075 },
  { upToCents: 279388, rate: 0.09 },
  { upToCents: 419083, rate: 0.12 },
  { upToCents: 815741, rate: 0.14 },
];

// Dedução por dependente IRRF: R$ 189,59
const IRRF_DEPENDENT_DEDUCTION_CENTS = 18959;
// Desconto simplificado mensal IRRF (25% do teto da faixa isenta = R$ 607,20)
const IRRF_SIMPLIFIED_DISCOUNT_CENTS = 60720;

// Tabela progressiva mensal IRRF em centavos
const IRRF_BRACKETS: readonly {
  upToCents: Cents;
  rate: number;
  deductionCents: Cents;
}[] = [
  { upToCents: 242880, rate: 0, deductionCents: 0 },
  { upToCents: 282665, rate: 0.075, deductionCents: 18216 },
  { upToCents: 375105, rate: 0.15, deductionCents: 39416 },
  { upToCents: 466468, rate: 0.225, deductionCents: 67549 },
  { upToCents: Number.MAX_SAFE_INTEGER, rate: 0.275, deductionCents: 90873 },
];

/**
 * Calcula a contribuição previdenciária (INSS) progressiva CLT em centavos.
 */
export function calculateInssCltCents(grossSalaryCents: Cents): Cents {
  assertSafeCents(grossSalaryCents);
  if (grossSalaryCents <= 0) return 0;

  let prevLimit = 0;
  let total = 0;

  for (const bracket of INSS_BRACKETS) {
    if (grossSalaryCents <= prevLimit) break;
    const slice = Math.min(grossSalaryCents, bracket.upToCents) - prevLimit;
    if (slice > 0) {
      total += Math.round(slice * bracket.rate);
    }
    prevLimit = bracket.upToCents;
  }

  return assertSafeCents(total);
}

function computeIrrfFromBase(baseCents: Cents): Cents {
  if (baseCents <= 0) return 0;
  for (const bracket of IRRF_BRACKETS) {
    if (baseCents <= bracket.upToCents) {
      if (bracket.rate === 0) return 0;
      const raw = Math.round(baseCents * bracket.rate) - bracket.deductionCents;
      return assertSafeCents(Math.max(0, raw));
    }
  }
  return 0;
}

/**
 * Calcula o IRRF CLT escolhendo automaticamente entre deduções legais
 * (INSS + dependentes) e desconto simplificado mensal (sempre o menor imposto).
 */
export function calculateIrrfCltCents(
  grossSalaryCents: Cents,
  inssCents: Cents,
  dependentsCount = 0,
): { irrfCents: Cents; usedSimplified: boolean } {
  assertSafeCents(grossSalaryCents);
  assertSafeCents(inssCents);
  const safeDeps = Math.max(0, Math.min(20, Math.floor(dependentsCount)));

  if (grossSalaryCents <= 0) {
    return { irrfCents: 0, usedSimplified: false };
  }

  const legalDeduction = inssCents + safeDeps * IRRF_DEPENDENT_DEDUCTION_CENTS;
  const baseLegal = Math.max(0, grossSalaryCents - legalDeduction);
  const baseSimplified = Math.max(
    0,
    grossSalaryCents - IRRF_SIMPLIFIED_DISCOUNT_CENTS,
  );

  const taxLegal = computeIrrfFromBase(baseLegal);
  const taxSimplified = computeIrrfFromBase(baseSimplified);

  if (taxSimplified < taxLegal) {
    return { irrfCents: taxSimplified, usedSimplified: true };
  }
  return { irrfCents: taxLegal, usedSimplified: false };
}

/**
 * Calcula o detalhamento completo de Salário Bruto -> Descontos -> Salário Líquido.
 */
export function calculateCltNetSalary(input: CltSalaryInput): CltSalaryBreakdown {
  const gross = assertSafeCents(Math.max(0, input.grossSalaryCents));
  const inssCents = input.isClt ? calculateInssCltCents(gross) : 0;
  const irrf = input.isClt
    ? calculateIrrfCltCents(gross, inssCents, input.dependentsCount ?? 0)
    : { irrfCents: 0, usedSimplified: false };

  const companyDiscountsTotalCents = sumCents(
    (input.companyDiscounts ?? []).map((d) =>
      assertSafeCents(Math.max(0, d.amountCents)),
    ),
  );

  const frequency = input.frequency ?? "monthly";
  const isBiweekly = frequency === "biweekly";

  let cltLoanQ1Cents = 0;
  let cltLoanQ2Cents = 0;
  let cltLoanTotalCents = 0;

  if (input.cltLoans && input.cltLoans.length > 0 && input.hasCltLoan !== false) {
    const active = sumActiveCltLoansForMonth(
      input.cltLoans,
      input.referenceMonth,
      frequency,
    );
    cltLoanTotalCents = active.totalCents;
    cltLoanQ1Cents = active.q1Cents;
    cltLoanQ2Cents = active.q2Cents;
  } else if (input.hasCltLoan) {
    if (isBiweekly) {
      cltLoanQ1Cents = assertSafeCents(Math.max(0, input.cltLoanQ1Cents ?? 0));
      cltLoanQ2Cents = assertSafeCents(Math.max(0, input.cltLoanQ2Cents ?? 0));
      cltLoanTotalCents = assertSafeCents(cltLoanQ1Cents + cltLoanQ2Cents);
      if (cltLoanTotalCents === 0 && (input.cltLoanTotalCents ?? 0) > 0) {
        cltLoanTotalCents = assertSafeCents(input.cltLoanTotalCents ?? 0);
        cltLoanQ2Cents = cltLoanTotalCents;
      }
    } else {
      cltLoanTotalCents = assertSafeCents(
        Math.max(0, input.cltLoanTotalCents ?? 0),
      );
    }
  }

  const netBeforeLoansCents = assertSafeCents(
    Math.max(0, gross - inssCents - irrf.irrfCents - companyDiscountsTotalCents),
  );

  const totalDiscountsCents = assertSafeCents(
    inssCents + irrf.irrfCents + companyDiscountsTotalCents + cltLoanTotalCents,
  );
  const netMonthlyCents = assertSafeCents(Math.max(0, gross - totalDiscountsCents));

  let q1NetCents: Cents | null = null;
  let q2NetCents: Cents | null = null;

  if (isBiweekly) {
    // Na prática CLT brasileira, o adiantamento da 1ª quinzena costuma ser um percentual
    // do bruto (ex.: 40%) ou um valor exato acordado com a empresa, descontando eventual
    // parcela de empréstimo na 1ª quinzena; o restante líquido cai na 2ª quinzena.
    const hasFixedQ1 =
      input.q1AdvanceFixedCents !== undefined &&
      input.q1AdvanceFixedCents !== null &&
      Number.isSafeInteger(input.q1AdvanceFixedCents) &&
      input.q1AdvanceFixedCents >= 0;

    const pct =
      input.q1AdvancePct !== undefined &&
      input.q1AdvancePct >= 10 &&
      input.q1AdvancePct <= 90
        ? input.q1AdvancePct
        : 40;

    const baseQ1 = hasFixedQ1
      ? assertSafeCents(input.q1AdvanceFixedCents!)
      : Math.round((gross * pct) / 100);

    const rawQ1 = baseQ1 - cltLoanQ1Cents;
    q1NetCents = assertSafeCents(Math.max(0, Math.min(netMonthlyCents, rawQ1)));
    q2NetCents = assertSafeCents(Math.max(0, netMonthlyCents - q1NetCents));
  }

  return {
    grossSalaryCents: gross,
    inssCents,
    irrfCents: irrf.irrfCents,
    irrfUsedSimplified: irrf.usedSimplified,
    companyDiscountsTotalCents,
    netBeforeLoansCents,
    cltLoanTotalCents,
    cltLoanQ1Cents,
    cltLoanQ2Cents,
    totalDiscountsCents,
    netMonthlyCents,
    q1NetCents,
    q2NetCents,
  };
}

/**
 * Calculadora determinística de salário CLT (Brasil) em centavos inteiros.
 * - Calcula INSS progressivo oficial (faixas progressivas + teto).
 * - Calcula IRRF oficial comparando deduções legais (INSS + dependentes) vs
 *   desconto simplificado mensal da Receita Federal, aplicando o menor imposto.
 * - Suporta descontos opcionais da empresa (VT, VR, plano de saúde, outros)
 *   e empréstimo consignado CLT (mensal ou dividido em 1ª e 2ª quinzena).
 */

import { assertSafeCents, sumCents, type Cents } from "./money";

export interface CompanyDiscountItem {
  label: string;
  amountCents: Cents;
}

export interface CltSalaryInput {
  grossSalaryCents: Cents;
  isClt: boolean;
  dependentsCount?: number;
  companyDiscounts?: readonly CompanyDiscountItem[];
  hasCltLoan?: boolean;
  cltLoanTotalCents?: Cents;
  frequency?: "monthly" | "biweekly" | "weekly" | "custom";
  cltLoanQ1Cents?: Cents;
  cltLoanQ2Cents?: Cents;
  /** Porcentagem de adiantamento na 1ª quinzena (padrão CLT: 40% do bruto, ou 50% se preferir) */
  q1AdvancePct?: number;
}

export interface CltSalaryBreakdown {
  grossSalaryCents: Cents;
  inssCents: Cents;
  irrfCents: Cents;
  irrfUsedSimplified: boolean;
  companyDiscountsTotalCents: Cents;
  cltLoanTotalCents: Cents;
  cltLoanQ1Cents: Cents;
  cltLoanQ2Cents: Cents;
  totalDiscountsCents: Cents;
  netMonthlyCents: Cents;
  /** Valores líquidos por quinzena quando frequency === "biweekly" */
  q1NetCents: Cents | null;
  q2NetCents: Cents | null;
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

  const hasLoan = Boolean(input.hasCltLoan);
  const isBiweekly = input.frequency === "biweekly";

  let cltLoanQ1Cents = 0;
  let cltLoanQ2Cents = 0;
  let cltLoanTotalCents = 0;

  if (hasLoan) {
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

  const totalDiscountsCents = assertSafeCents(
    inssCents + irrf.irrfCents + companyDiscountsTotalCents + cltLoanTotalCents,
  );
  const netMonthlyCents = assertSafeCents(Math.max(0, gross - totalDiscountsCents));

  let q1NetCents: Cents | null = null;
  let q2NetCents: Cents | null = null;

  if (isBiweekly) {
    // Na prática CLT brasileira, o adiantamento da 1ª quinzena costuma ser 40% do bruto
    // (ou outro percentual definido), descontando apenas eventual parcela de empréstimo na 1ª quinzena,
    // e o restante líquido (após INSS, IRRF, descontos da empresa e parcela Q2) cai na 2ª quinzena.
    const pct =
      input.q1AdvancePct !== undefined &&
      input.q1AdvancePct >= 10 &&
      input.q1AdvancePct <= 90
        ? input.q1AdvancePct
        : 40;
    const rawQ1 = Math.round((gross * pct) / 100) - cltLoanQ1Cents;
    q1NetCents = assertSafeCents(Math.max(0, Math.min(netMonthlyCents, rawQ1)));
    q2NetCents = assertSafeCents(Math.max(0, netMonthlyCents - q1NetCents));
  }

  return {
    grossSalaryCents: gross,
    inssCents,
    irrfCents: irrf.irrfCents,
    irrfUsedSimplified: irrf.usedSimplified,
    companyDiscountsTotalCents,
    cltLoanTotalCents,
    cltLoanQ1Cents,
    cltLoanQ2Cents,
    totalDiscountsCents,
    netMonthlyCents,
    q1NetCents,
    q2NetCents,
  };
}

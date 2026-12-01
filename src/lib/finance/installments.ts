/**
 * Motor determinístico de parcelamentos (1 até 420 parcelas) em centavos inteiros.
 */

import {
  daysInMonth,
  formatPartsToIso,
  parseIsoParts,
} from "./business-days";
import { computeStatementMonth } from "./credit-cards";
import {
  assertSafeCents,
  splitCentsIntoInstallments,
  type Cents,
} from "./money";

export interface InstallmentOccurrence {
  installmentNumber: number;
  installmentTotal: number;
  date: string; // YYYY-MM-DD
  amountCents: Cents;
  statementMonth: string | null;
}

export function addMonthsClamped(startDateIso: string, monthsToAdd: number): string {
  const { year, month, day } = parseIsoParts(startDateIso);
  const totalMonths = year * 12 + (month - 1) + monthsToAdd;
  const targetYear = Math.floor(totalMonths / 12);
  const targetMonth = (totalMonths % 12) + 1;
  const targetDay = Math.min(day, daysInMonth(targetYear, targetMonth));
  return formatPartsToIso(targetYear, targetMonth, targetDay);
}

/**
 * Gera todas as parcelas (de 1 até 420) preservando soma exata em centavos.
 * - amountMode = "total": divide o valor total entre as N parcelas (resto nas primeiras)
 * - amountMode = "per_installment": cada parcela tem o valor informado
 */
export function buildInstallmentSchedule(params: {
  amountCents: Cents;
  installmentsCount: number;
  startDateIso: string;
  amountMode?: "total" | "per_installment";
  creditCardClosingDay?: number | null;
  creditCardDueDay?: number | null;
}): InstallmentOccurrence[] {
  const {
    amountCents,
    installmentsCount,
    startDateIso,
    amountMode = "total",
    creditCardClosingDay = null,
    creditCardDueDay = null,
  } = params;

  assertSafeCents(amountCents);
  if (
    !Number.isInteger(installmentsCount) ||
    installmentsCount < 1 ||
    installmentsCount > 420
  ) {
    throw new RangeError("Número de parcelas deve estar entre 1 e 420.");
  }

  const perInstallmentAmounts: Cents[] =
    amountMode === "total"
      ? splitCentsIntoInstallments(amountCents, installmentsCount)
      : Array.from({ length: installmentsCount }, () =>
          assertSafeCents(amountCents),
        );

  return perInstallmentAmounts.map((value, idx) => {
    const date = addMonthsClamped(startDateIso, idx);
    const statementMonth =
      creditCardClosingDay !== null
        ? computeStatementMonth(
            date,
            creditCardClosingDay,
            creditCardDueDay ?? undefined,
          )
        : null;
    return {
      installmentNumber: idx + 1,
      installmentTotal: installmentsCount,
      date,
      amountCents: value,
      statementMonth,
    };
  });
}

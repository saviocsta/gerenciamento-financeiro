import {
  parseCltLoansJson,
  parseSalaryAdjustmentsJson,
} from "@/lib/finance/clt-salary";
import type { ResolvedPayScheduleInput } from "@/lib/finance/pay-cycles";
import type { PayScheduleRow } from "@/lib/supabase/types";

export function mapPayScheduleRowToResolved(
  s: PayScheduleRow,
): ResolvedPayScheduleInput {
  const cltLoans = parseCltLoansJson(s.clt_loans, {
    hasCltLoan: s.has_clt_loan,
    cltLoanTotalCents: s.clt_loan_total_cents,
    cltLoanQ1Cents: s.clt_loan_q1_cents,
    cltLoanQ2Cents: s.clt_loan_q2_cents,
    cltLoanEndMonth: s.clt_loan_end_month,
    scheduleId: s.id,
  });

  const salaryAdjustments = parseSalaryAdjustmentsJson(s.salary_adjustments);

  let netBeforeLoansCents: number | null = null;
  if (s.gross_amount_cents !== null && s.gross_amount_cents >= 0) {
    let companyDiscountsTotal = 0;
    if (Array.isArray(s.company_discounts)) {
      for (const item of s.company_discounts) {
        if (
          item &&
          typeof item === "object" &&
          typeof (item as Record<string, unknown>).amountCents === "number" &&
          Number.isSafeInteger((item as Record<string, unknown>).amountCents)
        ) {
          companyDiscountsTotal += Math.max(
            0,
            (item as Record<string, unknown>).amountCents as number,
          );
        }
      }
    }
    netBeforeLoansCents = Math.max(
      0,
      s.gross_amount_cents -
        Math.max(0, s.inss_cents ?? 0) -
        Math.max(0, s.irrf_cents ?? 0) -
        companyDiscountsTotal,
    );
  }

  return {
    id: s.id,
    name: s.name,
    frequency: s.frequency,
    ruleType: s.rule_type,
    dayValue: s.day_value,
    secondDayValue: s.second_day_value,
    customDays: s.custom_days,
    countSaturday: s.count_saturday,
    anticipateNonBusinessDay: s.anticipate_non_business_day,
    postponeIfSaturday: s.postpone_if_saturday,
    defaultAmountCents: s.default_amount_cents,
    netBeforeLoansCents,
    q1NetCents: s.q1_net_cents,
    q2NetCents: s.q2_net_cents,
    cltLoanEndMonth: s.clt_loan_end_month,
    cltLoanTotalCents: s.clt_loan_total_cents,
    cltLoanQ1Cents: s.clt_loan_q1_cents,
    cltLoanQ2Cents: s.clt_loan_q2_cents,
    cltLoans,
    salaryAdjustments,
    isActive: s.is_active,
    effectiveFrom: s.effective_from,
    effectiveTo: s.effective_to,
  };
}

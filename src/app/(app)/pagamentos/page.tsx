import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { PaymentsManager } from "@/components/payments/payments-manager";
import { NoActivePlanState } from "@/components/plans/no-plan-empty";
import { todayIsoInSaoPaulo } from "@/lib/finance/dates";
import { calculatePayCycleSummary } from "@/lib/finance/pay-cycles";
import { getPlanFinancialData } from "@/lib/supabase/etapa3-queries";
import { getUserPlansContext } from "@/lib/supabase/plans-queries";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Salário e Renda",
};

export default async function PagamentosPage() {
  const context = await getUserPlansContext();
  if (!context) redirect("/entrar");

  if (!context.activePlan) {
    return <NoActivePlanState featureName="Salário e Renda" />;
  }

  const data = await getPlanFinancialData(
    context.userId,
    context.activePlan.id,
  );
  const todayIso = todayIsoInSaoPaulo();

  const cycleSummary = calculatePayCycleSummary({
    initialBalanceCents: context.activePlan.initial_balance_cents,
    initialBalanceDate: context.activePlan.initial_balance_date,
    referenceDate: todayIso,
    schedules: data.paySchedules.map((s) => ({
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
      q1NetCents: s.q1_net_cents,
      q2NetCents: s.q2_net_cents,
      cltLoanEndMonth: s.clt_loan_end_month,
      cltLoanTotalCents: s.clt_loan_total_cents,
      cltLoanQ1Cents: s.clt_loan_q1_cents,
      cltLoanQ2Cents: s.clt_loan_q2_cents,
      isActive: s.is_active,
      effectiveFrom: s.effective_from,
      effectiveTo: s.effective_to,
    })),
    manualEvents: data.payEvents.map((e) => ({
      id: e.id,
      payScheduleId: e.pay_schedule_id,
      referenceMonth: e.reference_month,
      eventType: e.event_type,
      label: e.label,
      scheduledDate: e.scheduled_date,
      adjustedDate: e.adjusted_date,
      amountCents: e.amount_cents,
      status: e.status,
      notes: e.notes,
    })),
    transactions: data.transactions.map((t) => ({
      id: t.id,
      type: t.type,
      amountCents: t.amount_cents,
      date: t.date,
      status: t.status,
      isCltPayrollLoan: t.is_clt_payroll_loan,
    })),
    customHolidays: data.holidays.map((h) => ({
      date: h.date,
      name: h.name,
      scope: h.scope,
      isRecurringAnnual: h.is_recurring_annual,
    })),
  });

  return (
    <PaymentsManager
      planId={context.activePlan.id}
      todayIso={todayIso}
      cycleSummary={cycleSummary}
      schedules={data.paySchedules}
      payEvents={data.payEvents}
      holidays={data.holidays}
    />
  );
}

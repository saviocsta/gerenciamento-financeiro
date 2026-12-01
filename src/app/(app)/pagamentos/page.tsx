import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { PaymentsManager } from "@/components/payments/payments-manager";
import { NoActivePlanState } from "@/components/plans/no-plan-empty";
import { isNeutralForBudgetTotals } from "@/lib/finance/accounts";
import { todayIsoInSaoPaulo } from "@/lib/finance/dates";
import { calculatePayCycleSummary } from "@/lib/finance/pay-cycles";
import { getPlanFinancialData } from "@/lib/supabase/etapa3-queries";
import { mapPayScheduleRowToResolved } from "@/lib/supabase/pay-schedule-mapper";
import { getUserPlansContext } from "@/lib/supabase/plans-queries";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Salário e Renda",
};

export default async function PagamentosPage({
  searchParams,
}: {
  searchParams?: Promise<{ aba?: string }>;
}) {
  const params = (await searchParams) ?? {};
  const initialTab =
    params.aba === "eventos"
      ? "events"
      : params.aba === "rendas"
        ? "incomes"
        : "summary";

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
    schedules: data.paySchedules.map(mapPayScheduleRowToResolved),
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
      isNeutralTransferOrCardPayment: isNeutralForBudgetTotals(t),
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
      initialTab={initialTab}
      cycleSummary={cycleSummary}
      schedules={data.paySchedules}
      payEvents={data.payEvents}
      holidays={data.holidays}
    />
  );
}

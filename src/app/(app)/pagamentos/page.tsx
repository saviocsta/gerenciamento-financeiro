import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { PaymentsManager } from "@/components/payments/payments-manager";
import { NoActivePlanState } from "@/components/plans/no-plan-empty";
import {
  filterTransactionsRespectingAccountBalanceDates,
  isNeutralForBudgetTotals,
  resolvePlanBalanceBase,
} from "@/lib/finance/accounts";
import { buildBudgetTransactionsWithCardStatements } from "@/lib/finance/credit-cards";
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

  const accountInputs = data.accounts.map((a) => ({
    id: a.id,
    name: a.name,
    color: a.color,
    initialBalanceCents: a.initial_balance_cents,
    balanceDate: a.balance_date,
    isActive: a.is_active,
    sortOrder: a.sort_order,
  }));

  const balanceBase = resolvePlanBalanceBase({
    planInitialBalanceCents: context.activePlan.initial_balance_cents,
    planInitialBalanceDate: context.activePlan.initial_balance_date,
    accounts: accountInputs,
    transactions: data.transactions.map((t) => ({
      id: t.id,
      accountId: t.account_id,
      creditCardId: t.credit_card_id,
      type: t.type,
      amountCents: t.amount_cents,
      date: t.date,
      status: t.status,
      transferGroupId: t.transfer_group_id,
      statementPaymentId: t.statement_payment_id,
    })),
  });

  const effectiveTransactions = filterTransactionsRespectingAccountBalanceDates(
    data.transactions,
    accountInputs,
  );

  const { budgetTransactions } = buildBudgetTransactionsWithCardStatements({
    cards: data.creditCards.map((c) => ({
      id: c.id,
      name: c.name,
      color: c.color,
      limitCents: c.limit_cents,
      personalLimitCents: c.personal_limit_cents,
      closingDay: c.closing_day,
      dueDay: c.due_day,
      last4: c.last4,
      isActive: c.is_active,
    })),
    transactions: effectiveTransactions.map((t) => ({
      id: t.id,
      creditCardId: t.credit_card_id,
      statementMonth: t.statement_month,
      type: t.type,
      amountCents: t.amount_cents,
      date: t.date,
      status: t.status,
      statementPaymentId: t.statement_payment_id,
      notes: t.notes,
      isCltPayrollLoan: t.is_clt_payroll_loan,
      isNeutralTransferOrCardPayment: isNeutralForBudgetTotals(t),
      installmentTotal: t.installment_total,
    })),
    statements: data.creditCardStatements.map((s) => ({
      id: s.id,
      creditCardId: s.credit_card_id,
      statementMonth: s.statement_month,
      status: s.status,
      paidAmountCents: s.paid_amount_cents,
      paidAt: s.paid_at,
      paidAccountId: s.paid_account_id,
    })),
    referenceDateIso: todayIso,
  });

  const cycleSummary = calculatePayCycleSummary({
    initialBalanceCents: balanceBase.initialBalanceCents,
    initialBalanceDate: balanceBase.initialBalanceDate,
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
    transactions: budgetTransactions,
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

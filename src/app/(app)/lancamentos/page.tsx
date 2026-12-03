import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { NoActivePlanState } from "@/components/plans/no-plan-empty";
import { TransactionsManager } from "@/components/transactions/transactions-manager";
import { resolvePlanBalanceBase } from "@/lib/finance/accounts";
import { todayIsoInSaoPaulo } from "@/lib/finance/dates";
import { getPlanFinancialData } from "@/lib/supabase/etapa3-queries";
import { getUserPlansContext } from "@/lib/supabase/plans-queries";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Gastos e Entradas",
};

export default async function LancamentosPage({
  searchParams,
}: {
  searchParams: Promise<{
    mes?: string;
    categoria?: string;
    novo?: string;
    lixeira?: string;
  }>;
}) {
  const params = await searchParams;
  const context = await getUserPlansContext();
  if (!context) redirect("/entrar");

  if (!context.activePlan) {
    return <NoActivePlanState featureName="Gastos e Entradas" />;
  }

  const data = await getPlanFinancialData(
    context.userId,
    context.activePlan.id,
  );

  const initialMonth =
    params.mes && /^\d{4}-\d{2}$/.test(params.mes) ? params.mes : undefined;
  const initialCategoryId =
    params.categoria &&
    data.categories.some((c) => c.id === params.categoria)
      ? params.categoria
      : undefined;

  const balanceBase = resolvePlanBalanceBase({
    planInitialBalanceCents: context.activePlan.initial_balance_cents,
    planInitialBalanceDate: context.activePlan.initial_balance_date,
    accounts: data.accounts.map((a) => ({
      id: a.id,
      name: a.name,
      color: a.color,
      initialBalanceCents: a.initial_balance_cents,
      balanceDate: a.balance_date,
      isActive: a.is_active,
      sortOrder: a.sort_order,
    })),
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

  return (
    <TransactionsManager
      planId={context.activePlan.id}
      initialBalanceCents={balanceBase.initialBalanceCents}
      initialBalanceDate={balanceBase.initialBalanceDate}
      inAccountsTodayCents={balanceBase.inAccountsTodayCents}
      todayIso={todayIsoInSaoPaulo()}
      initialMonth={initialMonth}
      initialCategoryId={initialCategoryId}
      openNewOnMount={params.novo === "1"}
      openTrashOnMount={params.lixeira === "1"}
      categories={data.categories}
      accounts={data.accounts}
      creditCards={data.creditCards}
      creditCardStatements={data.creditCardStatements}
      transactions={data.transactions}
      trashedTransactions={data.trashedTransactions}
      paySchedules={data.paySchedules}
      payEvents={data.payEvents}
      holidays={data.holidays}
      canUndo={data.canUndo}
      canRedo={data.canRedo}
    />
  );
}

import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { NoActivePlanState } from "@/components/plans/no-plan-empty";
import { TransactionsManager } from "@/components/transactions/transactions-manager";
import { todayIsoInSaoPaulo } from "@/lib/finance/dates";
import { getPlanFinancialData } from "@/lib/supabase/etapa3-queries";
import { getUserPlansContext } from "@/lib/supabase/plans-queries";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Gastos e Entradas",
};

export default async function LancamentosPage() {
  const context = await getUserPlansContext();
  if (!context) redirect("/entrar");

  if (!context.activePlan) {
    return <NoActivePlanState featureName="Gastos e Entradas" />;
  }

  const data = await getPlanFinancialData(
    context.userId,
    context.activePlan.id,
  );

  return (
    <TransactionsManager
      planId={context.activePlan.id}
      initialBalanceCents={context.activePlan.initial_balance_cents}
      initialBalanceDate={context.activePlan.initial_balance_date}
      todayIso={todayIsoInSaoPaulo()}
      categories={data.categories}
      creditCards={data.creditCards}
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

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

  return (
    <TransactionsManager
      planId={context.activePlan.id}
      initialBalanceCents={context.activePlan.initial_balance_cents}
      initialBalanceDate={context.activePlan.initial_balance_date}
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

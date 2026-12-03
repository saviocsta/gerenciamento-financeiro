import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { CategoriesCardsManager } from "@/components/categories/categories-cards-manager";
import { NoActivePlanState } from "@/components/plans/no-plan-empty";
import { todayIsoInSaoPaulo } from "@/lib/finance/dates";
import { getPlanFinancialData } from "@/lib/supabase/etapa3-queries";
import { getUserPlansContext } from "@/lib/supabase/plans-queries";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Contas, cartões e categorias",
};

export default async function CategoriasPage({
  searchParams,
}: {
  searchParams: Promise<{ aba?: string; novo?: string }>;
}) {
  const params = await searchParams;
  const context = await getUserPlansContext();
  if (!context) redirect("/entrar");

  if (!context.activePlan) {
    return <NoActivePlanState featureName="Contas, cartões e categorias" />;
  }

  const data = await getPlanFinancialData(
    context.userId,
    context.activePlan.id,
  );
  const todayIso = todayIsoInSaoPaulo();
  const currentMonth = todayIso.slice(0, 7);

  const initialTab =
    params.aba === "contas"
      ? "accounts"
      : params.aba === "cartoes"
        ? "cards"
        : "categories";

  return (
    <CategoriesCardsManager
      planId={context.activePlan.id}
      todayIso={todayIso}
      currentMonth={currentMonth}
      initialTab={initialTab}
      openNewAccountOnMount={params.aba === "contas" && params.novo === "1"}
      categories={data.categories}
      accounts={data.accounts}
      creditCards={data.creditCards}
      creditCardStatements={data.creditCardStatements}
      transactions={data.transactions}
      paySchedules={data.paySchedules}
      payEvents={data.payEvents}
      holidays={data.holidays}
    />
  );
}

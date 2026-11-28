import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { CategoriesCardsManager } from "@/components/categories/categories-cards-manager";
import { NoActivePlanState } from "@/components/plans/no-plan-empty";
import { todayIsoInSaoPaulo } from "@/lib/finance/dates";
import { getPlanFinancialData } from "@/lib/supabase/etapa3-queries";
import { getUserPlansContext } from "@/lib/supabase/plans-queries";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Categorias e cartões",
};

export default async function CategoriasPage() {
  const context = await getUserPlansContext();
  if (!context) redirect("/entrar");

  if (!context.activePlan) {
    return <NoActivePlanState featureName="Categorias e cartões" />;
  }

  const data = await getPlanFinancialData(
    context.userId,
    context.activePlan.id,
  );
  const currentMonth = todayIsoInSaoPaulo().slice(0, 7);

  return (
    <CategoriesCardsManager
      planId={context.activePlan.id}
      currentMonth={currentMonth}
      categories={data.categories}
      creditCards={data.creditCards}
      transactions={data.transactions}
    />
  );
}
